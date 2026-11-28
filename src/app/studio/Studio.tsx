"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import QRCode from "qrcode";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CircleAlert,
  Compass,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  Gauge,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Minus,
  Orbit,
  Plane,
  Plus,
  Radar,
  ScanLine,
  Search,
  Smartphone,
  Sparkles,
  Stamp,
  Sun,
  TriangleAlert,
  WandSparkles,
  Waves,
  X,
} from "lucide-react";
import { loadCesium, GOOGLE_KEY } from "@/lib/cesium";
import { local, nearestAerodrome, distanceToPolylineKm, COAST_CHENNAI, SQFT_PER_M2, type LatLng } from "@/lib/site/geo";
import { evaluateProposal, fixProposal, proposalToPermit, type Feasibility, type FeasCheck, type Proposal } from "@/lib/site/feasibility";
import { parseOverpass, readSite, type SiteRead } from "@/lib/site/osm";
import { encodePermit } from "@/lib/site/handoff";
import { DEMO_MEASUREMENTS, DEMO_VERDICTS, demoPhotos } from "@/lib/demo";
import { buildObservation } from "@/lib/observe";
import { evaluate, summarize } from "@/lib/rules/engine";
import { sha256, download } from "@/lib/evidence";
import { newId, saveInspection } from "@/lib/store";
import { MEDIA, VIEWS_MEDIA, useMedia } from "@/lib/media";
import { ViewCompare } from "@/components/ViewCompare";
import type { Check as RuleCheck, Inspection, Permit } from "@/lib/types";
import { CompareSlider } from "@/components/CompareSlider";
import { Logo, Ring } from "@/components/ui";
import { HEROES, type HeroSite } from "./hero";
import { StudioScene, type AsBuilt, type Highlight, type Plot, type ViewName } from "./scene";

const STAGES = [
  { key: "locate", label: "Locate", icon: MapPin, hint: "Find the plot" },
  { key: "scan", label: "Site scan", icon: Radar, hint: "Read the street" },
  { key: "design", label: "Design", icon: Building2, hint: "Shape the building" },
  { key: "verdict", label: "Feasibility", icon: Gauge, hint: "Can it be approved?" },
  { key: "sanction", label: "Sanction", icon: Stamp, hint: "Lock the permit" },
  { key: "inspect", label: "As-built", icon: ScanLine, hint: "Was it built right?" },
] as const;
type StageKey = (typeof STAGES)[number]["key"];

const VIEWS: { key: ViewName; label: string }[] = [
  { key: "aerial", label: "Aerial" },
  { key: "front", label: "Front" },
  { key: "side1", label: "Left" },
  { key: "side2", label: "Right" },
  { key: "back", label: "Back" },
  { key: "top", label: "Plan" },
  { key: "street", label: "Street" },
];

const TONE = { pass: "var(--mint)", fail: "var(--rose)", review: "var(--amber)" } as const;

