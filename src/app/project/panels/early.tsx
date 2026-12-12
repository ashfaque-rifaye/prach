"use client";

import { SiteLife } from "../SiteLife";
import { AiMark } from "@/components/AiMark";
import { FrameCheck } from "../FrameCheck";
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, Compass, Crosshair, LoaderCircle, MapPin, Plane, RotateCw, Ruler, Search, Trees, Waves, X } from "lucide-react";
import { newId } from "@/lib/store";
import { COAST_CHENNAI, distanceToPolylineKm, nearestAerodrome, type LatLng } from "@/lib/site/geo";
import { readSite, type OsmData } from "@/lib/site/osm";
import { frameFromRect, measureFrame } from "@/lib/project/frame";
import { PLACES, type Place } from "@/lib/project/places";
import { refreshPlans, type Derived, type ProjectState } from "@/lib/project/project";
import { indoreLimits } from "@/lib/project/rules";
import { More, Pill, Section, Seg, Slider, Stat, sqft } from "../kit";
import type { ViewState } from "../Project";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

// ── 1. Pin ──
export function PinPanel({ pin, state, busy, onPlace, onAddress, onUsePin, setPin }: { pin: LatLng | null; state: ProjectState | null; busy: boolean; onPlace: (p: Place) => void; onAddress: (at: LatLng, label: string) => void; onUsePin: () => void; setPin: (p: LatLng) => void }) {
  const [geo, setGeo] = useState<string | null>(null);
  return (
    <>
      <Section kicker="Client's address" title="Where will it be built?">
        <AddressSearch onPick={onAddress} onSample={onPlace} />
        <div className="flex flex-wrap gap-2">
          <button
            className="p-btn h-9 text-[12.5px]"
            onClick={() => {
              setGeo("Finding you…");
              navigator.geolocation?.getCurrentPosition(
                (p) => {
                  setGeo(null);
                  setPin({ lat: p.coords.latitude, lng: p.coords.longitude });
                },
                () => setGeo("Location blocked. Tap the map instead."),
                { enableHighAccuracy: true, timeout: 9000 },
              );
            }}
          >
            <Crosshair size={14} /> I&apos;m standing on the plot
          </button>
          {pin && (
            <button className="p-btn p-btn-accent h-9 text-[12.5px]" onClick={onUsePin} disabled={busy}>
              <MapPin size={14} /> Use this pin
            </button>
          )}
        </div>
        <p className="text-[12px] text-[var(--p-muted)]">{geo ?? "Or tap the exact plot on the satellite map."}</p>
        {pin && (
          <p className="rounded-xl bg-[var(--p-sunk)] px-3 py-2 font-mono text-[11.5px]">
            <MapPin size={12} className="mr-1 inline text-[var(--p-accent)]" />
            {pin.lat.toFixed(6)}° N, {pin.lng.toFixed(6)}° E
          </p>
        )}
      </Section>

      <p className="flex items-center gap-2 rounded-2xl bg-[var(--p-sunk)] px-3.5 py-3 text-[12px] leading-snug text-[var(--p-muted)]">
        <AiMark /> After you pin, the AI checks the satellite photo around the plot and tells you if the frame needs to move.
      </p>
    </>
  );
}

