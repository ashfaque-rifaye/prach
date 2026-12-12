/**
 * Floor plans. A plan is a stack of floors; each floor is a set of rectangular
 * rooms in building metres: x from the left outer wall (as seen from the road),
 * y from the front wall (road side) towards the rear. Doors are wall segments.
 *
 * `suggestPlans` lays out 2–3 options for the buildable footprint left after
 * setbacks. The layouts are simple banded plans (front: living, middle:
 * kitchen and dining, rear: bedrooms), which is how most Chennai and Indore
 * plotted houses are drawn.
 */

export type RoomKind =
  | "living"
  | "dining"
  | "kitchen"
  | "bedroom"
  | "toilet"
  | "stair"
  | "passage"
  | "foyer"
  | "parking"
  | "courtyard"
  | "utility"
  | "pooja"
  | "shop"
  | "terrace";

export interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  x: number;
  y: number;
  w: number;
  d: number;
}

export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type FloorUse = "home" | "parking" | "terrace";

export interface Floor {
  level: number; // 0 = ground / stilt
  label: string;
  use: FloorUse;
  rooms: Room[];
  doors: Seg[];
  /** Doors and windows the user placed by hand (kept through edits; auto doors are recomputed). */
  extraDoors?: Seg[];
  windows?: Seg[];
}

export interface Plan {
  id: string;
  name: string;
  summary: string;
  source: "suggested" | "traced" | "cad" | "edited";
  w: number;
  d: number;
  floors: Floor[];
  notes: string[];
}

export interface Program {
  bhk: 1 | 2 | 3 | 4;
  storeys: number; // floors above ground / stilt
  stilt: boolean;
  unitsPerFloor: 1 | 2;
  stairHead: boolean;
}

export const KIND_LABEL: Record<RoomKind, string> = {
  living: "Living",
  dining: "Dining",
  kitchen: "Kitchen",
  bedroom: "Bedroom",
  toilet: "Toilet",
  stair: "Stair",
  passage: "Passage",
  foyer: "Foyer",
  parking: "Parking",
  courtyard: "Courtyard",
  utility: "Utility",
  pooja: "Pooja",
  shop: "Shop",
  terrace: "Open terrace",
};

export const HABITABLE: RoomKind[] = ["living", "dining", "bedroom", "shop"];
export const STAIR_W = 2.4; // dog-leg stair core, outer
export const STAIR_D = 3.0;

const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

let uid = 0;
const nid = (p: string) => `${p}-${(uid++).toString(36)}`;

function room(kind: RoomKind, x: number, y: number, w: number, d: number, name?: string): Room {
  return { id: nid(kind), kind, name: name ?? KIND_LABEL[kind], x: r2(x), y: r2(y), w: r2(w), d: r2(d) };
}

type Style = "classic" | "courtyard" | "open";

