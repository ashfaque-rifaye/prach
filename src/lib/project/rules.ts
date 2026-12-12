import { RULES } from "../rules/packs";
import { PLINTH_M, STILT_HEIGHT_M } from "../rules/engine";
import { evaluateProposal, proposalHeight, type FeasCheck, type Feasibility, type Proposal } from "../site/feasibility";
import { AERODROMES, nearestAerodrome, SQFT_PER_M2, type LatLng } from "../site/geo";
import { HABITABLE, roomArea, type Floor, type Plan, type Room, type Seg } from "./plan";

/**
 * Which rulebook applies where. Prach knows two: Tamil Nadu (TN CDBR 2019)
 * and Madhya Pradesh (MP Bhumi Vikas Rules 2012, as applied in Indore).
 */
export type Region = "chennai" | "tn" | "indore" | "other";

export function regionOf(at: LatLng): Region {
  if (at.lat > 12.75 && at.lat < 13.35 && at.lng > 79.95 && at.lng < 80.4) return "chennai";
  if (at.lat > 8 && at.lat < 13.6 && at.lng > 76.2 && at.lng < 80.4) return "tn";
  if (at.lat > 22.6 && at.lat < 22.9 && at.lng > 75.7 && at.lng < 76.05) return "indore";
  return "other";
}

export type BuildingForm = "row" | "semi" | "detached";

export interface SiteRules {
  region: Region;
  code: string;
  feas: Feasibility;
}

// ── Indore: MP Bhumi Vikas Rules 2012 + Indore Development Plan 2021 ──
const IDP: [number, number, number, number][] = [
  // max plot sq m, FAR, coverage, height
  [75, 1.15, 0.6, 9],
  [135, 1.2, 0.5, 9],
  [200, 1.25, 0.5, 9],
  [216, 1.25, 0.42, 9],
  [288, 1.3, 0.4, 9],
  [360, 1.3, 0.35, 9],
  [600, 1.3, 0.33, 12],
  [999, 1.3, 0.3, 12],
];

export function indoreLimits(plotM2: number) {
  const row = IDP.find((r) => plotM2 <= r[0]) ?? IDP[IDP.length - 1];
  return { far: row[1], coverage: row[2], idpHeightM: row[3] };
}

export const mpFront = (road: number) => (road <= 9 ? 3 : road <= 12 ? 3.6 : road <= 18 ? 4.5 : 6);
export const mpRear = (plotM2: number) => (plotM2 <= 40 ? 0 : plotM2 <= 150 ? 1.5 : plotM2 <= 225 ? 2.5 : 3);
export function mpSides(form: BuildingForm, h: number, frontage: number): [number, number] {
  if (form === "row") return [0, 0];
  if (form === "semi") return [h <= 10 && frontage <= 10 ? 2.5 : 3, 0];
  return h <= 7 && frontage < 12 ? [1.5, 3] : [3, 3];
}