export function Studio() {
  const host = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StudioScene | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(GOOGLE_KEY ? null : "The photoreal 3D city needs a Google Maps key (NEXT_PUBLIC_GOOGLE_MAPS_KEY).");
  const [stage, setStage] = useState<StageKey>("locate");
  const [hero, setHero] = useState<HeroSite | null>(null);
  const [address, setAddress] = useState("");
  const [pick, setPick] = useState<LatLng | null>(null);
  const [scan, setScan] = useState<SiteRead | null>(null);
  const [scanning, setScanning] = useState<number | null>(null);
  const [site, setSite] = useState<Pick<Plot, "at" | "bearing" | "groundM"> | null>(null);
  const [proposal, setProposal] = useState<Proposal>(HEROES[0].proposal);
  const plot = useMemo<Plot | null>(() => (site ? { ...site, width: proposal.plotWidthM, depth: proposal.plotDepthM, roadWidthM: proposal.roadWidthM } : null), [site, proposal.plotWidthM, proposal.plotDepthM, proposal.roadWidthM]);
  const [highlight, setHighlight] = useState<Highlight>(null);
  const [xray, setXray] = useState(true);
  const [sunOn, setSunOn] = useState(false);
  const [hour, setHour] = useState(15.5);
  const [orbit, setOrbit] = useState(false);
  const [permit, setPermit] = useState<Permit | null>(null);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [ghost, setGhost] = useState(0.7);
  const [toast, setToast] = useState<string | null>(null);
  const grown = useRef(false);
  const [panelOpen, setPanelOpen] = useState(true);

  const feas = useMemo(() => evaluateProposal(proposal, plot?.at), [proposal, plot?.at]);
  const asBuilt = useMemo(() => (inspection && permit ? asBuiltFrom(inspection) : null), [inspection, permit]);

  // ── boot the 3D world ──
  useEffect(() => {
    let dead = false;
    if (!GOOGLE_KEY) return;
    loadCesium()
      .then((C) => StudioScene.create(C, host.current!, GOOGLE_KEY))
      .then((s) => {
        if (dead) return s.destroy();
        sceneRef.current = s;
        if (process.env.NODE_ENV !== "production") (window as unknown as { __prachScene?: StudioScene }).__prachScene = s;
        s.onOrbitStop = () => setOrbit(false);
        s.panelShift = window.innerWidth >= 1024 ? 0.2 : 0;
        setReady(true);
      })
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Could not start the 3D city"));
    return () => {
      dead = true;
      sceneRef.current?.destroy();
      sceneRef.current = null;
    };
  }, []);

  const flash = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), 3800);
  }, []);

  // ── reading a site: terrain from Google tiles, footprints + streets from OSM ──
  const runScan = useCallback(
    async (at: LatLng, base: Proposal, label: string, groundHint?: number, osmUrl?: string) => {
      const s = sceneRef.current;
      if (!s) return;
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      setStage("scan");
      setPick(at);
      setScan(null);
      setSite(null);
      setPermit(null);
      setInspection(null);
      grown.current = false;
      s.setPlot(null);
      s.clearBuildings();
      s.clearCity();
      s.xray(false);
      setScanning(0.04);
      try {
        const g = await s.groundAt(at, groundHint);
        s.scanRing(at, g, true);
        setScanning(0.25);
        let j: unknown = null;
        for (const url of [osmUrl, `/api/osm?lat=${at.lat.toFixed(6)}&lng=${at.lng.toFixed(6)}`]) {
          if (!url) continue;
          try {
            const r = await fetch(url);
            if (r.ok) {
              j = await r.json();
              break;
            }
          } catch {
            /* next source */
          }
        }
        setScanning(0.55);
        const data = parseOverpass((j ?? {}) as Parameters<typeof parseOverpass>[0]);
        const read = readSite(at, data, { widthM: base.plotWidthM, depthM: base.plotDepthM });
        if (!data.buildings.length) flash("OpenStreetMap had no buildings here, so a sample plot size is used.");
        setScanning(0.75);
        s.drawCity(read.neighbours, g, at);
        await wait(1500);
        s.scanRing(at, g, false);
        setScanning(1);
        setScan(read);
        setSite({ at: read.plot.at, bearing: read.plot.bearing, groundM: g });
        setProposal({ ...base, plotWidthM: read.plot.widthM, plotDepthM: read.plot.depthM, roadWidthM: read.road?.widthM ?? base.roadWidthM });
        setAddress(label);
        await wait(50);
        s.view("aerial", 10, 2.2);
      } catch {
        flash("Could not read the street here. Try another spot.");
      } finally {
        setScanning(null);
      }
    },
    [flash],
  );

  const goHero = useCallback(
    async (h: HeroSite) => {
      const s = sceneRef.current;
      if (!s) return;
      setHero(h);
      setAddress(`${h.name}, ${h.area}`);
      await s.flyToSite(h.at, h.groundM, 5.5);
      await runScan(h.at, h.proposal, `${h.name}, ${h.area}`, h.groundM, h.osm);
    },
    [runScan],
  );

  // click-to-pick on the map while locating / scanning
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.onPick = stage === "locate" || stage === "scan" ? (p, h) => runScan(p, hero?.proposal ?? HEROES[0].proposal, address || "Dropped pin", h) : undefined;
  }, [ready, stage, runScan, hero, address]);

  // plot → scene
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready) return;
    s.setPlot(plot);
    if (plot) s.xray(xray && stage !== "scan" && stage !== "locate");
  }, [plot, xray, stage, ready]);

  // what to draw
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || !ready || !plot) return;
    s.setOnPlotVisible(scan?.onPlot?.id ?? null, stage === "locate" || stage === "scan");
    if (stage === "locate" || stage === "scan") return s.clearBuildings();
    if (stage === "design" || stage === "verdict") {
      s.drawDesign(proposal, feas, highlight, !grown.current);
      grown.current = true;
    } else if (stage === "sanction") s.drawSanctioned(proposal, feas);
    else if (stage === "inspect") {
      if (asBuilt) s.drawAsBuilt(proposal, asBuilt, ghost, highlight);
      else s.drawSanctioned(proposal, feas);
    }
  }, [stage, proposal, feas, highlight, plot, ready, asBuilt, ghost, scan]);

  useEffect(() => {
    sceneRef.current?.sun(sunOn, hour);
  }, [sunOn, hour, ready]);

  const view = (v: ViewName) => sceneRef.current?.view(v, feas.heightM + 2);
  const toggleOrbit = () => {
    const on = !orbit;
    setOrbit(on);
    sceneRef.current?.orbit(on, feas.heightM + 2);
  };

  const focus = (c: { target?: Highlight | string }) => {
    const t = (c.target ?? null) as Highlight;
    setHighlight(t);
    const v: Record<string, ViewName> = { front: "front", rear: "back", side1: "side1", side2: "side2", height: "street", floors: "street", road: "aerial", fsi: "aerial", site: "aerial", rooftop: "street", use: "front" };
    if (t && v[t]) view(v[t]);
  };

  const issue = async () => {
    if (!plot) return;
    const p = proposalToPermit(proposal, feas, { at: plot.at, address: address || "Sample plot", bearing: plot.bearing, groundM: plot.groundM });
    setPermit(p);
    setStage("sanction");
    sceneRef.current?.view("aerial", feas.heightM + 2);
  };

  const idx = STAGES.findIndex((s) => s.key === stage);
  const unlocked = (k: StageKey) => {
    const i = STAGES.findIndex((s) => s.key === k);
    if (i <= 0) return true;
    if (!plot) return false;
    if (k === "sanction" || k === "inspect") return !!permit;
    return true;
  };

  return (
    <div className="studio-root fixed inset-0 z-40 overflow-hidden bg-[#05060e]">
      {/* 3D canvas */}
      <div ref={host} className="studio-canvas absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,transparent_55%,rgba(5,6,14,.65))]" />

      {/* boot / error veil */}
      <AnimatePresence>
        {(!ready || err) && (
          <motion.div key="veil" initial={{ opacity: 1 }} exit={{ opacity: 0, filter: "blur(12px)" }} transition={{ duration: 1 }} className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 bg-[#05060e]">
            <div className="relative h-28 w-28">
              <span className="absolute inset-0 animate-ping rounded-full border border-cyan/40" />
              <span className="absolute inset-3 rounded-full border border-white/15" />
              <Radar className="absolute inset-0 m-auto text-cyan" size={34} />
            </div>
            <p className="font-mono text-[12px] tracking-wider text-muted">{err ?? "Streaming the photoreal 3D city…"}</p>
            {err && (
              <Link href="/" className="btn-ghost text-sm">
                Back home
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* top bar */}
      <header className="absolute inset-x-0 top-0 z-20 flex items-center gap-3 px-3 pt-[max(12px,env(safe-area-inset-top))] sm:px-5">
        <Link href="/" className="glass glass-pill flex h-11 w-11 shrink-0 items-center justify-center" aria-label="Home">
          <ArrowLeft size={18} />
        </Link>
        <div className="hidden sm:block">
          <Logo />
        </div>
        <div className="mx-auto w-full max-w-[520px]">
          <SearchBox
            near={pick}
            onPlace={async (at, label) => {
              const s = sceneRef.current;
              if (!s) return;
              setHero(null);
              setAddress(label);
              setStage("locate");
              await s.flyToSite(at, 20, 4.5);
              flash("Tap the exact plot on the map, or scan the centre.");
              setPick(at);
            }}
          />
        </div>
        <span className="glass glass-pill hidden shrink-0 items-center gap-2 px-3 py-2 font-mono text-[11px] text-muted lg:flex">
          <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_10px_var(--mint)]" /> Google photoreal 3D · live
        </span>
      </header>

      {/* stage rail */}
      <nav className="absolute left-3 top-1/2 z-20 hidden -translate-y-1/2 flex-col gap-1.5 lg:flex">
        {STAGES.map((s, i) => {
          const on = s.key === stage;
          const ok = unlocked(s.key);
          const done = i < idx;
          return (
            <button key={s.key} disabled={!ok} onClick={() => setStage(s.key)} className={`group relative flex items-center gap-3 rounded-2xl py-2 pl-2 pr-4 text-left transition ${on ? "glass glass-strong" : "hover:bg-white/5"} ${ok ? "" : "opacity-35"}`}>
              <span className="relative flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: on ? "var(--brand)" : done ? "rgba(61,240,178,.14)" : "rgba(255,255,255,.06)" }}>
                {done && !on ? <Check size={16} className="text-mint" /> : <s.icon size={16} className={on ? "text-[#05060e]" : "text-ink"} />}
              </span>
              <span>
                <span className="block text-[13px] font-semibold leading-tight">{s.label}</span>
                <span className="block text-[11px] text-faint">{s.hint}</span>
              </span>
              {i < STAGES.length - 1 && <span className="absolute -bottom-1.5 left-[25px] h-1.5 w-px bg-white/15" />}
            </button>
          );
        })}
      </nav>

      {/* view dock */}
      {plot && stage !== "locate" && (
        <div className="absolute inset-x-0 top-[68px] z-20 flex justify-center px-3 lg:bottom-5 lg:top-auto lg:pr-[440px]">
          <div className="glass glass-strong glass-pill no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto p-1.5">
            {VIEWS.map((v) => (
              <button key={v.key} onClick={() => view(v.key)} className="h-9 shrink-0 rounded-full px-3 text-[12px] font-medium text-muted hover:bg-white/10 hover:text-ink">
                {v.label}
              </button>
            ))}
            <span className="mx-1 h-5 w-px shrink-0 bg-white/15" />
            <DockToggle on={orbit} onClick={toggleOrbit} icon={<Orbit size={15} />} label="Orbit" />
            <DockToggle on={xray} onClick={() => setXray((x) => !x)} icon={xray ? <EyeOff size={15} /> : <Eye size={15} />} label={xray ? "Site cleared" : "Existing"} />
            <DockToggle on={sunOn} onClick={() => setSunOn((x) => !x)} icon={<Sun size={15} />} label="Sun" />
            {sunOn && (
              <label className="flex shrink-0 items-center gap-2 pl-1 pr-3 font-mono text-[11px] text-muted">
                <input type="range" min={6.5} max={18.5} step={0.25} value={hour} onChange={(e) => setHour(+e.target.value)} className="studio-range w-24" />
                {fmtHour(hour)} · 21 Dec
              </label>
            )}
          </div>
        </div>
      )}

      {/* side panel / bottom sheet */}
      <motion.aside
        initial={false}
        animate={{ y: 0 }}
        className={`absolute inset-x-2 bottom-2 z-20 flex flex-col lg:inset-x-auto lg:bottom-5 lg:right-5 lg:top-[76px] lg:w-[420px] ${panelOpen ? "max-h-[56vh] lg:max-h-none" : "max-h-[64px]"}`}
      >
        <div className="glass glass-strong flex min-h-0 flex-1 flex-col overflow-hidden">
          <button onClick={() => setPanelOpen((o) => !o)} className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5 text-left lg:pointer-events-none">
            <span>
              <span className="eyebrow">
                Stage {idx + 1} / {STAGES.length}
              </span>
              <span className="mt-0.5 block text-[17px] font-semibold tracking-tight">{STAGES[idx].label}</span>
            </span>
            <span className="flex gap-1 lg:hidden">
              {STAGES.map((s, i) => (
                <span key={s.key} className="h-1.5 w-4 rounded-full" style={{ background: i <= idx ? "var(--brand)" : "rgba(255,255,255,.12)" }} />
              ))}
            </span>
          </button>
          <div className="studio-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <AnimatePresence mode="wait">
              <motion.div key={stage} initial={{ opacity: 0, x: 16, filter: "blur(6px)" }} animate={{ opacity: 1, x: 0, filter: "blur(0px)" }} exit={{ opacity: 0, x: -16, filter: "blur(6px)" }} transition={{ duration: 0.35 }}>
                {stage === "locate" && <LocatePanel ready={ready} pick={pick} onHero={goHero} onScan={(p) => runScan(p, hero?.proposal ?? HEROES[0].proposal, address || "Dropped pin")} onGps={(p) => { sceneRef.current?.flyToSite(p, 0, 4).then(() => runScan(p, HEROES[0].proposal, "Your location")); }} />}
                {stage === "scan" && (
                  <ScanPanel
                    scanning={scanning}
                    scan={scan}
                    plot={plot}
                    proposal={proposal}
                    setProposal={setProposal}
                    rotate={(d) => setSite((p) => (p ? { ...p, bearing: (p.bearing + d + 360) % 360 } : p))}
                    onNext={() => {
                      setStage("design");
                      setXray(true);
                      view("aerial");
                    }}
                  />
                )}
                {stage === "design" && (
                  <DesignPanel
                    proposal={proposal}
                    feas={feas}
                    setProposal={setProposal}
                    onFix={() => {
                      const { proposal: q, changes } = fixProposal(proposal, plot?.at);
                      setProposal(q);
                      flash(changes.length ? `Fixed: ${changes.join(" · ")}` : "Already compliant");
                    }}
                    onNext={() => {
                      setStage("verdict");
                      view("aerial");
                    }}
                    onFocus={focus}
                  />
                )}
                {stage === "verdict" && (
                  <VerdictPanel
                    feas={feas}
                    onFocus={focus}
                    highlight={highlight}
                    onFix={() => {
                      const { proposal: q, changes } = fixProposal(proposal, plot?.at);
                      setProposal(q);
                      flash(changes.length ? `Fixed: ${changes.join(" · ")}` : "Already compliant");
                    }}
                    onIssue={issue}
                    onBack={() => setStage("design")}
                  />
                )}
                {stage === "sanction" && permit && <SanctionPanel permit={permit} feas={feas} onNext={() => { setStage("inspect"); view("front"); }} />}
                {stage === "inspect" && permit && (
                  <InspectPanel
                    permit={permit}
                    inspection={inspection}
                    ghost={ghost}
                    setGhost={setGhost}
                    onDone={(i) => {
                      setInspection(i);
                      view("street");
                    }}
                    onFocus={focus}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </motion.aside>

      {/* HUD */}
      {plot && (
        <div className="pointer-events-none absolute bottom-5 left-5 z-10 hidden font-mono text-[10.5px] leading-relaxed text-white/55 lg:block">
          <div>
            {plot.at.lat.toFixed(5)}°N {plot.at.lng.toFixed(5)}°E · street {plot.groundM.toFixed(1)} m (ellipsoid)
          </div>
          <div className="flex items-center gap-1.5">
            <Compass size={11} /> front faces {Math.round(plot.bearing)}° · {address}
          </div>
          <div>Imagery and terrain © Google · footprints and streets © OpenStreetMap contributors</div>
        </div>
      )}

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="glass glass-strong glass-pill absolute left-1/2 top-[122px] z-30 max-w-[92vw] -translate-x-1/2 px-4 py-2.5 text-[13px] lg:top-[78px]">
            <Sparkles size={14} className="mr-2 inline text-saffron" />
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────────── helpers ─────────────────────────────

const fmtHour = (h: number) => {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${hh < 12 ? "am" : "pm"}`;
};

function asBuiltFrom(i: Inspection): AsBuilt {
  const o = i.observation!;
  const p = i.permit;
  const pick = (v: number | null | undefined, d: number) => (v === null || v === undefined ? d : v);
  const targetOf: Record<string, Highlight> = { floors: "floors", height: "height", setback_front: "front", setback_rear: "rear", setback_side1: "side1", setback_side2: "side2", use: "front", rooftop: "height" };
  const idOf: Record<string, string> = { setback_front: "front", setback_rear: "rear", setback_side1: "side1", setback_side2: "side2" };
  return {
    storeys: pick(o.storeys.value, p.sanctionedStoreys),
    rooftop: (i.verdicts?.proposer.rooftop ?? o.rooftop.value ?? "none") as AsBuilt["rooftop"],
    groundCommercial: o.groundFloorUse.value === "commercial" || o.groundFloorUse.value === "mixed",
    setbacks: {
      front: pick(o.setbacks.front.value, p.setbacks.front),
      rear: pick(o.setbacks.rear.value, p.setbacks.rear),
      side1: pick(o.setbacks.side1.value, p.setbacks.side1),
      side2: pick(o.setbacks.side2.value, p.setbacks.side2),
    },
    deviations: (i.checks ?? [])
      .filter((c) => c.status === "deviation" || (c.status === "needs_human" && c.id === "rooftop"))
      .map((c) => ({ id: idOf[c.id] ?? c.id, title: c.title, target: targetOf[c.id] ?? null })),
  };
}

function DockToggle({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: ReactNode; label: string }) {
  return (
    <button onClick={onClick} className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition ${on ? "bg-white/20 text-ink" : "text-muted hover:bg-white/10"}`}>
      {icon}
      {label}
    </button>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <div className="rounded-2xl bg-white/[.045] p-3 ring-1 ring-white/[.07]">
      <div className="text-[10.5px] uppercase tracking-[0.12em] text-faint">{label}</div>
      <div className="mt-1 text-[18px] font-semibold tracking-tight" style={tone ? { color: tone } : undefined}>
        {value}
      </div>
      {sub && <div className="mt-0.5 text-[11px] leading-snug text-muted">{sub}</div>}
    </div>
  );
}

function Slider({ label, value, min, max, step, unit = "m", onChange, mark }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void; mark?: number }) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const bad = mark !== undefined && value + 1e-6 < mark;
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[12.5px]">
        <span className="text-muted">{label}</span>
        <span className="font-mono" style={{ color: bad ? "var(--rose)" : "var(--ink)" }}>
          {value.toFixed(step < 1 ? 1 : 0)} {unit}
          {mark !== undefined && <span className="text-faint"> · req {mark}</span>}
        </span>
      </span>
      <span className="relative mt-1.5 block">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} className="studio-range w-full" />
        {mark !== undefined && mark > min && <span className="pointer-events-none absolute top-[-3px] h-[14px] w-[2px] rounded bg-mint" style={{ left: `calc(${pct(mark)}% - 1px)` }} />}
      </span>
    </label>
  );
}

