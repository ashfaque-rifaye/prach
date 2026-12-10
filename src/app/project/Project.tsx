"use client";

import { Real3D } from "./Real3D";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Icon3D, Logo, type Icon3DName } from "@/components/Icon3D";
import { UserChip } from "@/components/UserChip";
import { userKey } from "@/lib/auth/session";
import { Coach } from "./Coach";
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import { parseOverpass, readSite, type OsmData } from "@/lib/site/osm";
import type { LatLng } from "@/lib/site/geo";
import { measureFrame, uvToLatLng, type PlotFrame } from "@/lib/project/frame";
import { PLACES, type Place } from "@/lib/project/places";
import { derive, initialProject, programToProposal, refreshPlans, type ProjectState } from "@/lib/project/project";
import { regionOf, setbacksForPlan } from "@/lib/project/rules";
import { track } from "@/lib/analytics/track";
import type { Floor, Room } from "@/lib/project/plan";
import { MapCanvas } from "./MapCanvas";
import { TwinCanvas, type TwinHandle } from "./TwinCanvas";
import type { HoverInfo, Pin } from "./twin";
import { PinPanel, FramePanel, SitePanel } from "./panels/early";
import { PlanBoard, PlanPanel } from "./panels/plan";
import { TwinPanel, TwinToolbar, RoomHover } from "./panels/twin";
import { RulesPanel, rulePins } from "./panels/rules";
import { ApprovalBoard, ApprovalPanel, AsBuiltLink } from "./panels/approval";
import { Guide, type AgentAction } from "./Guide";

export type StepId = "pin" | "frame" | "site" | "plan" | "twin" | "rules" | "submit";

export const STEPS: { id: StepId; n: number; title: string; short: string; icon: Icon3DName; desc: string; tour: string }[] = [
  { id: "pin", n: 1, title: "Pin the address", short: "Pin", icon: "pin", desc: "Find the client's plot on the satellite map.", tour: "Start from the client's address: Google search or a tap on the satellite map. No globe, straight to the plot." },
  { id: "frame", n: 2, title: "Frame the plot", short: "Frame", icon: "frame", desc: "Draw the boundary; area and side lengths update live.", tour: "Frame the plot on the photo. Side lengths and area in sq ft, grounds and cents update as the corners move; the customer confirms." },
  { id: "site", n: 3, title: "Read 100 m around", short: "Site", icon: "site", desc: "Streets, neighbours and what the rules allow here.", tour: "Prach reads the real street from OpenStreetMap and shows, as a green box, exactly how much the rules let you build here." },
  { id: "plan", n: 4, title: "Plan the building", short: "Plan", icon: "plan", desc: "Pick a generated layout, edit walls, or upload your own.", tour: "Floor plans that fit the plot, drawn to the rules. Edit walls right here, or bring your architect's PDF, photo or CAD file." },
  { id: "twin", n: 5, title: "3D twin", short: "3D", icon: "twin", desc: "Roof-off model on its street: hover, walk in, play 4D.", tour: "The roof lifts off: every room on its real street. Hover a room, walk in, play the build month by month, export to Autodesk or Blender." },
  { id: "rules", n: 6, title: "Rule check", short: "Rules", icon: "rules", desc: "What you can, cannot, and should do instead.", tour: "Every rule checked and pinned on the model: you can, you cannot, and do this instead, with one-click fixes." },
  { id: "submit", n: 7, title: "Submit for approval", short: "Approval", icon: "submit", desc: "The right office, its form, documents, fees and tracking.", tour: "Prach picks the right office and route, fills its form, lists documents and fees, and tracks the file while the officer reviews it on their desk." },
];

// Saved work belongs to the signed-in user.
const projectKey = () => userKey("prach-project-v2");