export function evaluateIndore(p: Proposal, form: BuildingForm, at?: LatLng): Feasibility {
  const h = proposalHeight(p);
  const plotM2 = p.plotWidthM * p.plotDepthM;
  const fw = Math.max(0, p.plotWidthM - p.setbacks.side1 - p.setbacks.side2);
  const fd = Math.max(0, p.plotDepthM - p.setbacks.front - p.setbacks.rear);
  const fp = fw * fd;
  const roomFloor = p.rooftop === "room" ? 1 : 0;
  const builtUpM2 = fp * p.storeys + (roomFloor ? fp * 0.35 : 0);
  const fsi = plotM2 ? builtUpM2 / plotM2 : 0;
  const coverage = plotM2 ? fp / plotM2 : 0;
  const lim = indoreLimits(plotM2);
  const maxH = p.roadWidthM < 12 ? 12.5 : 18;
  const sides = mpSides(form, h, p.plotWidthM);
  const env = { front: mpFront(p.roadWidthM), rear: mpRear(plotM2), side1: sides[0], side2: sides[1], maxHeightM: maxH, maxFloors: p.stilt ? 4 : 3 };
  const m = (n: number) => `${+n.toFixed(2)} m`;
  const checks: FeasCheck[] = [];
  checks.push({
    id: "height",
    title: "Building height",
    status: h <= maxH + 1e-6 ? (h > lim.idpHeightM ? "review" : "pass") : "fail",
    proposed: `${m(h)} (plinth ${PLINTH_M} m${p.stilt ? ` + stilt ${STILT_HEIGHT_M} m` : ""} + ${p.storeys} × ${p.floorHeightM} m)`,
    required: `≤ ${m(maxH)} (Rule 42); the development plan table says ≤ ${lim.idpHeightM} m for this plot size`,
    note: h > lim.idpHeightM && h <= maxH ? "Within Rule 42 but above the development-plan figure for this plot size. The two sources disagree, so IMC must confirm." : "Height counts from ground level to the top of the last roof slab.",
    rule: RULES.mp_height,
    target: "height",
    weight: 3,
  });
  const sb = (id: "front" | "rear" | "side1" | "side2", title: string, note: string, rule = RULES.mp_front, weight = 1.5) =>
    checks.push({ id, title, status: p.setbacks[id] + 1e-6 >= env[id] ? "pass" : "fail", proposed: m(p.setbacks[id]), required: env[id] === 0 ? "Nil" : `≥ ${m(env[id])}`, note, rule, target: id, weight });
  sb("front", "Front open space", `Set by the ${m(p.roadWidthM)} road in front.`, RULES.mp_front, 2);
  sb("rear", "Rear open space", `Set by the plot area (${Math.round(plotM2)} sq m).`, RULES.mp_rear, 1.5);
  sb("side1", "Side open space (left)", `${form === "row" ? "Row house: no side margins." : form === "semi" ? "Semi-detached: one side open." : "Detached: both sides open."}`, RULES.mp_side, 1);
  sb("side2", "Side open space (right)", `${form === "row" ? "Row house: no side margins." : form === "semi" ? "Semi-detached: the other side may be shared." : "Detached: both sides open."}`, RULES.mp_side, 1);
  checks.push({
    id: "fsi",
    title: "Floor area ratio (FAR)",
    status: fsi <= lim.far + 1e-6 ? "pass" : fsi <= lim.far * 1.25 + 1e-6 ? "review" : "fail",
    proposed: `${fsi.toFixed(2)} (${Math.round(builtUpM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft on ${Math.round(plotM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft)`,
    required: `≤ ${lim.far.toFixed(2)} base (premium FAR up to +25% can be bought)`,
    note: fsi > lim.far ? "Above the base FAR. Up to 25% more can be bought as premium FAR under the 2025 amendment, at a charge." : "Within the base FAR for this plot size.",
    rule: RULES.mp_far,
    target: "fsi",
    weight: 2,
  });
  checks.push({
    id: "coverage",
    title: "Ground coverage",
    status: coverage <= lim.coverage + 1e-6 ? "pass" : "fail",
    proposed: `${Math.round(coverage * 100)}% (${Math.round(fp)} sq m footprint)`,
    required: `≤ ${Math.round(lim.coverage * 100)}%`,
    note: "Coverage is the ground-floor footprint as a share of the plot.",
    rule: RULES.mp_far,
    target: "site",
    weight: 2,
  });
  if (at) {
    const ad = nearestAerodrome(at);
    checks.push({
      id: "aai",
      title: "Airport height clearance",
      status: ad.km <= 20 ? "review" : "pass",
      proposed: `${ad.km.toFixed(1)} km from ${ad.code}`,
      required: ad.km <= 20 ? "Top elevation within AAI's zoning map" : "Outside 20 km",
      note: ad.km <= 20 ? "Inside 20 km of the airport: check the permissible top elevation on NOCAS." : "No height NOC expected.",
      rule: RULES.aai_height,
      target: "site",
      weight: 1,
    });
  }
  const anyFail = checks.some((c) => c.status === "fail");
  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.reduce((s, c) => s + c.weight * (c.status === "pass" ? 1 : c.status === "review" ? 0.6 : 0), 0);
  const plotSqft = plotM2 * SQFT_PER_M2;
  return {
    band: "35(1)(a)",
    heightM: h,
    floorsCounted: p.storeys + roomFloor,
    footprintM2: fp,
    builtUpM2,
    plotM2,
    fsi,
    coverage,
    route: anyFail ? "not-permissible" : plotSqft <= 3000 && p.use === "residential" ? "self-certified" : "regular",
    score: Math.round((got / (total || 1)) * 100),
    verdict: anyFail ? "not-approvable" : checks.some((c) => c.status === "review") ? "conditional" : "approvable",
    checks,
    envelope: env,
  };
}