function Stepper({ label, value, min, max, onChange, fmt }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-white/[.045] px-3 py-2 ring-1 ring-white/[.07]">
      <span className="text-[12.5px] text-muted">{label}</span>
      <span className="flex items-center gap-2">
        <button onClick={() => onChange(Math.max(min, value - 1))} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" aria-label={`Fewer ${label}`}>
          <Minus size={14} />
        </button>
        <span className="min-w-[54px] text-center font-mono text-[14px]">{fmt ? fmt(value) : value}</span>
        <button onClick={() => onChange(Math.min(max, value + 1))} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20" aria-label={`More ${label}`}>
          <Plus size={14} />
        </button>
      </span>
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full bg-white/[.06] p-1 ring-1 ring-white/[.07]">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className="relative h-8 flex-1 rounded-full px-2 text-[12px] font-medium">
          {value === v && <motion.span layoutId={`seg-${options.map((o) => o[0]).join("")}`} className="absolute inset-0 rounded-full bg-white/20" />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  );
}

// ───────────────────────────── search ─────────────────────────────

function SearchBox({ onPlace, near }: { onPlace: (at: LatLng, label: string) => void; near: LatLng | null }) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<{ id: string; main: string; secondary: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = useRef("");
  useEffect(() => {
    if (q.trim().length < 3) return;
    const t = window.setTimeout(async () => {
      setBusy(true);
      if (!session.current) session.current = newId() + newId();
      try {
        const u = new URLSearchParams({ q, s: session.current });
        if (near) u.set("near", `${near.lat},${near.lng}`);
        const r = await fetch(`/api/places?${u}`);
        const j = await r.json();
        setItems(j.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setBusy(false);
      }
    }, 260);
    return () => window.clearTimeout(t);
  }, [q, near]);

  const choose = async (it: { id: string; main: string; secondary: string }) => {
    setOpen(false);
    setQ(it.main);
    const r = await fetch(`/api/places?${new URLSearchParams({ id: it.id, s: session.current })}`);
    const j = await r.json();
    session.current = "";
    if (Number.isFinite(j.lat)) onPlace({ lat: j.lat, lng: j.lng }, j.address ?? `${it.main}, ${it.secondary}`);
  };

  return (
    <div className="relative">
      <div className="glass glass-strong glass-pill flex h-11 items-center gap-2 px-4">
        {busy ? <LoaderCircle size={16} className="animate-spin text-muted" /> : <Search size={16} className="text-muted" />}
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Search any address in India…"
          className="h-full w-full bg-transparent text-[14px] outline-none placeholder:text-faint"
        />
        {q && (
          <button onClick={() => setQ("")} aria-label="Clear">
            <X size={15} className="text-faint" />
          </button>
        )}
      </div>
      <AnimatePresence>
        {open && q.trim().length >= 3 && items.length > 0 && (
          <motion.ul initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="glass glass-strong absolute inset-x-0 top-[52px] z-30 overflow-hidden p-1.5">
            {items.map((it) => (
              <li key={it.id}>
                <button onClick={() => choose(it)} className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10">
                  <MapPin size={15} className="mt-0.5 shrink-0 text-saffron" />
                  <span className="min-w-0">
                    <span className="block truncate text-[13.5px] font-medium">{it.main}</span>
                    <span className="block truncate text-[11.5px] text-muted">{it.secondary}</span>
                  </span>
                </button>
              </li>
            ))}
            <li className="px-3 pb-1 pt-1.5 text-right text-[10px] text-faint">Search by Google</li>
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

// ───────────────────────────── panels ─────────────────────────────

function LocatePanel({ ready, pick, onHero, onScan, onGps }: { ready: boolean; pick: LatLng | null; onHero: (h: HeroSite) => void; onScan: (p: LatLng) => void; onGps: (p: LatLng) => void }) {
  const [gps, setGps] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-[13.5px] leading-relaxed text-muted">
        Pick a plot anywhere in the real city. Prach reads the street from Google&apos;s photoreal 3D model, then checks a proposed building against Tamil Nadu&apos;s building rules before a single brick is laid.
      </p>
      <div className="space-y-2.5">
        {HEROES.map((h, i) => (
          <motion.button
            key={h.id}
            disabled={!ready}
            onClick={() => onHero(h)}
            whileHover={{ y: -2 }}
            className="group relative w-full overflow-hidden rounded-2xl bg-white/[.05] p-4 text-left ring-1 ring-white/10 hover:ring-white/25 disabled:opacity-50"
          >
            <span className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full opacity-40 blur-2xl" style={{ background: ["#ff6a8c", "#8c6cff", "#45e0ea"][i] }} />
            <span className="flex items-center justify-between">
              <span className="text-[14.5px] font-semibold">{h.name}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-muted">{h.tag}</span>
            </span>
            <span className="mt-0.5 block text-[12px] text-saffron">{h.area}</span>
            <span className="mt-2 block text-[12.5px] leading-snug text-muted">{h.story}</span>
            <span className="mt-3 flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <Plane size={13} /> Fly there and scan <ArrowRight size={13} className="transition group-hover:translate-x-1" />
            </span>
          </motion.button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          disabled={!ready || gps}
          onClick={() => {
            setGps(true);
            navigator.geolocation?.getCurrentPosition(
              (p) => {
                setGps(false);
                onGps({ lat: p.coords.latitude, lng: p.coords.longitude });
              },
              () => setGps(false),
              { enableHighAccuracy: true, timeout: 12000 },
            );
          }}
          className="btn-ghost justify-center text-[13px]"
        >
          {gps ? <LoaderCircle size={15} className="animate-spin" /> : <LocateFixed size={15} />} My location
        </button>
        <button disabled={!ready || !pick} onClick={() => pick && onScan(pick)} className="btn-ghost justify-center text-[13px]">
          <Radar size={15} /> Scan centre
        </button>
      </div>
      <p className="text-[11.5px] text-faint">Tip: after searching, tap the exact rooftop or empty plot on the map to scan it.</p>
    </div>
  );
}

function ScanPanel({ scanning, scan, plot, proposal, setProposal, rotate, onNext }: { scanning: number | null; scan: SiteRead | null; plot: Plot | null; proposal: Proposal; setProposal: (p: Proposal) => void; rotate: (d: number) => void; onNext: () => void }) {
  const lines = ["Reading street level from Google 3D terrain", "Fetching OpenStreetMap footprints and streets", "Finding the plot and the street it fronts", "Raising the neighbourhood in 3D"];
  if (scanning !== null || !scan || !plot) {
    const f = scanning ?? 0;
    return (
      <div className="space-y-4 py-2">
        <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
          <motion.div className="absolute inset-y-0 left-0 rounded-full" style={{ background: "var(--brand)" }} animate={{ width: `${Math.round(f * 100)}%` }} />
        </div>
        <ul className="space-y-2.5">
          {lines.map((l, i) => {
            const st = f >= (i + 1) / lines.length ? "done" : f >= i / lines.length ? "run" : "wait";
            return (
              <li key={l} className={`flex items-center gap-2.5 text-[13px] ${st === "wait" ? "text-faint" : "text-ink"}`}>
                {st === "done" ? <Check size={15} className="text-mint" /> : st === "run" ? <LoaderCircle size={15} className="animate-spin text-cyan" /> : <span className="h-[15px] w-[15px] rounded-full border border-white/20" />}
                {l}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }
  const ad = nearestAerodrome(plot.at);
  const coastKm = distanceToPolylineKm(plot.at, COAST_CHENNAI);
  const r = scan.road;
  const est = Math.round(scan.skyline.estimatedShare * 100);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Street" value={r ? `${r.widthM.toFixed(1)} m` : "—"} sub={r ? `${r.name ?? r.kind} · ${r.widthSource} · ${r.distM.toFixed(0)} m away` : "No street within 140 m"} tone={r?.widthSource === "class default" ? "var(--amber)" : undefined} />
        <Stat label="On the plot now" value={scan.onPlot ? `${Math.round(scan.onPlot.areaM2)} m²` : "Open"} sub={scan.onPlot ? `footprint · ≈ ${scan.onPlot.levels} floor${scan.onPlot.levels > 1 ? "s" : ""} (${scan.onPlot.source})` : "No footprint mapped"} />
        <Stat label="Neighbours" value={`${scan.sides.left.toFixed(0)} · ${scan.sides.right.toFixed(0)} · ${scan.sides.rear.toFixed(0)} m`} sub="left · right · rear height" />
        <Stat label="Block" value={`${scan.skyline.count} bldgs`} sub={`median ${scan.skyline.medianM.toFixed(1)} m · tallest ${scan.skyline.maxM.toFixed(0)} m · ${est}% estimated`} />
        <Stat label="Airport" value={`${ad.km.toFixed(1)} km`} sub={`${ad.code} ${ad.name}${ad.km <= 20 ? " · height NOC zone" : ""}`} tone={ad.km <= 20 ? "var(--amber)" : undefined} />
        <Stat label="Coast" value={coastKm < 1 ? `${Math.round(coastKm * 1000)} m` : `${coastKm.toFixed(1)} km`} sub={coastKm < 0.8 ? "Near the CRZ line" : "Inland of CRZ"} tone={coastKm < 0.8 ? "var(--amber)" : undefined} />
      </div>
      <div className="space-y-3 rounded-2xl bg-white/[.035] p-3.5 ring-1 ring-white/[.07]">
        <p className="flex items-center gap-2 text-[12.5px] font-medium">
          <Radar size={14} className="text-cyan" /> Confirm what the read found
        </p>
        <Slider label="Road width" value={proposal.roadWidthM} min={3} max={30} step={0.1} onChange={(v) => setProposal({ ...proposal, roadWidthM: +v.toFixed(1) })} />
        <Slider label="Plot frontage" value={proposal.plotWidthM} min={5} max={30} step={0.1} onChange={(v) => setProposal({ ...proposal, plotWidthM: +v.toFixed(1) })} />
        <Slider label="Plot depth" value={proposal.plotDepthM} min={8} max={40} step={0.1} onChange={(v) => setProposal({ ...proposal, plotDepthM: +v.toFixed(1) })} />
        <div className="flex items-center justify-between text-[12.5px]">
          <span className="text-muted">Turn the plot</span>
          <span className="flex gap-1.5">
            {[-10, -1, 1, 10].map((d) => (
              <button key={d} onClick={() => rotate(d)} className="h-8 rounded-full bg-white/10 px-2.5 font-mono text-[11px] hover:bg-white/20">
                {d > 0 ? "+" : ""}
                {d}°
              </button>
            ))}
          </span>
        </div>
        <div>
          <span className="mb-1.5 block text-[12.5px] text-muted">Area class (from the master plan)</span>
          <Seg value={proposal.areaClass} options={[["other", "Other"], ["continuous", "Continuous"], ["ews", "EWS"]]} onChange={(v) => setProposal({ ...proposal, areaClass: v })} />
        </div>
      </div>
      <p className="text-[11.5px] leading-snug text-faint">
        <Fingerprint size={11} className="mr-1 inline" />
        Footprints and streets are mapped facts. Heights marked “estimate” are guesses from footprint size. A survey or the patta sketch overrides every number here.
      </p>
      <button onClick={onNext} className="btn-primary w-full justify-center">
        Design the building <ArrowRight size={17} />
      </button>
    </div>
  );
}

function DesignPanel({ proposal, feas, setProposal, onFix, onNext, onFocus }: { proposal: Proposal; feas: Feasibility; setProposal: (p: Proposal) => void; onFix: () => void; onNext: () => void; onFocus: (c: FeasCheck) => void }) {
  const P = proposal;
  const env = feas.envelope;
  const fails = feas.checks.filter((c) => c.status === "fail");
  const set = (k: keyof Proposal["setbacks"], v: number) => setProposal({ ...P, setbacks: { ...P.setbacks, [k]: +v.toFixed(1) } });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Height" value={`${feas.heightM.toFixed(1)} m`} sub={`cap ${env.maxHeightM} m`} tone={feas.heightM > env.maxHeightM ? "var(--rose)" : undefined} />
        <Stat label="FSI" value={feas.fsi.toFixed(2)} sub="limit 2.0" tone={feas.fsi > 2 ? "var(--rose)" : undefined} />
        <Stat label="Built-up" value={`${Math.round((feas.builtUpM2 * SQFT_PER_M2) / 100) / 10}k`} sub="sq ft" />
      </div>
      <motion.div layout className={`flex items-center justify-between gap-3 rounded-2xl p-3 ring-1 ${fails.length ? "bg-[rgba(255,92,132,.08)] ring-[rgba(255,92,132,.35)]" : "bg-[rgba(61,240,178,.07)] ring-[rgba(61,240,178,.3)]"}`}>
        <span className="flex items-center gap-2 text-[13px]">
          {fails.length ? <TriangleAlert size={16} className="text-rose" /> : <Check size={16} className="text-mint" />}
          {fails.length ? `${fails.length} rule${fails.length > 1 ? "s" : ""} broken: ${fails.map((f) => f.title.toLowerCase()).join(", ")}` : "Every rule passes as drawn"}
        </span>
        {fails.length > 0 && (
          <button onClick={onFix} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[12px] font-medium hover:bg-white/25">
            <WandSparkles size={13} /> Make it compliant
          </button>
        )}
      </motion.div>
      <div className="space-y-2">
        <Seg value={P.use} options={[["residential", "Home"], ["mixed", "Shop + home"], ["commercial", "Commercial"]]} onChange={(v) => setProposal({ ...P, use: v })} />
        <Stepper label="Floors" value={P.storeys} min={1} max={7} onChange={(v) => setProposal({ ...P, storeys: v })} fmt={(v) => `${P.stilt ? "S+" : ""}${v <= 1 ? "G" : `G+${v - 1}`}`} />
        <Stepper label="Dwelling units" value={P.units} min={1} max={40} onChange={(v) => setProposal({ ...P, units: v })} />
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => setProposal({ ...P, stilt: !P.stilt })} className={`h-10 rounded-2xl text-[12.5px] font-medium ring-1 ${P.stilt ? "bg-white/15 ring-white/25" : "bg-white/[.045] text-muted ring-white/[.07]"}`}>
            Stilt parking {P.stilt ? "on" : "off"}
          </button>
          <Seg value={P.rooftop} options={[["none", "Flat"], ["stair_head", "Stair"], ["room", "Room"]]} onChange={(v) => setProposal({ ...P, rooftop: v })} />
        </div>
      </div>
      <div className="space-y-3 rounded-2xl bg-white/[.035] p-3.5 ring-1 ring-white/[.07]">
        <p className="text-[12.5px] font-medium">Setbacks · green tick marks the legal minimum</p>
        <Slider label="Front (road side)" value={P.setbacks.front} min={0} max={8} step={0.1} mark={env.front} onChange={(v) => set("front", v)} />
        <Slider label="Rear" value={P.setbacks.rear} min={0} max={6} step={0.1} mark={env.rear} onChange={(v) => set("rear", v)} />
        <Slider label="Left side" value={P.setbacks.side1} min={0} max={5} step={0.1} mark={env.side1} onChange={(v) => set("side1", v)} />
        <Slider label="Right side" value={P.setbacks.side2} min={0} max={5} step={0.1} mark={env.side2} onChange={(v) => set("side2", v)} />
        <Slider label="Floor-to-floor" value={P.floorHeightM} min={2.8} max={4} step={0.1} onChange={(v) => setProposal({ ...P, floorHeightM: +v.toFixed(1) })} />
      </div>
      {fails.length > 0 && (
        <div className="space-y-1.5">
          {fails.map((c) => (
            <button key={c.id} onClick={() => onFocus(c)} className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-[12.5px] hover:bg-white/5">
              <span className="text-rose">{c.title}</span>
              <span className="font-mono text-[11px] text-muted">
                {c.proposed.split(" (")[0]} → {c.required}
              </span>
            </button>
          ))}
        </div>
      )}
      <button onClick={onNext} className="btn-primary w-full justify-center">
        Check feasibility <ArrowRight size={17} />
      </button>
    </div>
  );
}

function VerdictPanel({ feas, onFocus, highlight, onFix, onIssue, onBack }: { feas: Feasibility; onFocus: (c: FeasCheck) => void; highlight: Highlight; onFix: () => void; onIssue: () => void; onBack: () => void }) {
  const hasArt = useMedia(MEDIA.houseSanctioned);
  const hasViews = useMedia(VIEWS_MEDIA.aerial.sanctioned);
  const [open, setOpen] = useState<string | null>(null);
  const head =
    feas.verdict === "approvable"
      ? feas.route === "self-certified"
        ? ["Approvable today", "Qualifies for Tamil Nadu's instant self-certified permit."]
        : ["Approvable", "Meets every rule; goes through the regular planning permit."]
      : feas.verdict === "conditional"
        ? ["Approvable, with checks", "Rules pass. A planner must confirm the flagged site conditions."]
        : ["Not approvable as drawn", "Fix the broken rules — or let Prach do it — before applying."];
  const tone = feas.verdict === "not-approvable" ? "rose" : feas.verdict === "conditional" ? "amber" : "mint";
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Ring value={feas.score / 100} tone={tone} size={104} stroke={9} label={<span className="text-[26px] font-semibold tracking-tight">{feas.score}</span>} sub={<span className="text-[10px] text-muted">feasibility</span>} />
        <div className="min-w-0">
          <p className="text-[18px] font-semibold leading-tight tracking-tight" style={{ color: `var(--${tone})` }}>
            {head[0]}
          </p>
          <p className="mt-1 text-[12.5px] leading-snug text-muted">{head[1]}</p>
          <p className="mt-2 font-mono text-[10.5px] text-faint">
            TN CDBR 2019 · Rule {feas.band} · {feas.checks.length} checks
          </p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {feas.checks.map((c) => (
          <li key={c.id} className={`rounded-2xl ring-1 transition ${highlight === c.target && open === c.id ? "bg-white/[.07] ring-white/25" : "bg-white/[.035] ring-white/[.07]"}`}>
            <button
              onClick={() => {
                setOpen(open === c.id ? null : c.id);
                onFocus(c);
              }}
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in oklab, ${TONE[c.status]} 18%, transparent)` }}>
                {c.status === "pass" ? <Check size={13} style={{ color: TONE.pass }} /> : c.status === "fail" ? <X size={13} style={{ color: TONE.fail }} /> : <CircleAlert size={13} style={{ color: TONE.review }} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{c.title}</span>
                <span className="block truncate font-mono text-[10.5px] text-muted">
                  {c.proposed.split(" (")[0]} · {c.required}
                </span>
              </span>
              {c.target === "site" && (c.id === "crz" ? <Waves size={14} className="text-faint" /> : <Plane size={14} className="text-faint" />)}
            </button>
            <AnimatePresence>
              {open === c.id && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                  <div className="space-y-1.5 px-3 pb-3 pl-12 text-[12px] leading-snug text-muted">
                    <p>{c.proposed}</p>
                    {c.note && <p>{c.note}</p>}
                    <p className="text-faint">
                      {c.rule.source ? (
                        <a href={c.rule.source} target="_blank" rel="noreferrer" className="underline decoration-white/20 underline-offset-2 hover:text-ink">
                          {c.rule.code}
                        </a>
                      ) : (
                        c.rule.code
                      )}{" "}
                      · {c.rule.verification.replace("-", " ")}
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </li>
        ))}
      </ul>
      {hasViews ? (
        <ViewCompare mode="sanctioned" />
      ) : (
        hasArt && (
          <figure className="overflow-hidden rounded-2xl ring-1 ring-white/10">
            <img src={MEDIA.houseSanctioned} alt="AI illustration of a sanctioned G+1 house" className="aspect-video w-full object-cover" />
            <figcaption className="px-3 py-2 text-[11px] text-faint">AI illustration of the sanctioned design · Google Flow</figcaption>
          </figure>
        )
      )}
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <button onClick={onBack} className="btn-ghost justify-center text-[13px]">
          <ArrowLeft size={15} /> Edit
        </button>
        {feas.verdict === "not-approvable" ? (
          <button onClick={onFix} className="btn-primary justify-center">
            <WandSparkles size={16} /> Make it compliant
          </button>
        ) : (
          <button onClick={onIssue} className="btn-primary justify-center">
            <Stamp size={16} /> Issue the permit
          </button>
        )}
      </div>
    </div>
  );
}

function SanctionPanel({ permit, feas, onNext }: { permit: Permit; feas: Feasibility; onNext: () => void }) {
  const [hash, setHash] = useState("");
  const [qr, setQr] = useState("");
  const hasOrbit = useMedia(MEDIA.orbit);
  const url = useMemo(() => (typeof window === "undefined" ? "" : `${window.location.origin}/inspect?permit=${encodePermit(permit)}`), [permit]);
  useEffect(() => {
    sha256(JSON.stringify(permit)).then(setHash);
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: "#0a0c1c", light: "#ffffff" } }).then(setQr).catch(() => setQr(""));
  }, [permit, url]);
  const rows: [string, string][] = [
    ["Route", permit.route === "self-certified" ? "Self-certified (instant)" : "Regular planning permit"],
    ["Floors", `${permit.sanctionedStilt ? "Stilt + " : ""}${permit.sanctionedStoreys <= 1 ? "G" : `G+${permit.sanctionedStoreys - 1}`}`],
    ["Height", `${permit.sanctionedHeightM} m`],
    ["Built-up", `${permit.builtUpSqft.toLocaleString("en-IN")} sq ft · FSI ${feas.fsi.toFixed(2)}`],
    ["Setbacks F/R/L/R", `${permit.setbacks.front} / ${permit.setbacks.rear} / ${permit.setbacks.side1} / ${permit.setbacks.side2} m`],
    ["Units · use", `${permit.dwellingUnits} · ${permit.use}`],
  ];
  return (
    <div className="space-y-4">
      <motion.div initial={{ rotateX: 20, opacity: 0, scale: 0.94 }} animate={{ rotateX: 0, opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 120, damping: 16 }} className="relative overflow-hidden rounded-3xl bg-[linear-gradient(150deg,rgba(255,255,255,.14),rgba(255,255,255,.03))] p-4 ring-1 ring-white/20">
        <motion.div initial={{ scale: 2.4, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: -12 }} transition={{ delay: 0.5, type: "spring", stiffness: 200, damping: 12 }} className="absolute right-3 top-3 rounded-xl border-2 border-mint px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-mint">
          SANCTIONED
        </motion.div>
        <p className="eyebrow">Building permit · sample</p>
        <p className="mt-1 font-mono text-[15px] font-semibold">{permit.permitNo}</p>
        <p className="mt-1 text-[12px] leading-snug text-muted">{permit.address}</p>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-faint">{k}</dt>
              <dd className="text-right font-mono">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 truncate font-mono text-[10px] text-faint">
          <Fingerprint size={10} className="mr-1 inline" />
          SHA-256 {hash}
        </p>
      </motion.div>
      {hasOrbit && (
        <figure className="overflow-hidden rounded-2xl ring-1 ring-white/10">
          <video src={MEDIA.orbit} autoPlay muted loop playsInline className="aspect-video w-full object-cover" />
          <figcaption className="px-3 py-2 text-[11px] text-faint">AI illustration of the sanctioned design · Google Flow</figcaption>
        </figure>
      )}
      <div className="flex items-center gap-3 rounded-2xl bg-white/[.04] p-3 ring-1 ring-white/[.08]">
        {qr ? <img src={qr} alt="QR code to start the walk-around on a phone" className="h-[112px] w-[112px] rounded-xl" /> : <div className="h-[112px] w-[112px] rounded-xl bg-white/10" />}
        <div className="text-[12.5px] leading-snug text-muted">
          <p className="flex items-center gap-1.5 font-medium text-ink">
            <Smartphone size={14} /> On site, scan with a phone
          </p>
          <p className="mt-1">Opens the walk-around with this permit loaded. Six photos, two models, then the rule engine.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => download(`${permit.permitNo.replace(/\//g, "-")}.json`, JSON.stringify(permit, null, 2))} className="btn-ghost justify-center text-[13px]">
          <Download size={15} /> Permit JSON
        </button>
        <a href={url} target="_blank" rel="noreferrer" className="btn-ghost justify-center text-[13px]">
          <Smartphone size={15} /> Open link
        </a>
      </div>
      <button onClick={onNext} className="btn-primary w-full justify-center">
        Fast-forward 18 months <ArrowRight size={17} />
      </button>
    </div>
  );
}

type WalkPhase = "idle" | "photos" | "models" | "rules" | "done";

function InspectPanel({ permit, inspection, ghost, setGhost, onDone, onFocus }: { permit: Permit; inspection: Inspection | null; ghost: number; setGhost: (v: number) => void; onDone: (i: Inspection) => void; onFocus: (c: { target?: Highlight | string }) => void }) {
  const [phase, setPhase] = useState<WalkPhase>(inspection ? "done" : "idle");
  const hasArt = useMedia(MEDIA.houseBuilt, MEDIA.houseSanctioned);
  const hasViews = useMedia(VIEWS_MEDIA.aerial.sanctioned, VIEWS_MEDIA.aerial.built);
  const hasReveal = useMedia(MEDIA.reveal);
  const hasLapse = useMedia(MEDIA.timelapse);
  const run = async () => {
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    setPhase("photos");
    const photos = await Promise.all(demoPhotos().map(async (p) => ({ ...p, sha256: await sha256(p.dataUrl) })));
    await wait(1100);
    setPhase("models");
    await wait(1600);
    const obs = buildObservation(DEMO_VERDICTS.proposer, DEMO_VERDICTS.verifier, DEMO_MEASUREMENTS, photos.map((p) => p.id));
    const checks = evaluate(permit, obs);
    setPhase("rules");
    await wait(1200);
    const i: Inspection = { id: `demo-${newId()}`, createdAt: new Date().toISOString(), mode: "demo", permit, photos, verdicts: DEMO_VERDICTS, observation: obs, checks };
    i.memoHash = await sha256(JSON.stringify({ permit, photos: photos.map((p) => p.sha256), checks: checks.map((c) => [c.id, c.status, c.observed]) }));
    await saveInspection(i);
    setPhase("done");
    onDone(i);
  };

  if (!inspection || phase !== "done") {
    const steps: [WalkPhase, string][] = [
      ["photos", "Six photos sealed with GPS, time and SHA-256"],
      ["models", "Sonnet 5.5 proposes · Gemini 2.5 Flash re-checks blind"],
      ["rules", "Rule engine compares with the sanctioned permit"],
    ];
    const order: WalkPhase[] = ["idle", "photos", "models", "rules", "done"];
    return (
      <div className="space-y-4">
        <p className="text-[13.5px] leading-relaxed text-muted">
          The building is up. An inspector — or the owner — walks around it with the permit on their phone. Prach compares what stands with what was sanctioned and shows every deviation on the twin.
        </p>
        {phase === "idle" ? (
          <>
            <button onClick={run} className="btn-primary w-full justify-center">
              <Sparkles size={16} /> Run the demo walk-around
            </button>
            <Link href={`/inspect?permit=${encodePermit(permit)}`} className="btn-ghost w-full justify-center text-[13px]">
              <Smartphone size={15} /> Do a real walk-around on this device
            </Link>
            <p className="text-[11.5px] text-faint">The demo uses drawn photos and recorded model answers, labelled synthetic in the memo.</p>
          </>
        ) : (
          <ul className="space-y-3">
            {steps.map(([k, l]) => {
              const st = order.indexOf(phase) > order.indexOf(k) ? "done" : phase === k ? "run" : "wait";
              return (
                <li key={k} className={`flex items-center gap-2.5 text-[13px] ${st === "wait" ? "text-faint" : "text-ink"}`}>
                  {st === "done" ? <Check size={15} className="text-mint" /> : st === "run" ? <LoaderCircle size={15} className="animate-spin text-cyan" /> : <span className="h-[15px] w-[15px] rounded-full border border-white/20" />}
                  {l}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  const checks: RuleCheck[] = inspection.checks ?? [];
  const sum = summarize(checks);
  const targetOf: Record<string, Highlight> = { floors: "floors", height: "height", setback_front: "front", setback_rear: "rear", setback_side1: "side1", setback_side2: "side2", use: "front", rooftop: "height" };
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <Ring value={sum.score / 100} tone={sum.deviations ? "rose" : sum.review ? "amber" : "mint"} size={96} stroke={9} label={<span className="text-[24px] font-semibold">{sum.deviations}</span>} sub={<span className="text-[10px] text-muted">deviations</span>} />
        <div>
          <p className="text-[18px] font-semibold leading-tight tracking-tight text-rose">{sum.deviations ? "Not built as sanctioned" : "Built as sanctioned"}</p>
          <p className="mt-1 text-[12.5px] text-muted">
            {sum.passed} pass · {sum.deviations} deviate · {sum.review} for a person
          </p>
        </div>
      </div>
      <label className="block rounded-2xl bg-white/[.04] p-3 ring-1 ring-white/[.08]">
        <span className="flex justify-between text-[12px] text-muted">
          <span>Sanctioned ghost</span>
          <span className="font-mono">{Math.round(ghost * 100)}%</span>
        </span>
        <input type="range" min={0} max={1} step={0.01} value={ghost} onChange={(e) => setGhost(+e.target.value)} className="studio-range mt-2 w-full" />
        <span className="mt-1 flex justify-between font-mono text-[10px] text-faint">
          <span>as built</span>
          <span>both</span>
        </span>
      </label>
      <ul className="space-y-1.5">
        {checks.map((c) => (
          <li key={c.id}>
            <button onClick={() => onFocus({ target: targetOf[c.id] ?? null })} className="flex w-full items-center gap-3 rounded-2xl bg-white/[.035] px-3 py-2.5 text-left ring-1 ring-white/[.07] hover:bg-white/[.06]">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.status === "pass" ? TONE.pass : c.status === "deviation" ? TONE.fail : TONE.review }} />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{c.title}</span>
                <span className="block truncate font-mono text-[10.5px] text-muted">
                  sanctioned {c.sanctioned} · seen {c.observed}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {hasViews ? (
        <ViewCompare mode="compare" />
      ) : (
        hasArt && (
          <div className="overflow-hidden rounded-2xl ring-1 ring-white/10">
            <CompareSlider before={MEDIA.houseSanctioned} after={MEDIA.houseBuilt} beforeLabel="Sanctioned" afterLabel="As built" aspect="16 / 9" />
            <p className="px-3 py-2 text-[11px] text-faint">AI illustration · drag to compare</p>
          </div>
        )
      )}
      {(hasLapse || hasReveal) && (
        <figure className="overflow-hidden rounded-2xl ring-1 ring-white/10">
          <video src={hasLapse ? MEDIA.timelapse : MEDIA.reveal} autoPlay muted loop playsInline className="aspect-video w-full object-cover" />
          <figcaption className="px-3 py-2 text-[11px] text-faint">AI illustration · 18 months in 8 seconds</figcaption>
        </figure>
      )}
      <Link href={`/memo/${inspection.id}`} className="btn-primary w-full justify-center">
        Open the rule-cited memo <ArrowRight size={17} />
      </Link>
    </div>
  );
}
