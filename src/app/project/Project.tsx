"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Box, Building2, ClipboardCheck, Frame, Layers, LoaderCircle, Map as MapIcon, MapPin, PencilRuler, RotateCcw, Stamp } from "lucide-react";
import { parseOverpass, readSite, type OsmData } from "@/lib/site/osm";
import type { LatLng } from "@/lib/site/geo";
import { measureFrame, type PlotFrame } from "@/lib/project/frame";
import { PLACES, type Place } from "@/lib/project/places";
import { derive, initialProject, refreshPlans, type ProjectState } from "@/lib/project/project";
import { setbacksForPlan } from "@/lib/project/rules";
import type { Floor, Room } from "@/lib/project/plan";
import { MapCanvas } from "./MapCanvas";
import { TwinCanvas, type TwinHandle } from "./TwinCanvas";
import type { HoverInfo, Pin } from "./twin";
import { PinPanel, FramePanel, SitePanel } from "./panels/early";
import { PlanBoard, PlanPanel } from "./panels/plan";
import { TwinPanel, TwinToolbar, RoomHover } from "./panels/twin";
import { RulesPanel, rulePins } from "./panels/rules";
import { ApprovalBoard, ApprovalPanel } from "./panels/approval";

export type StepId = "pin" | "frame" | "site" | "plan" | "twin" | "rules" | "submit";

export const STEPS: { id: StepId; n: number; title: string; short: string; icon: typeof MapPin }[] = [
  { id: "pin", n: 1, title: "Pin the address", short: "Pin", icon: MapPin },
  { id: "frame", n: 2, title: "Frame the plot", short: "Frame", icon: Frame },
  { id: "site", n: 3, title: "Read 100 m around", short: "Site", icon: MapIcon },
  { id: "plan", n: 4, title: "Plan the building", short: "Plan", icon: PencilRuler },
  { id: "twin", n: 5, title: "3D twin", short: "3D", icon: Box },
  { id: "rules", n: 6, title: "Rule check", short: "Rules", icon: ClipboardCheck },
  { id: "submit", n: 7, title: "Submit for approval", short: "Approval", icon: Stamp },
];

const KEY = "prach-project-v2";

function loadSaved(): { state: ProjectState | null; step: StepId } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { state: null, step: "pin" };
    const j = JSON.parse(raw) as { state: ProjectState; step: StepId };
    if (j.state?.v !== 2) return { state: null, step: "pin" };
    // Suggested plans are regenerated so layout improvements reach saved work.
    return { state: refreshPlans(j.state), step: j.step };
  } catch {
    return { state: null, step: "pin" };
  }
}

export interface ViewState {
  focus: number | "all";
  labels: boolean;
  hour: number;
  progress: number | null;
  cutaway: number;
  layer: "clay" | "heights" | "figure";
  existing: boolean;
}