/** Add nearby airports for Indore to the shared list. */
const IDR = { code: "IDR", name: "Indore (Devi Ahilyabai Holkar)", at: { lat: 22.7218, lng: 75.8011 } };
if (!AERODROMES.some((a) => a.code === "IDR")) AERODROMES.push(IDR);

export function evaluateSite(region: Region, p: Proposal, form: BuildingForm, at?: LatLng): Feasibility {
  return region === "indore" ? evaluateIndore(p, form, at) : evaluateProposal(p, at);
}

export function fixSite(region: Region, p: Proposal, form: BuildingForm, at?: LatLng): { proposal: Proposal; changes: string[] } {
  let q: Proposal = structuredClone(p);
  const changes: string[] = [];
  for (let i = 0; i < 14; i++) {
    const f = evaluateSite(region, q, form, at);
    const fails = f.checks.filter((c) => c.status === "fail");
    if (!fails.length) break;
    const ids = new Set(fails.map((c) => c.id));
    if (ids.has("floors") && q.rooftop === "room") {
      q = { ...q, rooftop: "stair_head" };
      changes.push("Terrace room → stair-head room");
      continue;
    }
    let moved = false;
    for (const k of ["front", "rear", "side1", "side2"] as const) {
      if (ids.has(k) && q.setbacks[k] < f.envelope[k]) {
        q = { ...q, setbacks: { ...q.setbacks, [k]: f.envelope[k] } };
        changes.push(`${k === "side1" ? "Left" : k === "side2" ? "Right" : k[0].toUpperCase() + k.slice(1)} setback → ${f.envelope[k]} m`);
        moved = true;
      }
    }
    if (moved) continue;
    if ((ids.has("fsi") || ids.has("coverage")) && !ids.has("height") && !ids.has("floors")) {
      // Shrink the footprint from the rear before giving up a floor.
      const fw = Math.max(0.1, q.plotWidthM - q.setbacks.side1 - q.setbacks.side2);
      const fd = q.plotDepthM - q.setbacks.front - q.setbacks.rear;
      const plot = q.plotWidthM * q.plotDepthM;
      const lim = region === "indore" ? indoreLimits(plot) : { far: 2.0, coverage: 1 };
      const byFsi = (lim.far * plot) / Math.max(1, q.storeys) / fw;
      const byCov = (lim.coverage * plot) / fw;
      const target = Math.floor(Math.min(fd, byFsi, byCov) * 10) / 10;
      if (target >= 6 && target < fd) {
        const rear = +(q.plotDepthM - q.setbacks.front - target).toFixed(2);
        q = { ...q, setbacks: { ...q.setbacks, rear } };
        changes.push(`Rear open space → ${rear} m (footprint ${target} m deep)`);
        continue;
      }
    }
    if ((ids.has("height") || ids.has("floors") || ids.has("band") || ids.has("fsi") || ids.has("road") || ids.has("coverage")) && q.storeys > 1) {
      q = { ...q, storeys: q.storeys - 1 };
      changes.push(`Floors → ${q.storeys}`);
      continue;
    }
    if (ids.has("coverage")) {
      q = { ...q, setbacks: { ...q.setbacks, rear: +(q.setbacks.rear + 0.5).toFixed(2) } };
      changes.push(`Rear setback → ${q.setbacks.rear} m (to cut coverage)`);
      continue;
    }
    break;
  }
  return { proposal: q, changes };
}

// ── Room-level checks ──
export interface RoomIssue {
  id: string;
  floor: number;
  roomId?: string;
  title: string;
  status: "fail" | "review" | "pass";
  proposed: string;
  required: string;
  fix?: string;
  rule: typeof RULES.tn_rooms;
  /** Where to pin it, in building metres. */
  at: { x: number; y: number };
  grow?: { needW: number; needArea: number };
}