/** One dwelling unit laid out in the strip [x0, x0 + w] × [0, D]. */
function layoutUnit(x0: number, w: number, D: number, bhk: number, style: Style, stair: "left" | "right" | "none", mirror: boolean): Room[] {
  const rooms: Room[] = [];
  const put = (kind: RoomKind, x: number, y: number, rw: number, rd: number, name?: string) => {
    if (rw < 0.6 || rd < 0.6) return;
    const xx = mirror ? x0 + (w - (x - x0) - rw) : x;
    rooms.push(room(kind, xx, y, rw, rd, name));
  };
  const fD = clamp(D * 0.33, 3.6, 5.2);
  const mD = clamp(D * 0.27, 3.0, 4.0);
  let rD = D - fD - mD;
  // Short footprints: shrink the middle band first, then the front.
  let fd = fD,
    md = mD;
  if (rD < 4.0) {
    const need = 4.0 - rD;
    const takeM = Math.min(need, md - 2.6);
    md -= takeM;
    fd -= Math.min(need - takeM, fd - 3.2);
    rD = D - fd - md;
  }

  // ── front band ──
  let fx = x0;
  if (stair !== "none") {
    put("stair", x0, 0, STAIR_W, Math.min(STAIR_D, fd), "Stair");
    if (fd - STAIR_D >= 0.9) put("foyer", x0, STAIR_D, STAIR_W, fd - STAIR_D, "Foyer");
    fx = x0 + STAIR_W;
  }
  const bedFront = bhk >= 3 && style !== "open" && w >= 9.5;
  if (bedFront) {
    const bw = clamp((x0 + w - fx) * 0.45, 2.7, 3.6);
    put("living", fx, 0, x0 + w - fx - bw, fd, "Living");
    put("bedroom", x0 + w - bw, 0, bw, fd, `Bedroom ${bhk}`);
  } else {
    put("living", fx, 0, x0 + w - fx, fd, style === "open" ? "Living + dining" : "Living");
  }

  // ── middle band ──
  const y1 = fd;
  const kW = clamp(w * 0.36, 2.4, 3.4);
  const tW = 1.5;
  const bedMid = bhk >= 3 && !bedFront;
  if (style === "courtyard") {
    const cW = clamp(w * 0.28, 2.0, 3.0);
    put("kitchen", x0, y1, kW, md);
    put("courtyard", x0 + kW, y1, cW, md, "Courtyard (open to sky)");
    put(bedMid ? "bedroom" : "dining", x0 + kW + cW, y1, w - kW - cW, md, bedMid ? `Bedroom ${bhk}` : "Dining");
  } else if (style === "open") {
    put("kitchen", x0, y1, kW, md, "Open kitchen");
    if (bedMid) {
      put("bedroom", x0 + kW, y1, w - kW - tW, md, `Bedroom ${bhk}`);
      put("toilet", x0 + w - tW, y1, tW, md, "Common toilet");
    } else {
      put("utility", x0 + kW, y1, Math.min(1.8, w - kW - tW), md, "Utility");
      if (w - kW - tW - 1.8 >= 1) put("pooja", x0 + kW + 1.8, y1, w - kW - tW - 1.8, md, "Pooja / store");
      put("toilet", x0 + w - tW, y1, tW, md, "Common toilet");
    }
  } else {
    put("kitchen", x0, y1, kW, md);
    if (bedMid) {
      put("bedroom", x0 + kW, y1, w - kW - tW, md, `Bedroom ${bhk}`);
    } else {
      put("dining", x0 + kW, y1, w - kW - tW, md);
    }
    put("toilet", x0 + w - tW, y1, tW, md, "Common toilet");
  }

  // ── rear band: passage then bedrooms ──
  const pD = 1.0;
  const y2 = fd + md;
  put("passage", x0, y2, w, pD, "Passage");
  const y3 = y2 + pD;
  // Deep plots: keep bedrooms near 4.5 m deep and use the rest for a family lounge at the back.
  const rearAll = D - y3;
  const bD = rearAll > 7.4 ? clamp(rearAll * 0.55, 3.6, 4.8) : rearAll;
  if (rearAll - bD >= 2.6) put("living", x0, y3 + bD, w, rearAll - bD, "Family lounge");
  const beds = Math.min(2, bhk); // the rear band holds up to two bedrooms
  if (beds === 1) {
    put("bedroom", x0, y3, w - tW, bD, "Bedroom 1");
    put("toilet", x0 + w - tW, y3, tW, Math.min(bD, 2.4), "Attached toilet");
    if (bD - 2.4 >= 1) put("utility", x0 + w - tW, y3 + 2.4, tW, bD - 2.4, "Wardrobe");
  } else {
    // Toilet between the two bedrooms so each bedroom keeps an outer wall.
    const bw = (w - tW) / 2;
    put("bedroom", x0, y3, bw, bD, "Bedroom 1");
    put("toilet", x0 + bw, y3, tW, Math.min(bD, 2.4), "Attached toilet");
    if (bD - 2.4 >= 1) put("utility", x0 + bw, y3 + 2.4, tW, bD - 2.4, "Wardrobe");
    put("bedroom", x0 + bw + tW, y3, bw, bD, "Bedroom 2");
  }
  return rooms;
}

// ── doors ──
const NEXT: Partial<Record<RoomKind, RoomKind[]>> = {
  living: ["passage", "foyer", "bedroom"],
  bedroom: ["passage", "dining", "living", "foyer"],
  toilet: ["bedroom", "passage", "dining", "utility"],
  utility: ["bedroom", "kitchen", "passage", "dining"],
  kitchen: ["dining", "passage", "living", "courtyard", "foyer"],
  dining: ["living", "passage", "courtyard", "foyer"],
  passage: ["dining", "living", "courtyard", "kitchen", "foyer", "utility", "pooja"],
  courtyard: ["dining", "living"],
  pooja: ["passage", "dining", "living"],
  foyer: ["living", "stair"],
  stair: ["foyer", "living", "parking"],
};

