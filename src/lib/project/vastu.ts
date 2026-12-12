/**
 * Vastu-friendly rearrangement. Vastu Shastra is a traditional guide, not a
 * statutory rule: Prach treats it as a preference the owner asks for.
 *
 * The house may be mirrored left to right; then rooms trade places (name and use), only
 * where the new space still suits the use (a bedroom stays big enough, a
 * kitchen keeps an outside wall, a toilet stays small). The rule check runs
 * again afterwards, as for any edit.
 */
import { swapRooms } from "./planEdit";
import type { Floor, Plan, Room, RoomKind } from "./plan";

export type Zone = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW" | "C";
export const ZONE_NAME: Record<Zone, string> = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west", C: "centre" };

type Pref = Partial<Record<Zone, number>>;
const PREF: Partial<Record<RoomKind | "master", { w: number; p: Pref; d: number }>> = {
  kitchen: { w: 2, p: { SE: 1, NW: 0.7, E: 0.45, S: 0.4 }, d: 0 },
  pooja: { w: 2, p: { NE: 1, E: 0.8, N: 0.8, W: 0.3 }, d: 0 },
  master: { w: 2, p: { SW: 1, S: 0.75, W: 0.75 }, d: 0.3 },
  bedroom: { w: 1, p: { SW: 0.8, W: 0.8, NW: 0.8, S: 0.7, E: 0.5, N: 0.5, SE: 0.3, NE: 0.2 }, d: 0.3 },
  living: { w: 1, p: { N: 1, NE: 1, E: 1, NW: 0.7 }, d: 0.3 },
  toilet: { w: 1.5, p: { NW: 1, W: 0.9, S: 0.7, SE: 0.5, E: 0.3, N: 0.3, SW: 0.3, NE: 0 }, d: 0.2 },
  dining: { w: 0.5, p: { W: 1, E: 0.8 }, d: 0.5 },
};
const MOVABLE: RoomKind[] = ["kitchen", "pooja", "bedroom", "living", "dining", "toilet", "utility"];