export interface OpenSides {
  front: boolean;
  rear: boolean;
  left: boolean;
  right: boolean;
}
let OPEN: OpenSides = { front: true, rear: true, left: true, right: true };

/** A window counts only on a side with open space in front of it (not a party wall). */
function touchesOpenAir(r: Room, f: Floor, W: number, D: number) {
  const e = 0.03;
  if ((r.x < e && OPEN.left) || (r.y < e && OPEN.front) || (Math.abs(r.x + r.w - W) < e && OPEN.right) || (Math.abs(r.y + r.d - D) < e && OPEN.rear)) return true;
  return f.rooms.some((c) => c.kind === "courtyard" && (Math.abs(c.x - (r.x + r.w)) < e || Math.abs(c.x + c.w - r.x) < e || Math.abs(c.y - (r.y + r.d)) < e || Math.abs(c.y + c.d - r.y) < e));
}

function sharesWall(a: Room, b: Room) {
  const e = 0.03;
  const ov = (a1: number, a2: number, b1: number, b2: number) => Math.min(a2, b2) - Math.max(a1, b1) > 0.9;
  return ((Math.abs(a.x + a.w - b.x) < e || Math.abs(b.x + b.w - a.x) < e) && ov(a.y, a.y + a.d, b.y, b.y + b.d)) || ((Math.abs(a.y + a.d - b.y) < e || Math.abs(b.y + b.d - a.y) < e) && ov(a.x, a.x + a.w, b.x, b.x + b.w));
}

const segTouches = (s: Seg, r: Room) => {
  const e = 0.03;
  const mx = (s.x1 + s.x2) / 2,
    my = (s.y1 + s.y2) / 2;
  return mx >= r.x - e && mx <= r.x + r.w + e && my >= r.y - e && my <= r.y + r.d + e;
};

