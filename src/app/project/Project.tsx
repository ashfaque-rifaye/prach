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
import { derive, editFloor, initialProject, keepOffRoad, programToProposal, refreshPlans, type ProjectState } from "@/lib/project/project";
import { regionOf, setbacksForPlan } from "@/lib/project/rules";
import { track } from "@/lib/analytics/track";
import type { Floor, Room } from "@/lib/project/plan";
import { MapCanvas } from "./MapCanvas";
import { TwinCanvas, type TwinHandle } from "./TwinCanvas";
import { SeeItBuilt, useSeeItBuilt } from "./SeeItBuilt";
import { AfterBoard, AfterPanel, type Method } from "./AfterPermit";
import type { HoverInfo, Pin } from "./twin";
import { PinPanel, FramePanel, SitePanel } from "./panels/early";
import { PlanBoard, PlanPanel } from "./panels/plan";
import { TwinPanel, TwinToolbar, RoomHover } from "./panels/twin";
import { RulesPanel, rulePins } from "./panels/rules";
import { ApprovalBoard, ApprovalPanel, AsBuiltLink } from "./panels/approval";
import { Guide, type AgentAction } from "./Guide";
import { VastuCard } from "./VastuCard";

export type StepId = "pin" | "frame" | "site" | "plan" | "twin" | "rules" | "submit" | "build";