export default function Project() {
  const [saved] = useState(loadSaved);
  const [state, setState] = useState<ProjectState | null>(saved.state);
  const [step, setStep] = useState<StepId>(saved.state ? saved.step : "pin");
  const [osm, setOsm] = useState<OsmData | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pin, setPin] = useState<LatLng | null>(saved.state?.pin ?? null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [picked, setPicked] = useState<{ room: Room; floor: Floor } | null>(null);
  const [progressText, setProgressText] = useState("");
  const [view, setView] = useState<ViewState>({ focus: "all", labels: true, hour: 15, progress: null, cutaway: 1, layer: "clay", existing: true });
  const twin = useRef<TwinHandle>(null);

  // persist
  useEffect(() => {
    try {
      if (state) localStorage.setItem(KEY, JSON.stringify({ state, step }));
    } catch {
      /* private mode: fine */
    }
  }, [state, step]);

  const say = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), 4200);
  }, []);

  // site data for a saved project (OSM is not persisted)
  const osmFor = useRef<string>("");
  const fetchOsm = useCallback(async (at: LatLng, file?: string): Promise<OsmData> => {
    const tryFile = file ? await fetch(file).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
    if (tryFile) return parseOverpass(tryFile);
    const r = await fetch(`/api/osm?lat=${at.lat.toFixed(6)}&lng=${at.lng.toFixed(6)}`);
    if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? "OpenStreetMap is busy");
    return parseOverpass(await r.json());
  }, []);

  useEffect(() => {
    if (!state || osm) return;
    const key = `${state.pin.lat},${state.pin.lng}`;
    if (osmFor.current === key) return;
    osmFor.current = key;
    const place = PLACES.find((p) => p.id === state.placeId);
    fetchOsm(state.pin, place?.osm)
      .then(setOsm)
      .catch((e) => say(String(e.message ?? e)));
  }, [state, osm, fetchOsm, say]);

  const start = useCallback(
    async (at: LatLng, address: string, place?: Place) => {
      setBusy(place ? `Opening ${place.area}…` : "Reading the street from OpenStreetMap…");
      setPin(at);
      try {
        const data = await fetchOsm(at, place?.osm);
        const site = readSite(at, data, place?.plot ?? { widthM: 9, depthM: 15 });
        const s = initialProject({ place, address, pin: at, site });
        osmFor.current = `${at.lat},${at.lng}`;
        setOsm(data);
        setState(s);
        setPicked(null);
        setView((v) => ({ ...v, focus: "all", progress: null }));
        setStep("frame");
      } catch (e) {
        say(String((e as Error).message ?? e));
      } finally {
        setBusy(null);
      }
    },
    [fetchOsm, say],
  );

  const d = useMemo(() => (state ? derive(state) : null), [state]);

  const update = useCallback((fn: (s: ProjectState) => ProjectState) => setState((s) => (s ? fn(s) : s)), []);

  const origin = useMemo(() => {
    if (!state || !d) return { u: 0, v: 0 };
    if (d.plan.source === "suggested") return { u: state.proposal.setbacks.side1, v: state.proposal.setbacks.front };
    return { u: state.placement.left, v: state.placement.front };
  }, [state, d]);

  const pins: Pin[] = useMemo(() => (state && d && (step === "rules" || step === "twin") ? rulePins(state, d) : []), [state, d, step]);

  const canvasKind = step === "pin" || step === "frame" ? "map" : step === "plan" ? "plan" : step === "submit" ? "approval" : "twin";

  const go = (id: StepId) => {
    if (!state && id !== "pin") return;
    setStep(id);
    setHover(null);
    if (canvasKind === "twin") window.setTimeout(() => (id === "twin" ? twin.current?.flyIn() : id === "rules" ? twin.current?.view("aerial") : id === "site" ? twin.current?.view("context") : null), 60);
    if (id === "twin" || id === "rules") {
      const homes = d?.plan.floors.filter((f) => f.use === "home") ?? [];
      setView((v) => ({ ...v, focus: id === "twin" ? (homes[0]?.level ?? 0) : "all", progress: null }));
    }
  };
  const idx = STEPS.findIndex((s) => s.id === step);
  const next = () => idx < STEPS.length - 1 && go(STEPS[idx + 1].id);
  const prev = () => idx > 0 && go(STEPS[idx - 1].id);

  const setCorners = (c: PlotFrame["corners"]) =>
    update((s) => {
      const m = measureFrame(c);
      const proposal = { ...s.proposal, plotWidthM: +m.widthM.toFixed(2), plotDepthM: +m.depthM.toFixed(2) };
      return refreshPlans({ ...s, corners: c, confirmed: false, proposal });
    });

  const chooseCustomPlacement = (front: number, left: number) =>
    update((s) => {
      const plan = s.plans.find((p) => p.id === s.planId);
      if (!plan || plan.source === "suggested") return s;
      const sb = setbacksForPlan(s.proposal.plotWidthM, s.proposal.plotDepthM, plan.w, plan.d, front, left);
      return { ...s, placement: { front, left }, proposal: { ...s.proposal, setbacks: sb } };
    });

  return (
    <div className="proj fixed inset-0 z-40 flex flex-col overflow-hidden">
      {/* top bar */}
      <header className="flex h-14 shrink-0 items-center gap-3 px-3 sm:px-5">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-[var(--p-ink)] text-[#fbf8f2]">
            <Building2 size={16} />
          </span>
          <span className="hidden sm:inline">Prach</span>
        </Link>
        <nav className="no-scrollbar mx-auto flex min-w-0 items-center gap-1 overflow-x-auto rounded-full bg-[var(--p-sunk)] p-1">
          {STEPS.map((s, i) => {
            const on = s.id === step;
            const done = i < idx;
            const Icon = s.icon;
            return (
              <button key={s.id} onClick={() => go(s.id)} disabled={!state && s.id !== "pin"} className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition disabled:opacity-40 ${on ? "text-[#fbf8f2]" : done ? "text-[var(--p-ink)]" : "text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
                {on && <motion.span layoutId="step-pill" className="absolute inset-0 rounded-full bg-[var(--p-ink)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative font-mono text-[10.5px] opacity-70">{s.n}</span>
                <Icon size={14} className="relative" />
                <span className="relative hidden md:inline">{s.short}</span>
              </button>
            );
          })}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <Link href="/studio" className="p-btn h-9 text-[12.5px]">
            <Layers size={14} /> City 3D
          </Link>
          {state && (
            <button
              onClick={() => {
                localStorage.removeItem(KEY);
                setState(null);
                setOsm(null);
                setStep("pin");
              }}
              className="p-btn h-9 text-[12.5px]"
              title="Start a new project"
            >
              <RotateCcw size={14} /> New
            </button>
          )}
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 lg:flex-row">
        {/* canvas */}
        <section className="relative h-[46vh] shrink-0 overflow-hidden rounded-[26px] border border-[var(--p-line)] bg-[#e9e2d6] lg:h-auto lg:flex-1">
          {canvasKind === "map" && (
            <MapCanvas mode={step === "pin" ? "pin" : "frame"} pin={pin} corners={state?.corners ?? null} osm={osm} onPin={(p) => setPin(p)} onCorners={setCorners} />
          )}
          {canvasKind === "twin" && state && d && (
            <>
              <TwinCanvas
                ref={twin}
                measure={d.measure}
                osm={osm}
                proposal={state.proposal}
                pin={state.pin}
                plan={step === "site" ? null : d.plan}
                origin={origin}
                focus={step === "site" ? "all" : view.focus}
                labels={view.labels}
                envelope={step === "site" ? d.feas.envelope : null}
                setbacks={step === "rules" ? d.feas.envelope : null}
                existing={step === "site" && view.existing}
                pins={pins}
                hour={view.hour}
                progress={step === "twin" ? view.progress : null}
                cutaway={view.cutaway}
                layer={step === "site" ? view.layer : "clay"}
                initialView={step === "site" ? "context" : step === "twin" ? "fly" : "aerial"}
                onHover={setHover}
                onPick={(h) => {
                  setPicked(h);
                }}
                onProgressText={setProgressText}
              />
              {step !== "site" && <TwinToolbar state={state} d={d} view={view} setView={setView} twin={twin} progressText={progressText} />}
              {hover && step !== "site" && <RoomHover hover={hover} d={d} />}
              {!osm && (
                <div className="absolute inset-0 grid place-items-center">
                  <LoaderCircle className="animate-spin text-[var(--p-muted)]" />
                </div>
              )}
              <p className="pointer-events-none absolute bottom-2 left-3 text-[10px] text-[var(--p-muted)]">Streets and footprints © OpenStreetMap contributors · heights estimated unless mapped</p>
            </>
          )}
          {canvasKind === "plan" && state && d && <PlanBoard state={state} d={d} origin={origin} picked={picked} setPicked={setPicked} />}
          {canvasKind === "approval" && state && d && <ApprovalBoard state={state} d={d} origin={origin} />}

          <AnimatePresence>
            {busy && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-20 grid place-items-center bg-[#efe9df]/70 backdrop-blur-sm">
                <div className="p-card flex items-center gap-3 px-5 py-4 text-[14px] font-medium">
                  <LoaderCircle size={18} className="animate-spin text-[var(--p-accent)]" /> {busy}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* panel */}
        <aside className="p-scroll flex min-h-0 w-full shrink-0 flex-col overflow-y-auto rounded-[26px] border border-[var(--p-line)] bg-[#f6f1e8] lg:w-[420px]">
          <div className="sticky top-0 z-10 border-b border-[var(--p-line)] bg-[#f6f1e8]/95 px-5 pb-3 pt-4 backdrop-blur">
            <p className="p-kicker">
              Step {STEPS[idx].n} of 7{state ? ` · ${PLACES.find((p) => p.id === state.placeId)?.area ?? "Your address"}` : ""}
            </p>
            <h2 className="mt-0.5 text-[22px] font-semibold tracking-tight">{STEPS[idx].title}</h2>
          </div>
          <div className="flex-1 space-y-6 px-5 py-5">
            {step === "pin" && <PinPanel pin={pin} state={state} busy={!!busy} onPlace={(p) => start(p.at, p.address, p)} onAddress={(at, label) => start(at, label)} onUsePin={() => pin && start(pin, `Dropped pin ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`)} setPin={setPin} />}
            {step === "frame" && state && d && <FramePanel state={state} d={d} update={update} />}
            {step === "site" && state && d && <SitePanel state={state} d={d} osm={osm} view={view} setView={setView} update={update} />}
            {step === "plan" && state && d && <PlanPanel state={state} d={d} update={update} say={say} placement={chooseCustomPlacement} />}
            {step === "twin" && state && d && <TwinPanel state={state} d={d} view={view} setView={setView} twin={twin} picked={picked} setPicked={setPicked} update={update} />}
            {step === "rules" && state && d && <RulesPanel state={state} d={d} update={update} say={say} setView={setView} twin={twin} />}
            {step === "submit" && state && d && <ApprovalPanel state={state} d={d} update={update} say={say} />}
          </div>
          {state && (
            <div className="sticky bottom-0 flex items-center gap-2 border-t border-[var(--p-line)] bg-[#f6f1e8]/95 px-5 py-3 backdrop-blur">
              <button onClick={prev} disabled={idx === 0} className="p-btn">
                <ArrowLeft size={16} />
              </button>
              {idx < STEPS.length - 1 ? (
                <button onClick={next} className="p-btn p-btn-primary flex-1 justify-center" disabled={step === "frame" && !state.confirmed}>
                  {step === "frame" && !state.confirmed ? "Confirm the plot first" : `Next: ${STEPS[idx + 1].title}`} <ArrowRight size={16} />
                </button>
              ) : (
                <Link href="/inspect" className="p-btn flex-1 justify-center">
                  After construction: as-built check <ArrowRight size={16} />
                </Link>
              )}
            </div>
          )}
        </aside>
      </main>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }} className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--p-ink)] px-5 py-2.5 text-[13px] font-medium text-[#fbf8f2] shadow-xl">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