function sharedEdge(a: Room, b: Room): Seg | null {
  const e = 0.02;
  // vertical shared edge
  for (const [xa, xb] of [
    [a.x + a.w, b.x],
    [a.x, b.x + b.w],
  ]) {
    if (Math.abs(xa - xb) < e) {
      const y1 = Math.max(a.y, b.y),
        y2 = Math.min(a.y + a.d, b.y + b.d);
      if (y2 - y1 > 0.95) return { x1: xa, y1, x2: xa, y2 };
    }
  }
  for (const [ya, yb] of [
    [a.y + a.d, b.y],
    [a.y, b.y + b.d],
  ]) {
    if (Math.abs(ya - yb) < e) {
      const x1 = Math.max(a.x, b.x),
        x2 = Math.min(a.x + a.w, b.x + b.w);
      if (x2 - x1 > 0.95) return { x1, y1: ya, x2, y2: ya };
    }
  }
  return null;
}

function doorOn(s: Seg, width: number): Seg {
  const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
  const wd = Math.min(width, len - 0.3);
  const mx = (s.x1 + s.x2) / 2,
    my = (s.y1 + s.y2) / 2;
  const ux = (s.x2 - s.x1) / len,
    uy = (s.y2 - s.y1) / len;
  return { x1: r2(mx - (ux * wd) / 2), y1: r2(my - (uy * wd) / 2), x2: r2(mx + (ux * wd) / 2), y2: r2(my + (uy * wd) / 2) };
}

export function autoDoors(rooms: Room[], W: number): Seg[] {
  const doors: Seg[] = [];
  const done = new Set<string>();
  for (const a of rooms) {
    const prefs = NEXT[a.kind];
    if (!prefs) continue;
    for (const k of prefs) {
      const cands = rooms.filter((b) => b !== a && b.kind === k);
      let hit: { b: Room; s: Seg } | null = null;
      for (const b of cands) {
        const s = sharedEdge(a, b);
        if (s && (!hit || Math.hypot(s.x2 - s.x1, s.y2 - s.y1) > Math.hypot(hit.s.x2 - hit.s.x1, hit.s.y2 - hit.s.y1))) hit = { b, s };
      }
      if (hit) {
        const key = [a.id, hit.b.id].sort().join("|");
        if (!done.has(key)) {
          done.add(key);
          const wide = (a.kind === "dining" && hit.b.kind === "living") || a.kind === "courtyard" || hit.b.kind === "courtyard";
          doors.push(doorOn(hit.s, wide ? 1.6 : a.kind === "toilet" ? 0.75 : 0.9));
        }
        break;
      }
    }
  }
  // Main entrance: on the front wall of the living room (or foyer / stair).
  const front = rooms.filter((r) => r.y < 0.02 && ["foyer", "living", "stair"].includes(r.kind)).sort((a, b) => (a.kind === "foyer" ? -1 : b.kind === "foyer" ? 1 : 0));
  const ent = front.find((r) => r.kind === "living") ?? front[0];
  if (ent) {
    const x = ent.kind === "living" ? ent.x + Math.min(1.2, ent.w / 3) : ent.x + ent.w / 2 - 0.5;
    doors.push({ x1: r2(x), y1: 0, x2: r2(Math.min(x + 1.0, ent.x + ent.w - 0.1)), y2: 0 });
  }
  void W;
  return doors;
}

function parkingFloor(W: number, D: number, label: string, level: number, central: boolean): Floor {
  const rooms: Room[] = [];
  const sx = central ? (W - STAIR_W) / 2 : 0;
  rooms.push(room("stair", sx, 0, STAIR_W, STAIR_D, "Stair + lift lobby"));
  if (central) {
    rooms.push(room("parking", 0, 0, sx, D, "Parking"));
    rooms.push(room("parking", sx + STAIR_W, 0, W - sx - STAIR_W, D, "Parking"));
    rooms.push(room("parking", sx, STAIR_D, STAIR_W, D - STAIR_D, "Drive aisle"));
  } else {
    rooms.push(room("parking", STAIR_W, 0, W - STAIR_W, D, "Parking"));
    rooms.push(room("utility", 0, STAIR_D, STAIR_W, Math.min(2.4, D - STAIR_D), "Sump + meters"));
    if (D - STAIR_D - 2.4 > 1) rooms.push(room("parking", 0, STAIR_D + 2.4, STAIR_W, D - STAIR_D - 2.4, "Two-wheelers"));
  }
  return { level, label, use: "parking", rooms, doors: [] };
}