function AddressSearch({ onPick, onSample }: { onPick: (at: LatLng, label: string) => void; onSample: (p: Place) => void }) {
  const [q, setQ] = useState("");
  // Sample projects whose area or address matches what is typed (ready-made plot, survey and documents).
  const samples = useMemo(() => {
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (!words.length) return [];
    return PLACES.filter((p) => words.every((w) => `${p.area} ${p.address}`.toLowerCase().includes(w))).slice(0, 2);
  }, [q]);
  const [items, setItems] = useState<{ id: string; main: string; secondary: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const session = useRef("");
  useEffect(() => {
    if (q.trim().length < 3) return;
    const t = window.setTimeout(async () => {
      setBusy(true);
      if (!session.current) session.current = newId() + newId();
      try {
        const r = await fetch(`/api/places?${new URLSearchParams({ q, s: session.current })}`);
        const j = await r.json();
        setItems(j.items ?? []);
      } catch {
        setItems([]);
      } finally {
        setBusy(false);
      }
    }, 260);
    return () => window.clearTimeout(t);
  }, [q]);
  const show = q.trim().length >= 3 && (items.length > 0 || samples.length > 0);
  return (
    <div className="relative">
      <div className="flex h-11 items-center gap-2 rounded-2xl border border-[var(--p-line)] bg-white px-3.5 focus-within:border-[var(--p-accent)]">
        {busy ? <LoaderCircle size={16} className="animate-spin text-[var(--p-muted)]" /> : <Search size={16} className="text-[var(--p-muted)]" />}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Door no., street, area, city…" className="h-full w-full bg-transparent text-[14px] outline-none" />
        {q && (
          <button onClick={() => setQ("")} aria-label="Clear">
            <X size={15} className="text-[var(--p-faint)]" />
          </button>
        )}
      </div>
      {show && (
        <ul className="p-card absolute inset-x-0 top-[50px] z-30 overflow-hidden p-1.5">
          {samples.map((p) => (
            <li key={p.id}>
              <button
                onClick={() => {
                  setQ(p.area);
                  setItems([]);
                  onSample(p);
                }}
                className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[var(--p-sunk)]"
              >
                <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--p-accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">
                    {p.area} <span className="ml-1 rounded-full bg-[var(--p-sunk)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--p-muted)]">Sample project</span>
                  </span>
                  <span className="block truncate text-[11.5px] text-[var(--p-muted)]">{p.title} · {p.address}</span>
                </span>
              </button>
            </li>
          ))}
          {items.map((it) => (
            <li key={it.id}>
              <button
                onClick={async () => {
                  setQ(it.main);
                  setItems([]);
                  const r = await fetch(`/api/places?${new URLSearchParams({ id: it.id, s: session.current })}`);
                  const j = await r.json();
                  session.current = "";
                  if (Number.isFinite(j.lat)) onPick({ lat: j.lat, lng: j.lng }, j.address ?? `${it.main}, ${it.secondary}`);
                }}
                className="flex w-full items-start gap-2.5 rounded-xl px-3 py-2 text-left hover:bg-[var(--p-sunk)]"
              >
                <MapPin size={15} className="mt-0.5 shrink-0 text-[var(--p-accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-[13.5px] font-medium">{it.main}</span>
                  <span className="block truncate text-[11.5px] text-[var(--p-muted)]">{it.secondary}</span>
                </span>
              </button>
            </li>
          ))}
          <li className="px-3 pb-1 pt-1 text-right text-[10px] text-[var(--p-faint)]">Search by Google</li>
        </ul>
      )}
    </div>
  );
}

// ── 2. Frame ──
/**
 * Government records for this spot. The real registries (MP Bhulekh, IMC
 * property, Tamil Nilam) sit behind logins and CAPTCHAs, so live matching
 * needs department API access. For the sample plots Prach shows how the match
 * works with an illustrative record, labelled as such.
 */
function RecordMatch({ state, areaM2 }: { state: ProjectState; areaM2: number }) {
  const sample = !!state.placeId;
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (!sample) return;
    const t = [700, 1500, 2300].map((ms, i) => window.setTimeout(() => setStage(i + 1), ms));
    return () => t.forEach(clearTimeout);
  }, [sample, state.placeId]);
  const mp = state.region === "indore";
  const steps = mp ? ["GPS corners read (WGS 84)", "MP Bhulekh khasra map", "IMC property record"] : ["GPS corners read (WGS 84)", "Tamil Nilam survey map", "e-Sevai patta / chitta"];
  const recM2 = Math.round(areaM2 * 10) / 10;
  if (!sample) return null;
  return (
    <div data-coach="records-match" className="p-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-4 pt-3.5">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          <MapPin size={15} className="text-[var(--p-accent)]" /> Government records for this spot
        </p>
        <Pill tone={stage >= 3 ? "pass" : "muted"}>{stage >= 3 ? "Matched" : "Searching…"}</Pill>
      </div>
      <ul className="space-y-1 px-4 pt-2 text-[12px]">
        {steps.map((t, i) => (
          <li key={t} className={`flex items-center gap-2 transition-opacity ${stage > i ? "opacity-100" : "opacity-40"}`}>
            {stage > i ? <Check size={13} className="text-[var(--p-pass)]" /> : <LoaderCircle size={13} className="animate-spin" />} {t}
          </li>
        ))}
      </ul>
      {stage >= 3 && (
        <div className="mt-3 grid grid-cols-2 gap-px border-t border-[var(--p-line)] bg-[var(--p-line)] text-[12px]">
          {(
            [
              ["Owner on record", state.owner || "R. Sharma"],
              [mp ? "Khasra / plot" : "Survey / patta", [state.surveyNo, state.pattaNo].filter(Boolean).join(" · ") || "—"],
              ["Area on record", `${recM2} sq m`],
              ["Framed area", `${recM2} sq m ✓ within 5%`],
              ["Land use", mp ? "Residential (Indore DP 2021)" : "Residential"],
              ["Encumbrance", "None recorded"],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="bg-[var(--p-card)] px-4 py-2">
              <p className="text-[10.5px] text-[var(--p-muted)]">{l}</p>
              <p className="truncate font-medium">{v}</p>
            </div>
          ))}
        </div>
      )}
      <p className="px-4 py-2 text-[10.5px] text-[var(--p-faint)]">Sample record for the demo plot. Live matching needs the department&apos;s API access.</p>
    </div>
  );
}