/** Which of the eight directions (or the centre) a room sits in, given the bearing from the plot to the road. */
export function zoneOf(r: Room, W: number, D: number, roadBearing: number): Zone {
  const rx = r.x + r.w / 2 - W / 2,
    ry = r.y + r.d / 2 - D / 2;
  if (Math.abs(rx) < W / 6 && Math.abs(ry) < D / 6) return "C";
  // Plan x runs to the right as seen from the road, plan y away from the road.
  const bx = ((roadBearing - 90) * Math.PI) / 180,
    by = ((roadBearing + 180) * Math.PI) / 180;
  const e = rx * Math.sin(bx) + ry * Math.sin(by),
    n = rx * Math.cos(bx) + ry * Math.cos(by);
  const deg = ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
  return (["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const)[Math.round(deg / 45) % 8];
}

const outside = (r: Room, W: number, D: number) => r.x < 0.05 || r.y < 0.05 || r.x + r.w > W - 0.05 || r.y + r.d > D - 0.05;

/** Does this space still suit this use? */
function suits(kind: RoomKind, r: Room, W: number, D: number) {
  const a = r.w * r.d,
    m = Math.min(r.w, r.d);
  switch (kind) {
    case "bedroom":
      return a >= 7.5 && m >= 2.4 && outside(r, W, D);
    case "living":
      return a >= 9 && m >= 2.7 && outside(r, W, D);
    case "kitchen":
      return a >= 4.5 && m >= 1.8 && outside(r, W, D);
    case "dining":
      return a >= 4.5 && m >= 2;
    case "toilet":
      return a >= 1.8 && a <= 6 && m >= 1;
    case "pooja":
      return a >= 0.8 && a <= 7;
    default:
      return true;
  }
}

function roomScore(r: Room, master: string | null, W: number, D: number, bearing: number) {
  const key = r.kind === "bedroom" && r.id === master ? "master" : r.kind;
  const p = PREF[key as keyof typeof PREF];
  if (!p) return { w: 0, s: 0 };
  return { w: p.w, s: p.w * (p.p[zoneOf(r, W, D, bearing)] ?? p.d) };
}

/** The largest bedroom is the master bedroom; it stays the master as rooms move. */
function masterOf(f: Floor) {
  const beds = f.rooms.filter((r) => r.kind === "bedroom").sort((a, b) => b.w * b.d - a.w * a.d);
  return beds[0]?.name ?? null;
}

function floorScore(f: Floor, W: number, D: number, bearing: number, masterName: string | null) {
  const master = f.rooms.find((r) => r.name === masterName)?.id ?? null;
  let w = 0,
    s = 0;
  for (const r of f.rooms) {
    const x = roomScore(r, master, W, D, bearing);
    w += x.w;
    s += x.s;
  }
  return { w, s };
}

/** Score out of 10 for the home floors of a plan. */
export function vastuScore(plan: Plan, roadBearing: number) {
  let w = 0,
    s = 0;
  for (const f of plan.floors.filter((f) => f.use === "home")) {
    const x = floorScore(f, plan.w, plan.d, roadBearing, masterOf(f));
    w += x.w;
    s += x.s;
  }
  return w ? Math.round((s / w) * 100) / 10 : 0;
}

export interface VastuResult {
  floors: Floor[]; // changed floors only
  plan: Plan;
  before: number;
  after: number;
  moves: string[];
}

/** The whole house flipped left to right (every floor, so the stair still lines up). */
function mirrored(plan: Plan): Plan {
  const W = plan.w;
  const fx = (x: number) => Math.round((W - x) * 1000) / 1000;
  return {
    ...plan,
    floors: plan.floors.map((f) => ({
      ...f,
      rooms: f.rooms.map((r) => ({ ...r, x: Math.round((W - r.x - r.w) * 1000) / 1000 })),
      doors: f.doors.map((d) => ({ ...d, x1: fx(d.x1), x2: fx(d.x2) })),
    })),
  };
}

/** Rearrange the home floors towards the Vastu placements, keeping every room usable. */
export function vastuPlan(plan: Plan, roadBearing: number): VastuResult {
  const W = plan.w,
    D = plan.d;
  const before = vastuScore(plan, roadBearing);
  const flip = mirrored(plan);
  const mirror = vastuScore(flip, roadBearing) > before + 0.05;
  const start = mirror ? flip : plan;
  const floors = start.floors.map((f0) => {
    if (f0.use !== "home") return f0;
    const masterName = masterOf(f0);
    const twoUnits = new Set(f0.rooms.filter((r) => r.kind === "kitchen").map((r) => r.id)).size > 1;
    let f = f0;
    let best = floorScore(f, W, D, roadBearing, masterName).s;
    for (let it = 0; it < 24; it++) {
      let pick: { f: Floor; s: number } | null = null;
      const rooms = f.rooms.filter((r) => MOVABLE.includes(r.kind));
      for (let i = 0; i < rooms.length; i++)
        for (let j = i + 1; j < rooms.length; j++) {
          const A = rooms[i],
            B = rooms[j];
          if (A.kind === B.kind) continue;
          if (twoUnits && A.x + A.w / 2 < W / 2 !== B.x + B.w / 2 < W / 2) continue; // never across two flats
          if (!suits(B.kind, A, W, D) || !suits(A.kind, B, W, D)) continue;
          const g = swapRooms(f, A.id, B.id, W);
          if (!g) continue;
          const s = floorScore(g, W, D, roadBearing, masterName).s;
          if (s > best + 1e-6 && (!pick || s > pick.s)) pick = { f: g, s };
        }
      if (!pick) break;
      f = pick.f;
      best = pick.s;
    }
    return f;
  });
  const changed = floors.filter((f) => f !== plan.floors.find((g) => g.level === f.level));
  const moves: string[] = mirror ? ["Mirrored the house left to right"] : [];
  for (const f of changed) {
    const was = plan.floors.find((g) => g.level === f.level)!;
    const master = masterOf(was);
    for (const r of f.rooms) {
      const old = was.rooms.find((o) => o.name === r.name);
      if (!old || !(PREF[r.kind] || r.name === master)) continue;
      const z = zoneOf(r, W, D, roadBearing);
      if (z !== zoneOf(old, W, D, roadBearing) && !moves.some((m) => m.startsWith(`${r.name} to`))) moves.push(`${r.name} to the ${ZONE_NAME[z]}`);
    }
  }
  const next: Plan = { ...plan, floors, source: changed.length ? "edited" : plan.source };
  return { floors: changed, plan: next, before, after: vastuScore(next, roadBearing), moves };
}

export const IDEAL: Partial<Record<RoomKind | "master", Zone[]>> = {
  kitchen: ["SE", "NW"],
  pooja: ["NE", "E", "N"],
  master: ["SW", "S", "W"],
  bedroom: ["SW", "W", "NW", "S"],
  living: ["N", "NE", "E"],
  toilet: ["NW", "W"],
  dining: ["W", "E"],
};

/** Each room of the first home floor with its zone and how well it sits there (for the Vastu card). */
export function vastuRooms(plan: Plan, roadBearing: number) {
  const f = plan.floors.find((x) => x.use === "home") ?? plan.floors[0];
  const masterName = masterOf(f);
  const master = f.rooms.find((r) => r.name === masterName)?.id ?? null;
  const rooms = f.rooms.map((r) => {
    const key = (r.kind === "bedroom" && r.id === master ? "master" : r.kind) as keyof typeof PREF;
    const p = PREF[key];
    const zone = zoneOf(r, plan.w, plan.d, roadBearing);
    const s = p ? (p.p[zone] ?? p.d) : null;
    const fit: "good" | "ok" | "poor" | "any" = s == null ? "any" : s >= 0.75 ? "good" : s >= 0.45 ? "ok" : "poor";
    return { room: r, zone, fit, label: key === "master" ? "Master bedroom" : r.name, ideal: IDEAL[key] ?? [] };
  });
  return { floor: f, rooms, score: vastuScore(plan, roadBearing) };
}