function terraceFloor(W: number, D: number, level: number, stairX: number, sw = STAIR_W, sd = STAIR_D): Floor {
  const rooms = [room("stair", stairX, 0, sw, sd, "Stair head room"), room("terrace", 0, 0, W, D, "Open terrace")];
  return { level, label: "Terrace", use: "terrace", rooms, doors: [] };
}

export const floorLabel = (level: number, stilt: boolean) => (level === 0 ? (stilt ? "Stilt" : "Ground") : `Floor ${level}`);

function homeFloors(W: number, D: number, prog: Program, style: Style): Floor[] {
  const floors: Floor[] = [];
  const total = prog.storeys;
  const multi = total > 1 || prog.stairHead;
  const startLevel = prog.stilt ? 1 : 0;
  if (prog.stilt) floors.push(parkingFloor(W, D, "Stilt parking", 0, prog.unitsPerFloor === 2));
  for (let i = 0; i < total; i++) {
    const level = startLevel + i;
    let rooms: Room[];
    if (prog.unitsPerFloor === 2) {
      const sx = (W - STAIR_W) / 2;
      const lobD = Math.max(1.2, D * 0.2);
      const core = [room("stair", sx, 0, STAIR_W, STAIR_D, "Stair + lift"), room("foyer", sx, STAIR_D, STAIR_W, lobD, "Lobby")];
      if (D - STAIR_D - lobD > 1) core.push(room("courtyard", sx, STAIR_D + lobD, STAIR_W, D - STAIR_D - lobD, "Light well"));
      // Each flat gets only as many bedrooms as its strip can really hold (min 2.4 m wide rooms).
      const fw = sx;
      const bhk = flatBhk(fw, D, prog.bhk);
      const unit = (x0: number, w: number, mirror: boolean) =>
        D < 12.5 ? compactUnit(w, D, bhk, false, mirror).map((r) => ({ ...r, x: r2(r.x + x0) })) : layoutUnit(x0, w, D, bhk, style, "none", mirror);
      const left = unit(0, sx, false);
      const right = unit(sx + STAIR_W, W - sx - STAIR_W, true);
      const fl = level === 0 ? "G" : String(level);
      const tag = (rs: Room[], u: string) => rs.map((r) => ({ ...r, name: r.kind === "living" ? `${r.name} · Flat ${fl}${u}` : r.kind === "kitchen" || r.kind === "bedroom" || r.kind === "toilet" ? `${r.name} (${fl}${u})` : r.name }));
      rooms = [...core, ...tag(left, "A"), ...tag(right, "B")];
    } else {
      rooms = layoutUnit(0, W, D, prog.bhk, style, multi ? "left" : "none", false);
    }
    floors.push({ level, label: floorLabel(level, prog.stilt), use: "home", rooms, doors: autoDoors(rooms, W) });
  }
  if (prog.stairHead) {
    const stairX = prog.unitsPerFloor === 2 ? (W - STAIR_W) / 2 : 0;
    floors.push(terraceFloor(W, D, startLevel + total, stairX));
  }
  return floors;
}

/** Bedrooms one flat can hold in a strip of width w and depth D (rooms at least 2.4 m wide). */
export function flatBhk(w: number, D: number, want: number): 1 | 2 | 3 | 4 {
  const max = D < 12.5 ? (w >= RAIL_W ? 2 : 1) : w >= 6.8 ? 3 : w >= 6.3 ? 2 : 1;
  return Math.max(1, Math.min(want, max)) as 1 | 2 | 3 | 4;
}

/** A sensible depth for the brief; deeper footprints leave a rear garden instead. */
export function idealDepth(prog: Program) {
  if (prog.unitsPerFloor === 2) return Infinity; // flats: builders use the full envelope
  return ({ 1: 11.5, 2: 15, 3: 17.5, 4: 19 } as const)[prog.bhk] + (prog.storeys > 1 || prog.stairHead ? 0.5 : 0);
}