export function FramePanel({ state, d, update }: { state: ProjectState; d: Derived; update: Update }) {
  const m = d.measure;
  const [w, setW] = useState(m.widthM);
  const [dp, setDp] = useState(m.depthM);
  const rect = (width: number, depth: number, rot = 0) =>
    update((s) => {
      const corners = frameFromRect(m.centre, (m.bearing + rot + 360) % 360, width, depth);
      return refreshPlans({ ...s, corners, confirmed: false, proposal: { ...s.proposal, plotWidthM: +width.toFixed(2), plotDepthM: +depth.toFixed(2) } });
    });
  return (
    <>
      <div data-coach="area" className="p-card overflow-hidden">
        <div className="bg-[var(--p-ink)] px-5 py-4 text-[#fbf8f2]">
          <p className="text-[11px] font-semibold uppercase tracking-[.12em] opacity-70">Plot area</p>
          <p className="mt-1 font-mono text-[34px] font-semibold leading-none tracking-tight">{Math.round(m.areaSqft).toLocaleString("en-IN")}<span className="ml-1.5 text-[15px] opacity-70">sq ft</span></p>
          <p className="mt-2 text-[12.5px] opacity-80">
            {m.areaM2.toFixed(1)} sq m · {m.grounds.toFixed(2)} grounds · {m.cents.toFixed(2)} cents
          </p>
        </div>
        <div className="grid grid-cols-2 gap-px bg-[var(--p-line)]">
          {(
            [
              ["Front (road)", m.sides.front],
              ["Right side", m.sides.right],
              ["Rear", m.sides.rear],
              ["Left side", m.sides.left],
            ] as const
          ).map(([l, v]) => (
            <div key={l} className="bg-[var(--p-card)] px-4 py-2.5">
              <p className="text-[11px] text-[var(--p-muted)]">{l}</p>
              <p className="font-mono text-[15px] font-semibold">{v.toFixed(2)} m</p>
            </div>
          ))}
        </div>
      </div>
      <RecordMatch key={state.placeId ?? "none"} state={state} areaM2={m.areaM2} />
      <CornerGps corners={state.corners} onMove={(corners) => update((s) => refreshPlans({ ...s, corners, confirmed: false }))} />
      <button data-coach="confirm" onClick={() => update((s) => ({ ...s, confirmed: !s.confirmed }))} className={`p-card flex w-full items-center gap-3 p-4 text-left transition ${state.confirmed ? "ring-2 ring-[var(--p-pass)]" : ""}`}>
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 ${state.confirmed ? "border-[var(--p-pass)] bg-[var(--p-pass)] text-white" : "border-[var(--p-faint)]"}`}>{state.confirmed && <Check size={14} />}</span>
        <span className="text-[13px] leading-snug">
          <b>{state.confirmed ? "Confirmed with the customer" : "Tap to confirm with the customer"}</b>: this plot is {Math.round(m.areaSqft).toLocaleString("en-IN")} sq ft, {m.widthM.toFixed(2)} m × {m.depthM.toFixed(2)} m.
        </span>
      </button>
      <FrameCheck
        corners={state.corners}
        pin={state.pin}
        onApply={(corners) =>
          update((s) => {
            const mm = measureFrame(corners);
            return refreshPlans({ ...s, corners, confirmed: false, proposal: { ...s.proposal, plotWidthM: +mm.widthM.toFixed(2), plotDepthM: +mm.depthM.toFixed(2) } });
          })
        }
      />
      {m.skewM > 0.3 && <p className="rounded-xl bg-[rgba(201,138,23,.12)] px-3 py-2 text-[12px] text-[var(--p-review)]">The plot is not a true rectangle (corners up to {m.skewM.toFixed(1)} m off). The design uses the average: {m.widthM.toFixed(2)} × {m.depthM.toFixed(2)} m.</p>}

      <More icon={<Ruler size={16} />} title="Adjust to the survey sketch" summary="Type frontage and depth, or turn the frame by a few degrees">
        <p className="text-[12.5px] leading-snug text-[var(--p-muted)]">Drag the four white corners on the map onto the boundary stones, or type the dimensions from the patta / FMB sketch.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[12px] text-[var(--p-muted)]">
            Frontage (m)
            <input className="p-input mt-1 font-mono" type="number" step="0.1" value={+w.toFixed(2)} onChange={(e) => setW(+e.target.value)} />
          </label>
          <label className="text-[12px] text-[var(--p-muted)]">
            Depth (m)
            <input className="p-input mt-1 font-mono" type="number" step="0.1" value={+dp.toFixed(2)} onChange={(e) => setDp(+e.target.value)} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="p-btn h-9 text-[12.5px]" onClick={() => w > 3 && dp > 3 && rect(w, dp)}>
            <Check size={14} /> Apply {(w * dp * 10.7639).toFixed(0)} sq ft
          </button>
          <span className="flex items-center gap-1">
            <Compass size={14} className="text-[var(--p-muted)]" />
            {[-5, -1, 1, 5].map((r) => (
              <button key={r} onClick={() => rect(m.widthM, m.depthM, r)} className="h-8 rounded-full bg-[var(--p-sunk)] px-2.5 font-mono text-[11px] hover:bg-white">
                {r > 0 ? "+" : ""}
                {r}°
              </button>
            ))}
          </span>
        </div>
        <p className="text-[11.5px] text-[var(--p-faint)]">Faces {Math.round(m.bearing)}° (towards the road). Frame started from the OpenStreetMap footprint{state.placeId ? " and the sample survey size" : ""}.</p>
      </More>

      <div data-coach="geo">
      <More icon={<Crosshair size={16} />} title="Coordinates" summary={`Pin and four corners · ${m.centre.lat.toFixed(5)}° N, ${m.centre.lng.toFixed(5)}° E`}>
        <div className="p-card divide-y divide-[var(--p-line)] font-mono text-[11.5px]">
          {(
            [
              ["Pin", state.pin],
              ["Plot centre", m.centre],
              ["Front left", state.corners[0]],
              ["Front right", state.corners[1]],
              ["Rear right", state.corners[2]],
              ["Rear left", state.corners[3]],
            ] as const
          ).map(([k, p]) => (
            <div key={k} className="flex items-center justify-between gap-2 px-3.5 py-1.5">
              <span className="font-sans text-[12px] text-[var(--p-muted)]">{k}</span>
              <span>
                {p.lat.toFixed(6)}° N, {p.lng.toFixed(6)}° E
              </span>
            </div>
          ))}
        </div>
        <button
          className="p-btn h-8 text-[12px]"
          onClick={() => navigator.clipboard?.writeText(state.corners.map((c) => `${c.lat.toFixed(6)},${c.lng.toFixed(6)}`).join(" | "))}
        >
          Copy corner coordinates
        </button>
      </More>
      </div>

      <div data-coach="records">
      <More icon={<MapPin size={16} />} title="Owner and land record" summary={[state.owner, state.surveyNo].filter(Boolean).join(" · ") || "Owner name, khasra / survey number"}>
        <div className="space-y-2">
          <input className="p-input" placeholder="Owner name" value={state.owner} onChange={(e) => update((s) => ({ ...s, owner: e.target.value }))} />
          <div className="grid grid-cols-2 gap-2">
            <input className="p-input" placeholder={state.region === "indore" ? "Khasra no." : "Survey / T.S. no."} value={state.surveyNo} onChange={(e) => update((s) => ({ ...s, surveyNo: e.target.value }))} />
            <input className="p-input" placeholder={state.region === "indore" ? "Plot / scheme no." : "Patta no."} value={state.pattaNo} onChange={(e) => update((s) => ({ ...s, pattaNo: e.target.value }))} />
          </div>
          {/* Official records: owner and survey details live behind each state's login / CAPTCHA, so Prach hands off with the coordinates ready. */}
          <div className="rounded-2xl border border-[var(--p-line)] bg-[var(--p-card)] p-3">
            <p className="text-[12px] font-semibold">Check the official record</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--p-muted)]">
              {state.region === "indore"
                ? "MP Bhulekh shows the khasra and owner; the IMC property record shows the plot and tax. Coordinates are copied for the map search."
                : "Tamil Nilam (TNGIS) finds the survey number at this point after you sign in; e-Sevai then shows the patta, chitta and owner after its CAPTCHA."}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(state.region === "indore"
                ? [
                    ["MP Bhulekh", "https://mpbhulekh.gov.in/"],
                    ["IMC property", "https://www.imcindore.mp.gov.in/"],
                  ]
                : [
                    ["Tamil Nilam map", "https://tngis.tn.gov.in/apps/gi_viewer/"],
                    ["Patta / Chitta (e-Sevai)", "https://eservices.tn.gov.in/eservicesnew/home.html"],
                  ]
              ).map(([l, href]) => (
                <a
                  key={l}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => navigator.clipboard?.writeText(`${state.pin.lat.toFixed(6)}, ${state.pin.lng.toFixed(6)}`)}
                  className="p-btn h-8 text-[11.5px]"
                >
                  {l} ↗
                </a>
              ))}
            </div>
            {state.placeId && <p className="mt-2 text-[10.5px] text-[var(--p-faint)]">Sample plot: the owner, survey and patta above are illustrative.</p>}
          </div>
          <p className="truncate text-[12px] text-[var(--p-muted)]" title={state.address}>
            <MapPin size={12} className="mr-1 inline" />
            {state.address}
          </p>
        </div>
      </More>
      </div>

    </>
  );
}

// ── 3. Site ──
export function SitePanel({ state, d, osm, view, setView, update }: { state: ProjectState; d: Derived; osm: OsmData | null; view: ViewState; setView: (fn: (v: ViewState) => ViewState) => void; update: Update }) {
  const site = useMemo(() => (osm ? readSite(state.pin, osm, { widthM: state.proposal.plotWidthM, depthM: state.proposal.plotDepthM }) : null), [osm, state.pin, state.proposal.plotWidthM, state.proposal.plotDepthM]);
  const ad = nearestAerodrome(state.pin);
  const coastKm = state.region === "indore" ? null : distanceToPolylineKm(state.pin, COAST_CHENNAI);
  const env = d.feas.envelope;
  const p = state.proposal;
  const plotM2 = p.plotWidthM * p.plotDepthM;
  const lim = state.region === "indore" ? indoreLimits(plotM2) : null;
  const greens = osm?.greens?.length ?? 0;
  const trees = osm?.trees?.length ?? 0;
  const fsiMax = lim ? lim.far : 2.0;
  return (
    <>
      <div className="p-card overflow-hidden">
        <div className="bg-[var(--p-ink)] px-5 py-4 text-[#fbf8f2]">
          <p className="text-[11px] font-semibold uppercase tracking-[.12em] opacity-70">You can build here</p>
          <p className="mt-1 text-[22px] font-semibold leading-tight tracking-tight">
            {state.region === "indore" ? `G+${Math.max(0, Math.floor((env.maxHeightM - 0.45) / 3) - 1)}` : `${env.maxFloors} floors`} · up to {env.maxHeightM} m · {sqft(fsiMax * plotM2)}
          </p>
          <p className="mt-1.5 text-[12.5px] opacity-80">
            {d.route.title} · {d.route.sla.replace(/^Target /, "target ")}
          </p>
        </div>
      </div>
      <Section kicker={state.region === "indore" ? "MP Bhumi Vikas Rules 2012" : "TN CDBR 2019"} title="What the rules allow here">
        <div className="p-card divide-y divide-[var(--p-line)]">
          {[
            ["Height", `up to ${env.maxHeightM} m`],
            ["Floors", state.region === "indore" ? `G+${Math.max(0, Math.floor((env.maxHeightM - 0.45) / 3) - 1)} by height` : `${env.maxFloors} counted floors${p.areaClass === "ews" ? "" : " (G+2 or stilt+3)"}`],
            [state.region === "indore" ? "FAR" : "FSI", `${fsiMax.toFixed(2)} → up to ${sqft(fsiMax * plotM2)} built`],
            ...(lim ? [["Ground coverage", `${Math.round(lim.coverage * 100)}% → ${sqft(lim.coverage * plotM2)} footprint`]] : []),
            ["Front setback", `${env.front} m`],
            ["Rear setback", env.rear ? `${env.rear} m` : "Nil at this height"],
            ["Side setbacks", `${env.side1} m / ${env.side2} m`],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
              <span className="text-[var(--p-muted)]">{k}</span>
              <span className="text-right font-medium">{v}</span>
            </div>
          ))}
        </div>
        <div className="p-card flex items-start gap-3 p-4">
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[rgba(224,115,74,.14)] text-[var(--p-accent)]">
            <RotateCw size={15} />
          </span>
          <div className="text-[12.5px] leading-snug">
            <p className="font-semibold">Likely route: {d.route.title}</p>
            <p className="mt-0.5 text-[var(--p-muted)]">
              {d.route.authority.name} · {d.route.sla}
            </p>
          </div>
        </div>
        <p className="flex items-start gap-2 text-[11.5px] leading-snug text-[var(--p-faint)]">
          {ad.km <= 20 ? <Plane size={13} className="mt-0.5 shrink-0" /> : coastKm !== null && coastKm < 0.8 ? <Waves size={13} className="mt-0.5 shrink-0" /> : <Trees size={13} className="mt-0.5 shrink-0" />}
          The green box in 3D is the volume you may build in. Figures from secondary copies of the rules; confirm with the authority.
        </p>
      </Section>
      <Section kicker="Confirm" title="Street and area">
        <Slider label="Road width (measure at site)" value={p.roadWidthM} min={3} max={30} step={0.1} onChange={(v) => update((s) => refreshPlans({ ...s, proposal: { ...s.proposal, roadWidthM: +v.toFixed(1) } }))} />
        {state.region === "indore" ? (
          <div>
            <span className="mb-1.5 block text-[12.5px] text-[var(--p-muted)]">Building type</span>
            <Seg value={state.form} options={[["row", "Row house"], ["semi", "Semi-detached"], ["detached", "Detached"]]} onChange={(v) => update((s) => ({ ...s, form: v }))} />
          </div>
        ) : (
          <div>
            <span className="mb-1.5 block text-[12.5px] text-[var(--p-muted)]">Area class (master plan)</span>
            <Seg value={p.areaClass} options={[["other", "Other"], ["continuous", "Continuous"], ["ews", "EWS"]]} onChange={(v) => update((s) => ({ ...s, proposal: { ...s.proposal, areaClass: v } }))} />
          </div>
        )}
      </Section>

      <Section kicker="Within 100 m" title="What surrounds the plot">
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Street in front" value={`${p.roadWidthM.toFixed(1)} m`} sub={`${state.road?.name ?? state.road?.kind ?? "Unnamed"} · ${state.road?.source ?? "default"}`} tone={state.road?.source === "class default" ? "review" : undefined} />
          <Stat label="Buildings" value={site ? site.skyline.count : "—"} sub={site ? `median ${site.skyline.medianM.toFixed(1)} m · tallest ${site.skyline.maxM.toFixed(0)} m` : "loading"} />
          <Stat label="Neighbours" value={site ? `${site.sides.left.toFixed(0)}·${site.sides.right.toFixed(0)}·${site.sides.rear.toFixed(0)} m` : "—"} sub="left · right · rear height" />
          <Stat label="Green" value={`${greens + (trees ? 1 : 0) ? greens : 0} parks`} sub={`${trees} mapped trees`} />
          <Stat label="Airport" value={`${ad.km.toFixed(1)} km`} sub={`${ad.code}${ad.km <= 20 ? " · height NOC zone" : ""}`} tone={ad.km <= 20 ? "review" : undefined} />
          {coastKm !== null ? <Stat label="Coast" value={coastKm < 1 ? `${Math.round(coastKm * 1000)} m` : `${coastKm.toFixed(1)} km`} sub={coastKm < 0.8 ? "near the CRZ line" : "inland of CRZ"} tone={coastKm < 0.8 ? "review" : undefined} /> : <Stat label="Zone" value="Residential" sub="Indore Development Plan 2021" />}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-[var(--p-muted)]">Layer</span>
          <Seg small value={view.layer} options={[["photo", "Real"], ["clay", "Model"], ["real", "Google 3D"], ["heights", "Heights"], ["figure", "Figure"]]} onChange={(v) => setView((x) => ({ ...x, layer: v }))} />
        </div>
        <label className="flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
          <input type="checkbox" checked={view.existing} onChange={(e) => setView((x) => ({ ...x, existing: e.target.checked }))} /> Show the existing structure on the plot (to be demolished)
        </label>
        <label className="flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
          <input type="checkbox" checked={!!view.vastu} onChange={(e) => setView((x) => ({ ...x, vastu: e.target.checked }))} /> Vastu check: the plan on the eight zones, turned to true north
        </label>
      </Section>

      <div data-coach="living">
        <More icon={<Camera size={16} />} title="Living here" summary="Street View around the plot, air, weather and rooftop solar · Google Maps Platform">
          <SiteLife pin={state.pin} />
        </More>
      </div>
    </>
  );
}

/**
 * The plot's four corners as GPS points (WGS 84). A sale deed records one
 * geo-tagged point; land-record parcel maps (ULPIN / Bhu-Aadhar, NAKSHA,
 * SVAMITVA) store every vertex. Prach keeps all four and exports them.
 * Phone GPS is good to 3–5 m, so a DGPS survey is the legal answer; these
 * corners come from the satellite photo the user aligned them on.
 */
function CornerGps({ corners, onMove }: { corners: ProjectState["corners"]; onMove: (c: ProjectState["corners"]) => void }) {
  const [copied, setCopied] = useState(false);
  const [sel, setSel] = useState(0);
  // Google's photo stops at zoom 20 here (about 15 cm a pixel): nudge a corner 10 cm at a time for the last bit.
  const nudge = (east: number, north: number) => {
    const c = corners[sel];
    const k = Math.cos((c.lat * Math.PI) / 180);
    const next = [...corners] as ProjectState["corners"];
    next[sel] = { lat: c.lat + north / 111320, lng: c.lng + east / (111320 * k) };
    onMove(next);
  };
  const names = ["A · front left", "B · front right", "C · rear right", "D · rear left"];
  const geo = () =>
    JSON.stringify({
      type: "Feature",
      properties: { name: "Plot boundary (Prach)", crs: "WGS 84", source: "aligned on satellite imagery; confirm with DGPS survey" },
      geometry: { type: "Polygon", coordinates: [[...corners, corners[0]].map((c) => [+c.lng.toFixed(7), +c.lat.toFixed(7)])] },
    });
  const download = () => {
    const url = URL.createObjectURL(new Blob([geo()], { type: "application/geo+json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "plot-corners.geojson";
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="p-card p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-[13px] font-semibold">
          <Crosshair size={15} className="text-[var(--p-accent)]" /> Corner GPS · WGS 84
        </p>
        <span className="rounded-full bg-[var(--p-sunk)] px-2 py-0.5 font-mono text-[10px] text-[var(--p-muted)]">ULPIN-ready</span>
      </div>
      <ol className="mt-2.5 space-y-1.5">
        {corners.map((c, i) => (
          <li key={i} onClick={() => setSel(i)} className={`flex cursor-pointer items-baseline justify-between gap-2 rounded-md border-b border-dashed border-[var(--p-line)] px-1 pb-1.5 last:border-0 ${sel === i ? "bg-[var(--p-sunk)]" : ""}`}>
            <span className="text-[11.5px] text-[var(--p-muted)]">{names[i]}</span>
            <span className="font-mono text-[12px] font-semibold">
              {c.lat.toFixed(6)}, {c.lng.toFixed(6)}
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex items-center gap-2">
        <span className="text-[11.5px] text-[var(--p-muted)]">Nudge {"ABCD"[sel]} by 10 cm</span>
        <div className="ml-auto flex gap-1">
          {([["←", -0.1, 0], ["↑", 0, 0.1], ["↓", 0, -0.1], ["→", 0.1, 0]] as const).map(([l, e, n]) => (
            <button key={l} onClick={() => nudge(e, n)} className="p-btn h-8 w-8 justify-center p-0 text-[13px]" aria-label={`Move corner ${"ABCD"[sel]} ${l}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex gap-2">
        <button
          onClick={() => {
            navigator.clipboard?.writeText(corners.map((c, i) => `${"ABCD"[i]} ${c.lat.toFixed(6)}, ${c.lng.toFixed(6)}`).join("\n"));
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
          className="p-btn h-8 flex-1 text-[12px]"
        >
          {copied ? "Copied" : "Copy corners"}
        </button>
        <button onClick={download} className="p-btn h-8 flex-1 text-[12px]">
          GeoJSON for the survey
        </button>
      </div>
      <p className="mt-2 text-[11px] leading-snug text-[var(--p-muted)]">Deeds keep one geo-tagged point (TN since Oct 2023, MP SAMPADA 2.0). Parcel maps keep every corner. Phone GPS is ±3–5 m; a licensed DGPS survey settles disputes.</p>
    </div>
  );
}