export const STEPS: { id: StepId; n: number; title: string; short: string; icon: Icon3DName; desc: string; tour: string }[] = [
  { id: "pin", n: 1, title: "Pin the address", short: "Pin", icon: "pin", desc: "Find the client's plot on the satellite map.", tour: "Start from the client's address: Google search or a tap on the satellite map. No globe, straight to the plot." },
  { id: "frame", n: 2, title: "Frame the plot", short: "Frame", icon: "frame", desc: "Draw the boundary; area and side lengths update live.", tour: "Frame the plot on the photo. Side lengths and area in sq ft, grounds and cents update as the corners move; the customer confirms." },
  { id: "site", n: 3, title: "Read 100 m around", short: "Site", icon: "site", desc: "Streets, neighbours and what the rules allow here.", tour: "Prach reads the real street from OpenStreetMap and shows, as a green box, exactly how much the rules let you build here." },
  { id: "plan", n: 4, title: "Plan the building", short: "Plan", icon: "plan", desc: "Pick a generated layout, edit walls, or upload your own.", tour: "Floor plans that fit the plot, drawn to the rules. Edit walls right here, or bring your architect's PDF, photo or CAD file." },
  { id: "twin", n: 5, title: "3D twin", short: "3D", icon: "twin", desc: "Roof-off model on its street: walk in, and see the view from home at any hour.", tour: "The roof lifts off: every room on its real street. Hover a room, walk in, look out of a window or from the terrace, and play a day at home from sunrise to night." },
  { id: "rules", n: 6, title: "Rule check", short: "Rules", icon: "rules", desc: "What you can, cannot, and should do instead.", tour: "Every rule checked and pinned on the model: you can, you cannot, and do this instead, with one-click fixes." },
  { id: "submit", n: 7, title: "Submit for approval", short: "Approval", icon: "submit", desc: "The right office, its form, documents, fees and tracking.", tour: "Prach picks the right office and route, fills its form, lists documents and fees, and tracks the file while the officer reviews it on their desk." },
  // after the permit: a stage of its own, not part of getting the permit
  { id: "build", n: 8, title: "After the permit", short: "Build", icon: "asbuilt", desc: "While it's built and once it's done: five checks against this permit.", tour: "The permit isn't the end. The owner's stage photos, Sky watch, City eyes, the AR ghost scan and the utility gate keep checking the house against its permit. The officer only hears about drift." },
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
  layer: "photo" | "clay" | "heights" | "figure" | "real";
  /** Look of the street in the 3D step: the real street (traffic, shops, satellite ground) or a clean clay model. */
  look?: "real" | "clay";
  vastu?: boolean;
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
  const [view, setView] = useState<ViewState>({ focus: "all", labels: typeof window === "undefined" || window.innerWidth >= 640, hour: 15, progress: null, cutaway: 1, layer: "photo", existing: true });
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
    const alias: Record<string, StepId> = { "3d": "twin", approval: "submit", after: "build" };
    const want = q.get("step") ?? "frame";
    const stepId = (alias[want] ?? (STEPS.some((x) => x.id === want) ? want : "frame")) as StepId;
    // /project?step=3d (from the dashboard) opens the saved project at that step.
    if (!place) {
      if (state && q.get("step")) {
        const home = derive(state).plan.floors.find((f) => f.use === "home")?.level ?? 0;
        window.setTimeout(() => {
          setStep(stepId);
          if (stepId === "twin") setView((v) => ({ ...v, focus: home }));
        }, 0);
      }
      return;
    }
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
  const [built, setBuilt] = useState(false);
  const [method, setMethod] = useState<Method>("owner");
  const builtOk = useSeeItBuilt(state?.placeId ?? null);
  useEffect(() => {
    const on = () => setBuilt(true);
    window.addEventListener("prach-see-built", on);
    return () => window.removeEventListener("prach-see-built", on);
  }, []);

  const update = useCallback((fn: (s: ProjectState) => ProjectState) => setState((s) => (s ? fn(s) : s)), []);

  // The site overview circles the plot; leaving the step stops it (the 3D scene is shared across steps).
  useEffect(() => {
    if (step !== "site") twin.current?.spin360(null);
    else window.setTimeout(() => twin.current?.spin360("orbit", { loop: true, dur: 36 }), 700);
  }, [step]);

  const origin = useMemo(() => {
    if (!state || !d) return { u: 0, v: 0 };
    if (d.plan.source === "suggested") return { u: state.proposal.setbacks.side1, v: state.proposal.setbacks.front };
    return { u: state.placement.left, v: state.placement.front };
  }, [state, d]);

  const pins: Pin[] = useMemo(() => (state && d && (step === "rules" || step === "twin") ? rulePins(state, d) : []), [state, d, step]);

  const canvasKind = step === "pin" || step === "frame" ? "map" : step === "plan" ? "plan" : step === "submit" ? "approval" : step === "build" ? "after" : "twin";

  const go = (id: StepId) => {
    if (!state && id !== "pin") return;
    setStep(id);
    setBuilt(false);
    setHover(null);
    // The 3D scene stays alive between steps, so frame the camera for the step we arrive at.
    if (id !== step) window.setTimeout(() => (id === "twin" ? twin.current?.flyIn() : id === "rules" ? twin.current?.view("aerial") : id === "site" ? twin.current?.view("context") : null), 60);
    if (id === "twin" || id === "rules") {
      const homes = d?.plan.floors.filter((f) => f.use === "home") ?? [];
      setView((v) => ({ ...v, focus: id === "twin" ? (homes[0]?.level ?? 0) : "all", progress: null }));
    }
  };  // the approval tracker's "After the permit" row
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    const on = (e: Event) => goRef.current((e as CustomEvent).detail as StepId);
    window.addEventListener("prach-go", on);
    return () => window.removeEventListener("prach-go", on);
  }, []);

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
        if (a.type === "roomDone" && typeof a.level === "number" && a.floor) {
          const prevFloor = d?.plan.floors.find((f) => f.level === a.level);
          if (prevFloor) window.dispatchEvent(new CustomEvent("prach-plan-undo-point", { detail: prevFloor }));
          update((s) => editFloor(s, a.level as number, a.floor as Floor));
          if (canvasKind !== "plan" && canvasKind !== "twin") go("plan");
        }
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

  const setCorners = (raw: PlotFrame["corners"]) =>
    update((s) => {
      const c = keepOffRoad(raw, s.roadEdge);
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
      {/* top bar: a floating glass bar with a progress rail */}
      <header className="relative z-10 flex h-[68px] shrink-0 items-center gap-3 px-3 sm:px-5">
        <Link href="/" className="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight">
          <Logo size={34} />
          <span className="hidden leading-tight sm:block">
            Prach
            <span className="block max-w-[150px] truncate text-[10.5px] font-normal text-[var(--p-muted)]">{state ? PLACES.find((p) => p.id === state.placeId)?.area ?? "Your address" : "New project"}</span>
          </span>
        </Link>
        <nav data-coach="steps" aria-label="Steps" className="segnav no-scrollbar relative mx-auto flex min-w-0 flex-1 gap-1.5 overflow-x-auto rounded-[18px] px-2 py-1.5 lg:max-w-[980px]">
          {STEPS.map((s, i) => {
            const on = s.id === step;
            const done = i < idx;
            const off = !state && s.id !== "pin";
            const after = s.id === "build";
            return (
              <div key={s.id} className={`flex min-w-[44px] flex-1 items-stretch gap-1.5 ${after ? "flex-[1.1]" : ""}`}>
              {after && (
                <span className="flex shrink-0 flex-col items-center justify-center px-0.5" aria-hidden>
                  <span className="h-full w-px bg-[#d9c8b4]" />
                  <span className="my-0.5 whitespace-nowrap font-mono text-[8.5px] uppercase leading-none tracking-[0.12em] text-[#b0623b] [writing-mode:vertical-rl] rotate-180">After permit</span>
                  <span className="h-full w-px bg-[#d9c8b4]" />
                </span>
              )}
              <button
                onClick={() => go(s.id)}
                disabled={off}
                title={`${s.n} · ${s.title}`}
                aria-current={on ? "step" : undefined}
                className={`seg-step group relative flex min-w-0 flex-1 flex-col gap-1.5 rounded-[12px] px-1.5 pb-1 pt-1 text-left transition disabled:cursor-not-allowed ${on ? "seg-on" : after ? "bg-[#fbeee3] hover:bg-[#f6e2d2]" : "hover:bg-[#f3eadc]"}`}
              >
                <span className="flex items-center gap-1.5">
                  <span className="relative grid size-8 shrink-0 place-items-center">
                    <Icon3D name={s.icon} size={on ? 30 : 26} className={`transition ${done || on ? "" : "opacity-70"}`} />
                    {done && (
                      <span className="absolute -bottom-0.5 -right-0.5 grid size-[14px] place-items-center rounded-full bg-[#2fb36a] text-white shadow-[0_0_0_2px_#fbf6ee]">
                        <svg viewBox="0 0 16 16" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>
                      </span>
                    )}
                  </span>
                  <span className="hidden min-w-0 leading-none md:block">
                    <span className={`block font-mono text-[10px] tracking-[0.08em] ${on ? "text-[#e2582c]" : "text-[#9a8a7c]"}`}>{String(s.n).padStart(2, "0")}</span>
                    <span className={`mt-0.5 block truncate ${on ? "text-[14px] font-semibold text-[#2b211a]" : done ? "text-[13px] font-medium text-[#3d3128]" : "text-[13px] font-medium text-[#6f6052]"}`}>{s.short}</span>
                  </span>
                </span>
                <span className="seg-bar relative block h-[6px] overflow-hidden rounded-full">
                  <motion.span className="seg-fill absolute inset-y-0 left-0 rounded-full" initial={false} animate={{ width: done ? "100%" : on ? "55%" : "0%" }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
                  {on && <span className="seg-shine absolute inset-0" />}
                </span>
              </button>
              </div>
            );
          })}
        </nav>
        <div className="hidden items-center gap-1.5 lg:flex">
          {state && (
            <button onClick={() => window.dispatchEvent(new Event("prach-ask"))} className="group relative flex h-10 items-center gap-2 rounded-full bg-[linear-gradient(135deg,#e8743b,#c4512a)] py-1 pl-1 pr-4 text-[12.5px] font-medium text-white shadow-[0_8px_22px_-8px_rgba(232,116,59,.8)]" title="Ask Prach: talk or type, in English, Hindi or Tamil">
              <span className="relative grid size-8 place-items-center rounded-full bg-white/20">
                <span className="absolute inset-0 animate-ping rounded-full bg-white/25 [animation-duration:2.4s]" />
                <Icon3D name="ask" size={22} className="relative" />
              </span>
              <span className="hidden xl:inline">Ask Prach</span>
            </button>
          )}
          <div className="ml-1 flex items-center rounded-full border border-white/60 bg-white/55 p-1 backdrop-blur-xl">
            <button onClick={startTour} className="grid size-8 place-items-center rounded-full hover:bg-white" title="Guide: a short tour of this step">
              <Icon3D name="tour" size={22} />
            </button>
            <Link href="/projects" className="grid size-8 place-items-center rounded-full hover:bg-white" title="My projects">
              <Icon3D name="plan" size={22} />
            </Link>
            <Link href="/studio" className="grid size-8 place-items-center rounded-full hover:bg-white" title="City 3D">
              <Icon3D name="city" size={22} />
            </Link>
            {state && (
              <button
                onClick={() => {
                  localStorage.removeItem(projectKey());
                  setState(null);
                  setOsm(null);
                  setStep("pin");
                }}
                className="grid size-8 place-items-center rounded-full hover:bg-white"
                title="Start a new project"
              >
                <Icon3D name="new" size={22} />
              </button>
            )}
          </div>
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
                layer={step === "site" ? (view.layer !== "real" ? view.layer : "clay") : (step === "twin" || step === "rules") && (view.look ?? "real") === "real" ? "photo" : "clay"}
                initialView={step === "site" ? "orbit" : step === "twin" ? "fly" : "aerial"}
                onHover={setHover}
                onPick={(h) => {
                  setPicked(h);
                }}
                onProgressText={setProgressText}
              />
            </div>
          )}
          {canvasKind === "twin" && state && d && step === "twin" && builtOk && (
            <>
              {!built && (
                <button data-coach="see-built-btn" onClick={() => setBuilt(true)} className="absolute bottom-4 right-4 z-20 flex h-11 items-center gap-2 rounded-full bg-[linear-gradient(135deg,#2a1d15,#120c09)] pl-2 pr-4 text-[13px] font-semibold text-white shadow-[0_12px_30px_-10px_rgba(0,0,0,.6)] ring-1 ring-white/10">
                  <span className="grid size-8 place-items-center rounded-full bg-[linear-gradient(135deg,#ffb36b,#ff6a3d)]">✦</span> See it built
                </button>
              )}
              <AnimatePresence>
                {built && state.placeId && (
                  <SeeItBuilt
                    twin={twin}
                    placeId={state.placeId}
                    area={PLACES.find((p) => p.id === state.placeId)?.area ?? "Your plot"}
                    coords={`${state.pin.lat.toFixed(4)} N, ${state.pin.lng.toFixed(4)} E`}
                    onClose={() => setBuilt(false)}
                  />
                )}
              </AnimatePresence>
            </>
          )}
          {canvasKind === "twin" && state && d && !(step === "site" && view.layer === "real") && (
            <>
              <AnimatePresence>
                {(step === "twin" || step === "site" || step === "plan") && view.vastu && (
                  <div className="absolute right-3 top-14 z-20">
                    <VastuCard plan={d.plan} bearing={d.measure.bearing} onClose={() => setView((v) => ({ ...v, vastu: false }))} onFix={() => window.dispatchEvent(new CustomEvent("prach-ask-text", { detail: "Make the plan Vastu friendly" }))} />
                  </div>
                )}
              </AnimatePresence>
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
          {canvasKind === "after" && <AfterBoard method={method} />}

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
              {step === "build" ? "After the permit" : `Step ${STEPS[idx].n} of 7`}{state ? ` · ${PLACES.find((p) => p.id === state.placeId)?.area ?? "Your address"}` : ""}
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
            {step === "build" && state && d && <AfterPanel state={state} d={d} method={method} setMethod={setMethod} />}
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