/** Short footprints (under ~12.5 m deep): two rows instead of three bands. */
function compactUnit(W: number, D: number, bhk: number, stair: boolean, mirror: boolean): Room[] {
  const rooms: Room[] = [];
  const put = (kind: RoomKind, x: number, y: number, rw: number, rd: number, name?: string) => {
    if (rw < 0.6 || rd < 0.6) return;
    rooms.push(room(kind, mirror ? W - x - rw : x, y, rw, rd, name));
  };
  const a = clamp(D * 0.44, 3.4, 4.4);
  let x = 0;
  if (stair) {
    put("stair", 0, 0, STAIR_W, Math.min(STAIR_D, a));
    if (a - STAIR_D >= 0.9) put("foyer", 0, STAIR_D, STAIR_W, a - STAIR_D, "Foyer");
    x = STAIR_W;
  }
  const kW = clamp((W - x) * 0.42, 2.2, 3.0);
  put("kitchen", x, 0, kW, a, "Kitchen");
  put("living", x + kW, 0, W - x - kW, a, "Living + dining");
  put("passage", 0, a, W, 1.0, "Passage");
  const y = a + 1.0;
  const bd = D - y;
  const tW = 1.5;
  if (bhk >= 2) {
    const bw = (W - tW) / 2;
    put("bedroom", 0, y, bw, bd, "Bedroom 1");
    put("toilet", bw, y, tW, Math.min(bd, 2.4), "Toilet");
    if (bd - 2.4 >= 1) put("utility", bw, y + 2.4, tW, bd - 2.4, "Wash");
    put("bedroom", bw + tW, y, bw, bd, "Bedroom 2");
  } else {
    const study = W - tW - 2.4 >= 2.6 ? 2.4 : 0; // a study only where the bedroom keeps 2.6 m
    put("bedroom", 0, y, W - tW - study, bd, "Bedroom 1");
    put("toilet", W - tW - study, y, tW, Math.min(bd, 2.4), "Toilet");
    if (bd - 2.4 >= 1) put("utility", W - tW - study, y + 2.4, tW, bd - 2.4, "Wash");
    if (study) put("utility", W - study, y, study, bd, "Study / store");
  }
  return rooms;
}

/** Narrow footprints use the single-file "rail" layout below this width (two rooms side by side would be under 2.4 m). */
export const RAIL_W = 7.0;

/**
 * Narrow footprints: rooms in single file, like a row house. Front: a straight stair along one
 * side wall and the living room beside it; then kitchen, passage and toilet (kitchen and toilet
 * each on an outer side wall); then bedrooms one behind the other, a side passage reaching the
 * rear ones. Returns the rooms and how many bedrooms fitted.
 */
function railUnit(W: number, D: number, bhk: number, stair: boolean, mirror: boolean): { rooms: Room[]; beds: number } {
  const rooms: Room[] = [];
  const put = (kind: RoomKind, x: number, y: number, rw: number, rd: number, name?: string) => {
    if (rw < 0.6 || rd < 0.6) return;
    rooms.push(room(kind, mirror ? W - x - rw : x, y, rw, rd, name));
  };
  const sW = stair ? 1.05 : 0; // straight flight, 1.05 m clear
  const sL = clamp(D * 0.3, 4.2, 4.8); // one straight flight for a 3 m storey needs ~4.2 m
  if (stair) put("stair", 0, 0, sW, sL, "Stair");
  put("living", sW, 0, W - sW, sL, "Living + dining");
  const mid = 2.6;
  const tW = 1.5;
  const pW = W - tW - 1.0 >= 1.8 ? 1.0 : 0; // keep the kitchen at least 1.8 m wide
  const kW = W - pW - tW;
  put("kitchen", 0, sL, kW, mid, "Kitchen");
  if (pW) put("passage", kW, sL, pW, mid, "Passage");
  put("toilet", W - tW, sL, tW, mid, "Toilet");
  const left = D - sL - mid;
  const beds = Math.max(1, Math.min(bhk, Math.floor(left / 3.0)));
  const bd = left / beds;
  let y = sL + mid;
  for (let k = 0; k < beds; k++) {
    const last = k === beds - 1;
    // Every bedroom but the last gives up a 1 m strip on the passage side, so the next one is reached without walking through it.
    if (!last && pW) {
      put("bedroom", 0, y, W - pW, bd, `Bedroom ${k + 1}`);
      put("passage", W - pW, y, pW, bd, "Passage");
    } else put("bedroom", 0, y, W, bd, `Bedroom ${k + 1}`);
    y += bd;
  }
  return { rooms, beds };
}

