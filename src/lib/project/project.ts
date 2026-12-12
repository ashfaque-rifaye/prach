import { FLOOR_HEIGHT_M } from "../rules/engine";
import { type Feasibility, type Proposal } from "../site/feasibility";
import { local, type LatLng } from "../site/geo";
import type { SiteRead } from "../site/osm";
import { pickRoute, type Application, type RouteInfo } from "./approval";
import { frameFromRect, measureFrame, type FrameMeasure, type PlotFrame } from "./frame";
import type { Place } from "./places";
import { growRoom, idealDepth, suggestPlans, type Floor, type Plan, type Program } from "./plan";
import { checkRooms, evaluateSite, regionOf, type BuildingForm, type Region, type RoomIssue } from "./rules";

export interface ProjectState {
  v: 2;
  placeId: string | null;
  address: string;
  pin: LatLng;
  region: Region;
  corners: PlotFrame["corners"];
  surveyNo: string;
  pattaNo: string;
  owner: string;
  confirmed: boolean;
  road: { widthM: number; name?: string; kind: string; source: string } | null;
  /** A point on the near edge of the road, and the direction pointing into the road: the frame never crosses it. */
  roadEdge?: { at: LatLng; bearing: number } | null;
  proposal: Proposal;
  form: BuildingForm;
  program: Program;
  plans: Plan[];
  planId: string;
  /** Where a traced / CAD plan sits on the plot. */
  placement: { front: number; left: number };
  application: Application | null;
  /** Documents attached before filing (file names only). */
  docs?: Record<string, string>;
}

const SETBACKS: Record<string, Proposal["setbacks"]> = {
  velachery: { front: 2.0, rear: 1.5, side1: 1.5, side2: 0 },
  annanagar: { front: 3.0, rear: 1.5, side1: 1.5, side2: 1.5 },
  indore: { front: 3.0, rear: 1.5, side1: 0, side2: 0 },
};

export function footprintOf(p: Proposal) {
  return { w: +Math.max(3, p.plotWidthM - p.setbacks.side1 - p.setbacks.side2).toFixed(2), d: +Math.max(4, p.plotDepthM - p.setbacks.front - p.setbacks.rear).toFixed(2) };
}

export function programToProposal(base: Proposal, prog: Program, units: number): Proposal {
  return { ...base, storeys: prog.storeys, stilt: prog.stilt, units, rooftop: prog.stairHead ? "stair_head" : "none" };
}

/** Recentre a footprint-derived plot so its road edge stays put while its size changes. */
export function plotCorners(site: SiteRead, widthM: number, depthM: number): PlotFrame["corners"] {
  const c = local(site.plot.at, site.plot.bearing, 0, site.plot.depthM / 2 - depthM / 2);
  return frameFromRect(c, site.plot.bearing, widthM, depthM);
}

/** Slide a frame straight back from the road until no corner is past the road's near edge. */
export function keepOffRoad(c: PlotFrame["corners"], edge: ProjectState["roadEdge"]): PlotFrame["corners"] {
  if (!edge) return c;
  const r = (edge.bearing * Math.PI) / 180;
  const M = 111_320,
    k = Math.cos((edge.at.lat * Math.PI) / 180);
  // how far each corner is past the edge, measured towards the road
  const past = Math.max(...c.map((p) => ((p.lng - edge.at.lng) * M * k) * Math.sin(r) + (p.lat - edge.at.lat) * M * Math.cos(r)));
  if (past <= 0.05) return c;
  return c.map((p) => local(p, edge.bearing, 0, -past)) as PlotFrame["corners"];
}

export function initialProject(opts: {
  place?: Place;
  address: string;
  pin: LatLng;
  site: SiteRead;
}): ProjectState {
  const { place, site } = opts;
  const region = place?.region ?? regionOf(opts.pin);
  const widthM = place?.plot.widthM ?? site.plot.widthM;
  const depthM = place?.plot.depthM ?? site.plot.depthM;
  // Centre the frame on the pin (what the user saw on the photo), aligned to the road;
  // OSM footprints in Indian cities are often a few metres off the imagery.
  // Samples carry the bearing traced from the photo, so the frame lands on the plot.
  const bearing = place?.bearing ?? site.plot.bearing;
  // The road's near edge, read from the map. Samples were traced on the photo, so they keep their frame;
  // a freshly pinned plot is pushed back off the road if the pin sat too close to it.
  const roadEdge = !place && site.road ? { at: local(opts.pin, site.road.bearing, 0, Math.max(0, site.road.distM - site.road.widthM / 2)), bearing: site.road.bearing } : null;
  const corners = keepOffRoad(frameFromRect(opts.pin, bearing, widthM, depthM), roadEdge);
  const program: Program = place?.program ?? { bhk: 2, storeys: 2, stilt: false, unitsPerFloor: 1, stairHead: true };
  const roadW = site.road?.widthM ?? 7.2;
  const base: Proposal = {
    areaClass: "other",
    use: "residential",
    plotWidthM: +widthM.toFixed(2),
    plotDepthM: +depthM.toFixed(2),
    roadWidthM: roadW,
    storeys: program.storeys,
    stilt: program.stilt,
    units: place?.units ?? program.storeys,
    rooftop: program.stairHead ? "stair_head" : "none",
    setbacks: (place && SETBACKS[place.id]) || { front: roadW <= 9 ? (region === "indore" ? 3 : 1.5) : 3, rear: 1.5, side1: 1.5, side2: 0 },
    floorHeightM: FLOOR_HEIGHT_M,
  };
  const capped = capDepth(base, program);
  const fp = footprintOf(capped);
  const plans = suggestPlans(fp.w, fp.d, program);
  return {
    v: 2,
    placeId: place?.id ?? null,
    address: opts.address,
    pin: opts.pin,
    region,
    corners,
    surveyNo: place?.surveyNo ?? "",
    pattaNo: place?.pattaNo ?? "",
    owner: place?.owner ?? "",
    confirmed: false,
    road: site.road ? { widthM: site.road.widthM, name: site.road.name, kind: site.road.kind, source: site.road.widthSource } : null,
    roadEdge,
    proposal: capped,
    form: place?.form ?? "detached",
    program,
    plans,
    planId: plans[0].id,
    placement: { front: capped.setbacks.front, left: capped.setbacks.side1 },
    application: null,
  };
}

