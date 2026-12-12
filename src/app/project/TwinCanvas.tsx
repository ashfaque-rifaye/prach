"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Feasibility, Proposal } from "@/lib/site/feasibility";
import type { LatLng } from "@/lib/site/geo";
import type { OsmData } from "@/lib/site/osm";
import type { FrameMeasure } from "@/lib/project/frame";
import type { Floor, Plan, Room } from "@/lib/project/plan";
import { TwinScene, type HoverInfo, type Pin, type ViewName } from "./twin";

export interface TwinHandle {
  view: (v: ViewName) => void;
  flyIn: () => void;
  dive: (level: number, roomId: string) => void;
  outlook: (name: "front" | "rear" | "terrace" | null) => void;
  spin360: (mode: "orbit" | "look" | null, opts?: { dur?: number; loop?: boolean }) => void;
  snapshot: () => string | null;
  stills: (names: ViewName[], width?: number, opts?: { depth?: boolean }) => Record<string, string>;
  totalMonths: () => number;
  exportGLB: (withContext: boolean) => Promise<Blob | null>;
}

export interface TwinProps {
  measure: FrameMeasure;
  osm: OsmData | null;
  proposal: Proposal;
  pin: LatLng;
  plan: Plan | null;
  origin: { u: number; v: number };
  focus: number | "all";
  labels: boolean;
  envelope: Feasibility["envelope"] | null;
  setbacks: Feasibility["envelope"] | null;
  existing: boolean;
  pins: Pin[];
  hour: number;
  progress: number | null;
  cutaway?: number;
  /** Draw the Vastu compass (eight zones, turned to true north) on the ground. */
  vastu?: boolean;
  layer?: "clay" | "heights" | "figure" | "photo";
  /** "orbit": settle on the house, then circle it slowly and keep circling (dashboard, site overview). */
  initialView?: ViewName | "fly" | "orbit";
  /** How to draw the street around the plot (see Place.street). */
  street?: "osm" | "pattern";
  /** false: camera is driven by the page (no orbit, wheel or touch capture). */
  interactive?: boolean;
  /** Shift the picture right by this fraction of the width (0 = centred). */
  shift?: number;
  /** false: hidden behind another step. The scene stays built but stops drawing and ignores prop changes. */
  active?: boolean;
  onHover?: (h: HoverInfo | null) => void;
  onPick?: (h: { room: Room; floor: Floor } | null) => void;
  onProgressText?: (s: string) => void;
}

export const TwinCanvas = forwardRef<TwinHandle, TwinProps>(function TwinCanvas(live, ref) {
  const active = live.active !== false;
  // While hidden, keep the last props so edits on other steps do not rebuild the 3D in the background.
  const frozen = useRef(live);
  if (active) frozen.current = live;
  const props = frozen.current;
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const scene = useRef<TwinScene | null>(null);
  const cbs = useRef(props);
  useEffect(() => {
    cbs.current = props;
  });

  useImperativeHandle(ref, () => ({
    view: (v) => scene.current?.view(v),
    flyIn: () => scene.current?.flyIn(),
    dive: (l, r) => scene.current?.dive(l, r),
    outlook: (n) => scene.current?.outlook(n),
    spin360: (m, o) => scene.current?.spin360(m, o),
    snapshot: () => scene.current?.snapshot() ?? null,
    stills: (n, w, o) => scene.current?.stills(n, w, o) ?? {},
    totalMonths: () => scene.current?.totalMonths() ?? 8,
    exportGLB: async (c) => (scene.current ? scene.current.exportGLB(c) : null),
  }));

  useEffect(() => {
    if (!canvas.current || !layer.current) return;
    const s = new TwinScene(canvas.current, layer.current);
    s.onHover = (h) => cbs.current.onHover?.(h);
    s.onPick = (h) => cbs.current.onPick?.(h);
    scene.current = s;
    s.controls.enabled = cbs.current.interactive !== false;
    // Dev only: lets tooling export plates for image models.
    if (process.env.NODE_ENV !== "production") (window as unknown as { __prachTwin?: TwinScene }).__prachTwin = s;
    return () => {
      s.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    scene.current?.setPaused(!active);
  }, [active]);

  const { measure, osm, proposal, pin, plan, origin, focus, labels, envelope, setbacks, existing, pins, hour, progress, initialView, street } = props;

  // context (street, neighbours, plot)
  const ctxKey = osm ? `${osm.buildings.length}-${measure.centre.lat.toFixed(6)}-${measure.centre.lng.toFixed(6)}-${measure.bearing.toFixed(2)}-${proposal.plotWidthM}-${proposal.plotDepthM}-${street ?? "osm"}-${proposal.roadWidthM}` : "none";
  useEffect(() => {
    const s = scene.current;
    if (!s || !osm) return;
    s.setContext(measure, osm, proposal, pin, { street, roadW: proposal.roadWidthM });
    if (initialView === "fly") s.flyIn();
    else if (initialView === "orbit") {
      s.view("hero", 0.01);
      window.setTimeout(() => scene.current?.spin360("orbit", { loop: true, dur: 36 }), 400);
    } else s.view(initialView ?? "aerial", 2.2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxKey]);

  const planKey = plan ? JSON.stringify([plan.id, plan.w, plan.d, plan.floors.map((f) => f.rooms.map((r) => [r.x, r.y, r.w, r.d, r.kind]))]) : "none";
  const propKey = `${proposal.floorHeightM}-${proposal.stilt}-${origin.u}-${origin.v}`;
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.setBuilding(plan, proposal, origin);
    s.setFocus(focus, labels);
    s.setIssues(pins);
    s.setPinsFloor(focus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey, propKey, ctxKey]);

  useEffect(() => {
    scene.current?.setFocus(focus, labels);
    scene.current?.setPinsFloor(focus);
  }, [focus, labels]);

  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.clearOverlay();
    if (envelope) s.showEnvelope(envelope, proposal);
    if (setbacks) s.showSetbacks(proposal, setbacks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(envelope), JSON.stringify(setbacks), JSON.stringify(proposal.setbacks), proposal.plotWidthM, proposal.plotDepthM, ctxKey]);

  useEffect(() => {
    scene.current?.setVastu(!!props.vastu);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.vastu, ctxKey]);

  useEffect(() => {
    scene.current?.setExistingVisible(existing);
  }, [existing, ctxKey]);

  const pinKey = JSON.stringify(pins.map((p) => [p.id, p.x, p.y, p.floor, p.status]));
  useEffect(() => {
    scene.current?.setIssues(pins);
    scene.current?.setPinsFloor(focus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey]);

  useEffect(() => {
    scene.current?.setCutaway(props.cutaway ?? 1);
  }, [props.cutaway, planKey, focus]);

  useEffect(() => {
    scene.current?.setLayer(props.layer ?? "clay");
  }, [props.layer, ctxKey]);

  useEffect(() => {
    scene.current?.setShift(props.shift ?? 0);
  }, [props.shift]);

  useEffect(() => {
    scene.current?.setSun(hour);
  }, [hour, ctxKey]);

  useEffect(() => {
    const t = scene.current?.setProgress(progress);
    if (t) cbs.current.onProgressText?.(t);
  }, [progress, planKey]);

  return (
    <div className="absolute inset-0">
      <canvas ref={canvas} className={`absolute inset-0 h-full w-full ${props.interactive === false ? "pointer-events-none" : "touch-none"}`} />
      <div ref={layer} className="pointer-events-none absolute inset-0 [&_.twin-pin]:pointer-events-auto" />
    </div>
  );
});