function railPlans(w: number, d: number, prog: Program, pre: string[]): Plan[] {
  return [false, true].map((mirror, i) => {
    const floors: Floor[] = [];
    const start = prog.stilt ? 1 : 0;
    if (prog.stilt) floors.push(parkingFloor(w, d, "Stilt parking", 0, false));
    const stair = prog.storeys > 1 || prog.stairHead;
    let beds = prog.bhk;
    for (let k = 0; k < prog.storeys; k++) {
      const u = railUnit(w, d, prog.bhk, stair, mirror);
      beds = u.beds as typeof beds;
      floors.push({ level: start + k, label: floorLabel(start + k, prog.stilt), use: "home", rooms: u.rooms, doors: autoDoors(u.rooms, w) });
    }
    const sh = floors.find((f) => f.use === "home")?.rooms.find((r) => r.kind === "stair");
    if (prog.stairHead) floors.push(terraceFloor(w, d, start + prog.storeys, sh?.x ?? 0, sh?.w ?? 1.05, sh?.d ?? 4.2));
    const notes = [...pre];
    if (beds < prog.bhk) notes.push(`A ${w.toFixed(1)} × ${d.toFixed(1)} m footprint fits ${beds} bedroom${beds > 1 ? "s" : ""} per floor in single file (bedrooms at least 2.4 m wide, 3 m deep). For ${prog.bhk}BHK, add a floor or reduce an open space where the rules allow.`);
    const side = i ? "right" : "left";
    return { id: `suggest-rail-${i}`, name: `Option ${i ? "B" : "A"} · Row house, stair on the ${side}`, summary: "Rooms in single file for a narrow plot: living at the front, kitchen and toilet next, bedrooms at the back.", source: "suggested" as const, w, d, floors, notes };
  });
}

export function suggestPlans(W: number, D: number, prog0: Program): Plan[] {
  const w = r2(W),
    d = r2(D);
  // Two flats side by side need each strip at least ~4.6 m wide (a 2.4 m bedroom + toilet + wall).
  // On narrower footprints, draw one home per floor and say why.
  const tooNarrow = prog0.unitsPerFloor === 2 && (w - STAIR_W) / 2 < 4.6;
  const prog: Program = tooNarrow ? { ...prog0, unitsPerFloor: 1 } : prog0;
  const narrowNote = tooNarrow ? [`Two flats per floor need a footprint at least ${(STAIR_W + 9.2).toFixed(1)} m wide; this one is ${w.toFixed(1)} m, so each floor is one home. Add floors for more homes.`] : [];
  if (prog.unitsPerFloor === 1 && (w < RAIL_W || (w < 7.5 && prog.bhk >= 3))) return railPlans(w, d, prog, narrowNote);
  if (d < 12.5 && prog.unitsPerFloor === 1) {
    const fit = flatBhk(w, d, prog.bhk);
    const fitNote = fit < prog.bhk ? [`A ${w.toFixed(1)} m wide footprint fits ${fit} bedroom per floor (bedrooms must be at least 2.4 m wide). For ${prog.bhk}BHK, add a floor or reduce the side open space where the rules allow.`] : [];
    return [false, true].map((mirror, i) => {
      const floors: Floor[] = [];
      const start = prog.stilt ? 1 : 0;
      if (prog.stilt) floors.push(parkingFloor(w, d, "Stilt parking", 0, false));
      for (let k = 0; k < prog.storeys; k++) {
        const stair = prog.storeys > 1 || prog.stairHead;
        const rooms = compactUnit(w, d, fit, stair, mirror);
        floors.push({ level: start + k, label: floorLabel(start + k, prog.stilt), use: "home", rooms, doors: autoDoors(rooms, w) });
      }
      if (prog.stairHead) floors.push(terraceFloor(w, d, start + prog.storeys, mirror ? w - STAIR_W : 0));
      const side = i ? "right" : "left";
      return { id: `suggest-compact-${i}`, name: `Option ${i ? "B" : "A"} · Compact, stair on the ${side}`, summary: "Two rows for a short footprint: living, kitchen and stair at the front; bedrooms at the back.", source: "suggested" as const, w, d, floors, notes: [...narrowNote, ...fitNote] };
    });
  }
  const opts: { style: Style; name: string; summary: string }[] = [
    { style: "classic", name: "Option A · Classic", summary: "Living at the front, kitchen and dining in the middle, bedrooms at the quiet rear." },
    { style: "courtyard", name: "Option B · Courtyard", summary: "An open-to-sky courtyard in the middle brings light and cross-ventilation to every room." },
    { style: "open", name: "Option C · Open plan", summary: "One open living, dining and kitchen space, with a pooja / store and utility." },
  ];
  const notes: string[] = [...narrowNote];
  if (prog.unitsPerFloor === 2) {
    const got = flatBhk((w - STAIR_W) / 2, d, prog.bhk);
    if (got < prog.bhk) notes.push(`Two ${prog.bhk}BHK flats do not fit side by side on a ${w.toFixed(1)} × ${d.toFixed(1)} m footprint, so each flat is ${got}BHK. For ${prog.bhk}BHK, choose one home per floor.`);
  }
  // Shallow footprints with two flats: the three-band styles collapse, so offer the compact layout once.
  const list = prog.unitsPerFloor === 2 && d < 12.5 ? opts.slice(0, 1).map((o) => ({ ...o, name: "Option A · Two flats, compact", summary: "Stair and lift in the middle; each flat has living and kitchen at the front, bedrooms at the back." })) : opts;
  return list.map((o, i) => {
    const floors = homeFloors(w, d, prog, o.style);
    return { id: `suggest-${o.style}-${i}`, name: o.name, summary: o.summary, source: "suggested", w, d, floors, notes };
  });
}