export function checkRooms(plan: Plan, region: Region, floorHeightM: number, open: OpenSides = { front: true, rear: true, left: true, right: true }): RoomIssue[] {
  OPEN = open;
  const tn = region !== "indore";
  const rule = tn ? RULES.tn_rooms : RULES.nbc_rooms;
  const habMin = tn ? 7.5 : 7.5;
  const habW = 2.4;
  const kitMin = 5.0;
  const kitW = 1.8;
  const wcMin = tn ? 2.4 : 2.8;
  const wcW = 1.2;
  const out: RoomIssue[] = [];
  const m2 = (n: number) => `${n.toFixed(1)} sq m (${Math.round(n * SQFT_PER_M2)} sq ft)`;
  for (const f of plan.floors) {
    if (f.use === "terrace") continue;
    let bigOne = false;
    for (const r of f.rooms) {
      const a = roomArea(r);
      const short = Math.min(r.w, r.d);
      const c = { x: r.x + r.w / 2, y: r.y + r.d / 2 };
      const push = (title: string, ok: boolean, proposed: string, required: string, fix: string, grow?: RoomIssue["grow"], review = false, rr = rule) =>
        out.push({ id: `${f.level}-${r.id}-${title}`, floor: f.level, roomId: r.id, title, status: ok ? "pass" : review ? "review" : "fail", proposed, required, fix: ok ? undefined : fix, rule: rr, at: c, grow: ok ? undefined : grow });
      if (HABITABLE.includes(r.kind)) {
        if (a >= 9.5) bigOne = true;
        push(`${r.name}: size`, a >= habMin - 1e-6 && short >= habW - 1e-6, `${r.w.toFixed(2)} × ${r.d.toFixed(2)} m · ${m2(a)}`, `≥ ${habMin} sq m and ≥ ${habW} m wide`, short < habW ? `Widen to ${habW} m by moving the wall into the next room.` : `Grow to ${habMin} sq m.`, { needW: habW, needArea: habMin });
        const air = touchesOpenAir(r, f, plan.w, plan.d);
        const borrows = !air && r.kind === "dining" && f.rooms.some((o) => o.kind === "living" && touchesOpenAir(o, f, plan.w, plan.d) && sharesWall(o, r));
        push(`${r.name}: light and air`, air || borrows, air ? "Has an outside wall" : borrows ? "Open to the living room, which has windows" : "No outside wall or courtyard", "A window to open air", "Move this room to an open side, or use a courtyard layout (Option B) to light it.");
      } else if (r.kind === "kitchen") {
        push(`${r.name}: size`, a >= kitMin - 1e-6 && short >= kitW - 1e-6, `${r.w.toFixed(2)} × ${r.d.toFixed(2)} m · ${m2(a)}`, `≥ ${kitMin} sq m and ≥ ${kitW} m wide`, "Grow the kitchen into the dining.", { needW: kitW, needArea: kitMin }, false, RULES.nbc_rooms);
        push(`${r.name}: light and air`, touchesOpenAir(r, f, plan.w, plan.d), touchesOpenAir(r, f, plan.w, plan.d) ? "Has an outside wall" : "No outside wall", "A window to open air", "Put the kitchen on an outer wall or beside a courtyard (Option B has one).", undefined, false, RULES.nbc_rooms);
        const wcDoor = f.rooms.filter((t) => t.kind === "toilet").some((t) => f.doors.some((d) => segTouches(d, t) && segTouches(d, r)));
        if (wcDoor) push(`${r.name}: toilet door`, false, "A toilet door opens into the kitchen", "No WC or bath door opening into a kitchen", "Turn the toilet door to the passage or bedroom.");
      } else if (r.kind === "toilet") {
        push(`${r.name}: size`, a >= wcMin - 1e-6 && short >= wcW - 1e-6, `${r.w.toFixed(2)} × ${r.d.toFixed(2)} m · ${m2(a)}`, `≥ ${wcMin} sq m and ≥ ${wcW} m wide (bath + WC)`, "Grow the toilet into the next room.", { needW: wcW, needArea: wcMin });
        if (!touchesOpenAir(r, f, plan.w, plan.d)) push(`${r.name}: ventilation`, false, "No outside wall", "A ventilator to open air or a duct", "Add a ventilation shaft (duct) above the toilet.", undefined, true);
      } else if (r.kind === "stair") {
        // A long thin stair is one straight flight; a squarer core is a dog-leg (two flights side by side).
        const straight = Math.max(r.w, r.d) / Math.min(r.w, r.d) >= 2.5;
        const run = straight ? Math.min(r.w, r.d) : Math.min(r.w, r.d) / 2;
        push(`${r.name}: flight width`, run >= 1.0 - 1e-6, `${run.toFixed(2)} m ${straight ? "straight flight" : "per flight"}`, "≥ 1.0 m per flight", straight ? "Widen the stair to 1.0 m or more." : "Widen the stair core to 2.0 m or more.", undefined, false, RULES.nbc_rooms);
      }
    }
    if (f.use === "home" && region === "indore" && !bigOne && f.rooms.some((r) => HABITABLE.includes(r.kind)))
      out.push({ id: `${f.level}-big`, floor: f.level, title: `${f.label}: one large room`, status: "fail", proposed: "No habitable room of 9.5 sq m", required: "At least one habitable room ≥ 9.5 sq m", fix: "Merge or enlarge the living room.", rule: RULES.nbc_rooms, at: { x: plan.w / 2, y: 2 } });
  }
  const clear = floorHeightM - 0.15;
  out.push({ id: "ceiling", floor: -1, title: "Ceiling height", status: clear >= 2.75 - 1e-6 ? "pass" : "fail", proposed: `${clear.toFixed(2)} m clear (${floorHeightM} m floor to floor)`, required: "≥ 2.75 m for habitable rooms", fix: "Raise floor-to-floor height to 2.9 m or more.", rule: RULES.tn_rooms, at: { x: plan.w / 2, y: plan.d / 2 } });
  return out;
}

/** Proposal footprint from a placed plan: front / left setbacks are given, the rest follow. */
export function setbacksForPlan(plotW: number, plotD: number, planW: number, planD: number, front: number, left: number) {
  return { front: +front.toFixed(2), side1: +left.toFixed(2), side2: +Math.max(0, plotW - left - planW).toFixed(2), rear: +Math.max(0, plotD - front - planD).toFixed(2) };
}