export interface Derived {
  measure: FrameMeasure;
  feas: Feasibility;
  plan: Plan;
  rooms: RoomIssue[];
  route: RouteInfo;
}

export function derive(s: ProjectState): Derived {
  const measure = measureFrame(s.corners);
  const feas = evaluateSite(s.region, s.proposal, s.form, s.pin);
  const plan = s.plans.find((p) => p.id === s.planId) ?? s.plans[0];
  const o = plan.source === "suggested" ? { u: s.proposal.setbacks.side1, v: s.proposal.setbacks.front } : { u: s.placement.left, v: s.placement.front };
  const gap = 0.9; // narrowest open space that still lights a window
  const open = { front: o.v >= gap, left: o.u >= gap, right: s.proposal.plotWidthM - o.u - plan.w >= gap, rear: s.proposal.plotDepthM - o.v - plan.d >= gap };
  const rooms = checkRooms(plan, s.region, s.proposal.floorHeightM, open);
  const route = pickRoute(s.region, feas, s.proposal);
  return { measure, feas, plan, rooms, route };
}

/** After the proposal or programme changes, keep plans in step with the footprint. */
/** Deep footprints: keep the house at a sensible depth and give the rest to a rear garden. */
export function capDepth(p: Proposal, prog: Program): Proposal {
  const fp = footprintOf(p);
  const ideal = idealDepth(prog);
  if (fp.d <= ideal + 1.5) return p;
  return { ...p, setbacks: { ...p.setbacks, rear: +(p.plotDepthM - p.setbacks.front - ideal).toFixed(2) } };
}

export function refreshPlans(s0: ProjectState): ProjectState {
  const custom0 = s0.plans.find((p) => p.id === s0.planId && p.source !== "suggested");
  const s = custom0 ? s0 : { ...s0, proposal: capDepth(s0.proposal, s0.program) };
  const fp = footprintOf(s.proposal);
  const custom = s.plans.filter((p) => p.source !== "suggested");
  const plans = [...suggestPlans(fp.w, fp.d, s.program), ...custom];
  const keep = plans.find((p) => p.id === s.planId) ? s.planId : plans[0].id;
  return { ...s, plans, planId: keep };
}

/** Grow one room to meet its size rule; the result is kept as an adjusted plan. */
export function fixRoom(s: ProjectState, level: number, roomId: string, grow: { needW: number; needArea: number }): ProjectState | null {
  const plan = s.plans.find((p) => p.id === s.planId);
  if (!plan) return null;
  const q = growRoom(plan, level, roomId, grow.needW, grow.needArea);
  if (!q) return null;
  const nid = `${plan.id.replace(/-fix\d+$/, "")}-fix${Date.now() % 100000}`;
  const adjusted: Plan = { ...q, id: nid, source: plan.source === "suggested" ? "traced" : plan.source, name: plan.name.endsWith("(adjusted)") ? plan.name : `${plan.name} (adjusted)` };
  return { ...s, plans: [...s.plans.filter((p) => p.id !== plan.id || p.source === "suggested"), adjusted], planId: nid, placement: plan.source === "suggested" ? { front: s.proposal.setbacks.front, left: s.proposal.setbacks.side1 } : s.placement };
}

/** Replace one floor of the current plan; a suggested plan becomes "Your plan (edited)". */
export function editFloor(s: ProjectState, level: number, floor: Floor, rename?: string): ProjectState {
  const plan = s.plans.find((p) => p.id === s.planId);
  if (!plan) return s;
  const fromSuggested = plan.source === "suggested";
  const id = fromSuggested ? `edited-${Date.now().toString(36)}` : plan.id;
  const next: Plan = { ...plan, id, source: fromSuggested ? "edited" : plan.source, name: fromSuggested ? `${rename ?? plan.name.replace(/^Option [A-C] · /, "")} (your edit)` : plan.name, floors: plan.floors.map((f) => (f.level === level ? floor : f)) };
  const plans = fromSuggested ? [...s.plans, next] : s.plans.map((p) => (p.id === plan.id ? next : p));
  return { ...s, plans, planId: id, placement: fromSuggested ? { front: s.proposal.setbacks.front, left: s.proposal.setbacks.side1 } : s.placement };
}