export const roomArea = (r: Room) => r.w * r.d;
export function floorArea(f: Floor) {
  return f.rooms.filter((r) => r.kind !== "terrace").reduce((s, r) => s + roomArea(r), 0);
}

/** Built-up area counted for FSI: every covered floor plus the stair head. */
export function builtUp(plan: Plan) {
  return plan.floors.reduce((s, f) => s + (f.use === "terrace" ? f.rooms.filter((r) => r.kind === "stair").reduce((a, r) => a + roomArea(r), 0) : plan.w * plan.d), 0);
}

/** Grow a room into its biggest neighbour across one shared wall by `by` metres. */
export function growRoom(plan: Plan, floorLevel: number, roomId: string, needW: number, needArea: number): Plan | null {
  const q: Plan = structuredClone(plan);
  const f = q.floors.find((x) => x.level === floorLevel);
  if (!f) return null;
  const a = f.rooms.find((r) => r.id === roomId);
  if (!a) return null;
  const tryMove = (axis: "x" | "y") => {
    const short = axis === "x" ? a.w : a.d;
    let by = Math.max(0, needW - Math.min(a.w, a.d));
    if (short * (axis === "x" ? a.d : a.w) < needArea) by = Math.max(by, needArea / (axis === "x" ? a.d : a.w) - short);
    if (by <= 0) return false;
    by = r2(by + 0.05);
    for (const b of f.rooms) {
      if (b === a || b.kind === "stair" || b.kind === "terrace") continue;
      if (axis === "x") {
        const fullSpan = Math.abs(b.y - a.y) < 0.02 && Math.abs(b.d - a.d) < 0.02;
        if (!fullSpan || b.w - by < 1.2) continue;
        if (Math.abs(a.x + a.w - b.x) < 0.02) {
          a.w = r2(a.w + by);
          b.x = r2(b.x + by);
          b.w = r2(b.w - by);
          return true;
        }
        if (Math.abs(b.x + b.w - a.x) < 0.02) {
          b.w = r2(b.w - by);
          a.x = r2(a.x - by);
          a.w = r2(a.w + by);
          return true;
        }
      } else {
        const fullSpan = Math.abs(b.x - a.x) < 0.02 && Math.abs(b.w - a.w) < 0.02;
        if (!fullSpan || b.d - by < 1.2) continue;
        if (Math.abs(a.y + a.d - b.y) < 0.02) {
          a.d = r2(a.d + by);
          b.y = r2(b.y + by);
          b.d = r2(b.d - by);
          return true;
        }
        if (Math.abs(b.y + b.d - a.y) < 0.02) {
          b.d = r2(b.d - by);
          a.y = r2(a.y - by);
          a.d = r2(a.d + by);
          return true;
        }
      }
    }
    return false;
  };
  const ok = a.w <= a.d ? tryMove("x") || tryMove("y") : tryMove("y") || tryMove("x");
  if (!ok) return null;
  f.doors = autoDoors(f.rooms, q.w);
  return q;
}

// ── direct editing ──