function loadSaved(): { state: ProjectState | null; step: StepId } {
  try {
    // "Start a project" from the homepage always begins fresh, at the user's own pin.
    if (new URLSearchParams(window.location.search).has("new")) {
      localStorage.removeItem(projectKey());
      return { state: null, step: "pin" };
    }
    const raw = localStorage.getItem(projectKey());
    if (!raw) return { state: null, step: "pin" };
    const j = JSON.parse(raw) as { state: ProjectState; step: StepId };
    if (j.state?.v !== 2) return { state: null, step: "pin" };
    // The Indore sample's owner was renamed to match the pitch story (the Sharma family).
    if (j.state.owner === "Sample owner (Indore)") j.state.owner = "R. Sharma (sample)";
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
  layer: "clay" | "heights" | "figure" | "real";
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
  const [view, setView] = useState<ViewState>({ focus: "all", labels: typeof window === "undefined" || window.innerWidth >= 640, hour: 15, progress: null, cutaway: 1, layer: "clay", existing: true });
  const twin = useRef<TwinHandle>(null);
  const [coach, setCoach] = useState<number | null>(null);

  // Analytics: how far each visit gets in the flow, and on which sample or region.
  const placeId = state?.placeId ?? (state ? "own" : "none");
  const region = state?.pin ? regionOf(state.pin) : "none";
  useEffect(() => {
    track("step", { step, place: placeId, region });
  }, [step, placeId, region]);

  // persist
  useEffect(() => {
    try {
      if (state) localStorage.setItem(projectKey(), JSON.stringify({ state, step }));
    } catch {
      /* private mode: fine */
    }
  }, [state, step]);

  const say = useCallback((t: string) => {
    setToast(t);
    // Longer messages stay up longer, so they can be read out on stage.
    window.setTimeout(() => setToast((x) => (x === t ? null : x)), Math.min(9000, 3200 + t.length * 40));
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
    async (at: LatLng, address: string, place?: Place, then: StepId = "frame") => {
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
        setView((v) => ({ ...v, focus: then === "twin" ? (s.plans.find((p) => p.id === s.planId)?.floors.find((f) => f.use === "home")?.level ?? 0) : "all", progress: null }));
        setStep(then);
      } catch (e) {
        say(String((e as Error).message ?? e));
      } finally {
        setBusy(null);
      }
    },
    [fetchOsm, say],
  );

  // Deep link: /project?place=velachery&step=3d opens a sample project at a step.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current) return;
    linked.current = true;
    const q = new URLSearchParams(window.location.search);
    const place = PLACES.find((p) => p.id === q.get("place"));
    if (!place) return;
    const alias: Record<string, StepId> = { "3d": "twin", approval: "submit" };
    const want = q.get("step") ?? "frame";
    const stepId = (alias[want] ?? (STEPS.some((x) => x.id === want) ? want : "frame")) as StepId;
    // Reuse the saved project only if it is this sample at its current pin (samples get re-surveyed).
    if (state?.placeId === place.id && state.pin.lat === place.at.lat && state.pin.lng === place.at.lng) {
      const home = derive(state).plan.floors.find((f) => f.use === "home")?.level ?? 0;
      window.setTimeout(() => {
        setStep(stepId);
        if (stepId === "twin") setView((v) => ({ ...v, focus: home }));
      }, 0);
      return;
    }
    window.setTimeout(() => start(place.at, place.address, place, stepId), 0);
  }, [state, start]);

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
    // The 3D scene stays alive between steps, so frame the camera for the step we arrive at.
    if (id !== step) window.setTimeout(() => (id === "twin" ? twin.current?.flyIn() : id === "rules" ? twin.current?.view("aerial") : id === "site" ? twin.current?.view("context") : null), 60);
    if (id === "twin" || id === "rules") {
      const homes = d?.plan.floors.filter((f) => f.use === "home") ?? [];
      setView((v) => ({ ...v, focus: id === "twin" ? (homes[0]?.level ?? 0) : "all", progress: null }));
    }
  };
  const idx = STEPS.findIndex((s) => s.id === step);

  // Guided onboarding: loads the sample plot, then spotlights each control in turn.
  const startTour = () => {
    try {
      localStorage.setItem("prach-onboarded", "1");
    } catch {}
    const place = PLACES[0];
    const begin = () => window.setTimeout(() => setCoach(0), 500);
    if (state?.placeId === place.id) {
      go("frame");
      begin();
    } else start(place.at, place.address, place, "frame").then(begin);
  };
  // First visit: the guided tour starts on its own (re-run any time from the ? button).
  const firstRun = useRef(false);
  useEffect(() => {
    if (firstRun.current) return;
    firstRun.current = true;
    if (new URLSearchParams(window.location.search).has("new")) window.history.replaceState(null, "", "/project");
    let seen = true;
    try {
      seen = localStorage.getItem("prach-onboarded") === "1";
    } catch {}
    const deep = new URLSearchParams(window.location.search).has("place");
    if (!seen && !deep) window.setTimeout(() => startTour(), 700);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const newProject = () => {
    try {
      localStorage.removeItem(projectKey());
    } catch {}
    setState(null);
    setOsm(null);
    setStep("pin");
    setPin(null);
  };

  // The guide agent's actions: change the brief, pick a layout, fix every rule, move, look.
  useEffect(() => {
    const on = (e: Event) => {
      const acts = (e as CustomEvent<AgentAction[]>).detail ?? [];
      for (const a of acts) {
        if (a.type === "go" && typeof a.step === "string") go(a.step as StepId);
        if (a.type === "guide") setCoach(0);
        if (a.type === "brief")
          update((s) => {
            const cur = s.plans.find((p) => p.id === s.planId);
            const patch: Partial<ProjectState["program"]> = {};
            if (typeof a.bhk === "number") patch.bhk = Math.max(1, Math.min(3, a.bhk)) as 1 | 2 | 3;
            if (a.unitsPerFloor === 1 || a.unitsPerFloor === 2) patch.unitsPerFloor = a.unitsPerFloor;
            if (typeof a.storeys === "number") patch.storeys = Math.max(1, Math.min(4, a.storeys));
            if (typeof a.stilt === "boolean") patch.stilt = a.stilt;
            if (typeof a.stairHead === "boolean") patch.stairHead = a.stairHead;
            const program = { ...s.program, ...patch };
            const u = program.unitsPerFloor * program.storeys || 1;
            let n = refreshPlans({ ...s, program, proposal: programToProposal(s.proposal, program, u) });
            // keep the design we had, so old and new can be compared side by side
            if (cur && cur.source === "suggested") {
              const earlier = { ...cur, id: `earlier-${Date.now().toString(36)}`, source: "edited" as const, name: `Earlier proposal · ${cur.name.replace(/^Option [A-C] · /, "")}` };
              n = { ...n, plans: [...n.plans.filter((p) => !p.id.startsWith("earlier-")), earlier] };
            }
            return n;
          });
        if (a.type === "plan" && typeof a.option === "string")
          update((s) => {
            const sug = s.plans.filter((p) => p.source === "suggested");
            const pick = sug["ABC".indexOf(a.option as string)];
            return pick ? { ...s, planId: pick.id } : s;
          });
        if (a.type === "fixAll") {
          go("rules");
          window.setTimeout(() => window.dispatchEvent(new Event("prach-fixall")), 450);
        }
        if (a.type === "view" && typeof a.name === "string") {
          if (canvasKind !== "twin") go("twin");
          window.setTimeout(() => twin.current?.view(a.name as never), 500);
        }
      }
    };
    window.addEventListener("prach-agent", on);
    return () => window.removeEventListener("prach-agent", on);
  });

  const next = () => idx < STEPS.length - 1 && go(STEPS[idx + 1].id);
  const prev = () => idx > 0 && go(STEPS[idx - 1].id);

  const setCorners = (c: PlotFrame["corners"]) =>
    update((s) => {
      const m = measureFrame(c);
      const proposal = { ...s.proposal, plotWidthM: +m.widthM.toFixed(2), plotDepthM: +m.depthM.toFixed(2) };
      return refreshPlans({ ...s, corners: c, confirmed: false, proposal });
    });

  // demo director hooks: pin anywhere, slide the frame
  useEffect(() => {
    // demo director hooks
    const demo = (e: Event) => {
      const x = (e as CustomEvent<{ op: string; id?: string; lat?: number; lng?: number; address?: string; north?: number; east?: number }>).detail;
      if (x.op === "place" && x.id) {
        const place = PLACES.find((p) => p.id === x.id);
        if (place) start(place.at, place.address, place, "frame");
      }
      if (x.op === "pin" && x.lat !== undefined && x.lng !== undefined) {
        setPin({ lat: x.lat, lng: x.lng });
        start({ lat: x.lat, lng: x.lng }, x.address ?? "Pinned plot", undefined, "frame");
      }
      if (x.op === "shift" && state) {
        const M = 111_320;
        const k = Math.cos((state.pin.lat * Math.PI) / 180);
        setCorners(state.corners.map((q) => ({ lat: q.lat + (x.north ?? 0) / M, lng: q.lng + (x.east ?? 0) / (M * k) })) as PlotFrame["corners"]);
      }
    };
    window.addEventListener("prach-demo", demo);
    return () => window.removeEventListener("prach-demo", demo);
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
          <Logo size={32} />
          <span className="hidden sm:inline">Prach</span>
        </Link>
        <nav data-coach="steps" className="no-scrollbar mx-auto flex min-w-0 items-center gap-1 overflow-x-auto rounded-full bg-[var(--p-sunk)] p-1">
          {STEPS.map((s, i) => {
            const on = s.id === step;
            const done = i < idx;
            return (
              <button key={s.id} onClick={() => go(s.id)} disabled={!state && s.id !== "pin"} className={`relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium transition disabled:opacity-40 ${on ? "text-[#fbf8f2]" : done ? "text-[var(--p-ink)]" : "text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
                {on && <motion.span layoutId="step-pill" className="absolute inset-0 rounded-full bg-[var(--p-ink)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative font-mono text-[10.5px] opacity-70">{s.n}</span>
                <Icon3D name={s.icon} size={22} className={`relative -my-1 transition ${on ? "drop-shadow-[0_1px_0_rgba(255,255,255,.35)]" : !done ? "opacity-80 saturate-[.85]" : ""}`} />
                <span className="relative hidden md:inline">{s.short}</span>
              </button>
            );
          })}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          {state && (
            <button onClick={() => window.dispatchEvent(new Event("prach-ask"))} className="p-btn p-btn-primary h-9 text-[12.5px]">
              <Icon3D name="ask" size={22} className="-my-1 -ml-1" /> <span className="hidden xl:inline">Ask Prach</span>
            </button>
          )}
          <button onClick={startTour} className="p-btn h-9 text-[12.5px]">
            <Icon3D name="tour" size={22} className="-my-1 -ml-1" /> <span className="hidden xl:inline">Guide</span>
          </button>
          <Link href="/projects" className="p-btn h-9 text-[12.5px]">
            <Icon3D name="plan" size={22} className="-my-1 -ml-1" /> <span className="hidden xl:inline">My projects</span>
          </Link>
          <Link href="/studio" className="p-btn h-9 text-[12.5px]">
            <Icon3D name="city" size={22} className="-my-1 -ml-1" /> <span className="hidden xl:inline">City 3D</span>
          </Link>
          {state && (
            <button
              onClick={() => {
                localStorage.removeItem(projectKey());
                setState(null);
                setOsm(null);
                setStep("pin");
              }}
              className="p-btn h-9 text-[12.5px]"
              title="Start a new project"
            >
              <Icon3D name="new" size={22} className="-my-1 -ml-1" /> <span className="hidden xl:inline">New</span>
            </button>
          )}
        </div>
        <UserChip compact />
      </header>

      <main className="flex min-h-0 flex-1 flex-col gap-3 px-3 pb-3 lg:flex-row">
        {/* canvas */}
        <section data-coach={canvasKind === "map" ? "map" : "canvas"} className="relative h-[44svh] shrink-0 overflow-hidden rounded-[22px] border border-[var(--p-line)] bg-[#e9e2d6] lg:h-auto lg:flex-1 lg:rounded-[26px]">
          {canvasKind === "map" && (
            <MapCanvas mode={step === "pin" ? "pin" : "frame"} pin={pin} corners={state?.corners ?? null} osm={osm} onPin={(p) => setPin(p)} onCorners={setCorners} />
          )}
          {canvasKind === "twin" && state && d && step === "site" && view.layer === "real" && (
            <Real3D
              plot={state.corners}
              building={[
                [0, 0],
                [d.plan.w, 0],
                [d.plan.w, d.plan.d],
                [0, d.plan.d],
              ].map(([x, y]) => uvToLatLng(d.measure, origin.u + x, origin.v + y))}
              heightM={d.feas.heightM}
              bearing={d.measure.bearing}
              label={`Google photorealistic 3D · proposed ${d.feas.heightM} m on the real street`}
            />
          )}
          {state && d && step !== "pin" && step !== "frame" && (
            // Mounted once and kept alive across Site, Plan, 3D, Rules and Submit, so moving between
            // steps never rebuilds the WebGL scene. Hidden steps pause it.
            <div className={`absolute inset-0 ${canvasKind === "twin" && !(step === "site" && view.layer === "real") ? "" : "invisible"}`} aria-hidden={canvasKind !== "twin"}>
              <TwinCanvas
                active={canvasKind === "twin" && !(step === "site" && view.layer === "real")}
                ref={twin}
                measure={d.measure}
                osm={osm}
                proposal={state.proposal}
                pin={state.pin}
                street={PLACES.find((p) => p.id === state.placeId)?.street}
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
                layer={step === "site" && view.layer !== "real" ? view.layer : "clay"}
                initialView={step === "site" ? "context" : step === "twin" ? "fly" : "aerial"}
                onHover={setHover}
                onPick={(h) => {
                  setPicked(h);
                }}
                onProgressText={setProgressText}
              />
            </div>
          )}
          {canvasKind === "twin" && state && d && !(step === "site" && view.layer === "real") && (
            <>
              {step !== "site" && <TwinToolbar state={state} d={d} view={view} setView={setView} twin={twin} progressText={progressText} />}
              {hover && step !== "site" && <RoomHover hover={hover} d={d} />}
              {!osm && (
                <div className="absolute inset-0 grid place-items-center">
                  <LoaderCircle className="animate-spin text-[var(--p-muted)]" />
                </div>
              )}
              <p className="pointer-events-none absolute bottom-2 left-3 hidden text-[10px] text-[var(--p-muted)] lg:block">{PLACES.find((p) => p.id === state.placeId)?.street === "pattern" ? "Street drawn from the plot pattern on the satellite photo · neighbour heights typical, not surveyed" : "Streets and footprints © OpenStreetMap contributors · heights estimated unless mapped"}</p>
            </>
          )}
          {canvasKind === "plan" && state && d && <PlanBoard state={state} d={d} origin={origin} picked={picked} setPicked={setPicked} update={update} />}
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
        <aside className="p-scroll flex min-h-0 w-full flex-1 flex-col overflow-y-auto rounded-[22px] border border-[var(--p-line)] bg-[#f6f1e8] lg:w-[420px] lg:flex-none lg:shrink-0 lg:rounded-[26px]">
          <div className="sticky top-0 z-10 border-b border-[var(--p-line)] bg-[#f6f1e8]/95 px-4 pb-2.5 pt-3 backdrop-blur sm:px-5 sm:pb-3 sm:pt-4">
            <p className="p-kicker">
              Step {STEPS[idx].n} of 7{state ? ` · ${PLACES.find((p) => p.id === state.placeId)?.area ?? "Your address"}` : ""}
            </p>
            <h2 className="mt-0.5 text-[19px] font-semibold tracking-tight sm:text-[22px]">{STEPS[idx].title}</h2>
            <p className="mt-0.5 hidden text-[12.5px] text-[var(--p-muted)] sm:block">{STEPS[idx].desc}</p>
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
                <button
                  onClick={() => {
                    // One tap: confirming the plot and moving on are the same intent.
                    if (step === "frame" && !state.confirmed) update((s) => ({ ...s, confirmed: true }));
                    next();
                  }}
                  className="p-btn p-btn-primary flex-1 justify-center"
                >
                  {step === "frame" && !state.confirmed ? "Confirm plot and continue" : `Next: ${STEPS[idx + 1].title}`} <ArrowRight size={16} />
                </button>
              ) : (
                <AsBuiltLink state={state} d={d!} className="p-btn flex-1 justify-center">
                  After construction: as-built check <ArrowRight size={16} />
                </AsBuiltLink>
              )}
            </div>
          )}
        </aside>
      </main>
      <Coach i={coach} setI={setCoach} go={go} step={step} onFinish={newProject} />

      {state && d && <Guide state={state} d={d} step={step} />}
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