/**
 * Drag a wall: every room edge lying on the line `axis = v` within the span
 * [s0, s1] moves by `delta` (rooms on both sides follow). Outer walls are
 * fixed. Returns null when a room would get narrower than 0.9 m.
 */
export function moveWall(f: Floor, axis: "x" | "y", v: number, s0: number, s1: number, delta: number, W: number, D: number): Floor | null {
  const e = 0.03;
  if (v < e || (axis === "x" ? Math.abs(v - W) : Math.abs(v - D)) < e) return null;
  const rooms = f.rooms.map((r) => ({ ...r }));
  const nv = r2(v + delta);
  for (const r of rooms) {
    const a0 = axis === "x" ? r.y : r.x,
      a1 = axis === "x" ? r.y + r.d : r.x + r.w;
    if (Math.min(a1, s1) - Math.max(a0, s0) <= e) continue; // not alongside this wall
    if (axis === "x") {
      if (Math.abs(r.x + r.w - v) < e) r.w = r2(nv - r.x);
      else if (Math.abs(r.x - v) < e) {
        r.w = r2(r.x + r.w - nv);
        r.x = nv;
      }
    } else {
      if (Math.abs(r.y + r.d - v) < e) r.d = r2(nv - r.y);
      else if (Math.abs(r.y - v) < e) {
        r.d = r2(r.y + r.d - nv);
        r.y = nv;
      }
    }
    if (r.w < 0.9 || r.d < 0.9) return null;
  }
  return { ...f, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors };
}

/** Wall span shared by all rooms along a line through the selected room's edge. */
export function wallSpan(f: Floor, axis: "x" | "y", v: number, room: Room) {
  const e = 0.03;
  let s0 = axis === "x" ? room.y : room.x;
  let s1 = axis === "x" ? room.y + room.d : room.x + room.w;
  // The whole connected wall moves: extend through every room edge on this line that overlaps it.
  for (let grew = true; grew; ) {
    grew = false;
    for (const r of f.rooms) {
      const onLine = axis === "x" ? Math.abs(r.x + r.w - v) < e || Math.abs(r.x - v) < e : Math.abs(r.y + r.d - v) < e || Math.abs(r.y - v) < e;
      if (!onLine) continue;
      const a0 = axis === "x" ? r.y : r.x,
        a1 = axis === "x" ? r.y + r.d : r.x + r.w;
      if (Math.min(a1, s1) - Math.max(a0, s0) > e && (a0 < s0 - e || a1 > s1 + e)) {
        s0 = Math.min(s0, a0);
        s1 = Math.max(s1, a1);
        grew = true;
      }
    }
  }
  return { s0, s1 };
}

/** Split a room in two across its longer side. */
export function splitRoom(f: Floor, id: string, W: number): Floor {
  const rooms: Room[] = [];
  for (const r of f.rooms) {
    if (r.id !== id) {
      rooms.push(r);
      continue;
    }
    if (r.w >= r.d) {
      const h = r2(r.w / 2);
      rooms.push({ ...r, w: h }, { ...r, id: nid(r.kind), x: r2(r.x + h), w: r2(r.w - h), name: `${r.name} 2` });
    } else {
      const h = r2(r.d / 2);
      rooms.push({ ...r, d: h }, { ...r, id: nid(r.kind), y: r2(r.y + h), d: r2(r.d - h), name: `${r.name} 2` });
    }
  }
  return { ...f, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors };
}

/** Merge a room into the neighbour it shares its longest wall with. */
export function mergeRoom(f: Floor, id: string, W: number): Floor | null {
  const a = f.rooms.find((r) => r.id === id);
  if (!a) return null;
  const e = 0.03;
  const b = f.rooms.find(
    (o) =>
      o !== a &&
      ((Math.abs(o.y - a.y) < e && Math.abs(o.d - a.d) < e && (Math.abs(o.x + o.w - a.x) < e || Math.abs(a.x + a.w - o.x) < e)) ||
        (Math.abs(o.x - a.x) < e && Math.abs(o.w - a.w) < e && (Math.abs(o.y + o.d - a.y) < e || Math.abs(a.y + a.d - o.y) < e))),
  );
  if (!b) return null;
  const m: Room = { ...b, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: r2(Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x)), d: r2(Math.max(a.y + a.d, b.y + b.d) - Math.min(a.y, b.y)) };
  const rooms = f.rooms.filter((r) => r !== a && r !== b).concat(m);
  return { ...f, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors };
}
