import { autoDoors, KIND_LABEL, mergeRoom, moveWall, splitRoom, wallSpan, type Floor, type Plan, type Room, type RoomKind } from "./plan";

/**
 * Targeted edits to the drawn plan, by room name: what a person says to an architect
 * ("make bedroom 1 wider", "swap the kitchen and dining", "bedroom 2 to 4.2 x 4.6").
 * Used by the AI guide's actions and by plain-word parsing when the AI is off.
 */
export type RoomOp = "resize" | "grow" | "shrink" | "rename" | "swap" | "split" | "merge" | "add";
export interface RoomEdit {
  type: "room";
  op: RoomOp;
  room: string;
  floor?: number;
  width?: number;
  depth?: number;
  by?: number;
  name?: string;
  kind?: string;
  with?: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b(the|room|my)\b/g, " ")
    .replace(/attached toilet|bathroom|washroom|bath/g, "toilet")
    .replace(/hall\b|drawing/g, "living")
    .replace(/master bedroom/g, "bedroom 1")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Best room on a floor for a spoken name: exact, then containment, then by kind. */
export function findRoom(f: Floor, name: string): Room | null {
  const n = norm(name);
  if (!n) return null;
  const rooms = f.rooms.filter((r) => r.kind !== "terrace");
  return (
    rooms.find((r) => norm(r.name) === n) ??
    rooms.find((r) => norm(r.name).startsWith(n) || n.startsWith(norm(r.name))) ??
    rooms.find((r) => norm(r.name).includes(n)) ??
    rooms.find((r) => n.includes(r.kind) || norm(KIND_LABEL[r.kind]) === n) ??
    null
  );
}

/** Move one wall of a room so it measures `w` × `d`. Prefers an inner wall; outer walls stay. */
export function setRoomSize(f: Floor, id: string, w: number | undefined, d: number | undefined, W: number, D: number): Floor | null {
  let cur: Floor = f;
  const step = (axis: "x" | "y", want: number) => {
    const r = cur.rooms.find((x) => x.id === id)!;
    const have = axis === "x" ? r.w : r.d;
    const delta = Math.round((want - have) * 100) / 100;
    if (Math.abs(delta) < 0.01) return true;
    const far = axis === "x" ? r.x + r.w : r.y + r.d;
    const near = axis === "x" ? r.x : r.y;
    const limit = axis === "x" ? W : D;
    // grow/shrink through the far wall (+delta) or, failing that, the near wall (-delta)
    for (const [v, dl] of [
      [far, delta],
      [near, -delta],
    ] as const) {
      if (v < 0.03 || Math.abs(v - limit) < 0.03) continue;
      const sp = wallSpan(cur, axis, v, r);
      const next = moveWall(cur, axis, v, sp.s0, sp.s1, dl, W, D);
      if (next) {
        cur = next;
        return true;
      }
    }
    return false;
  };
  const okW = w === undefined || step("x", w);
  const okD = d === undefined || step("y", d);
  return okW && okD && cur !== f ? cur : null;
}

/**
 * Like setRoomSize, but when the exact size does not fit, goes as far toward it as the
 * neighbours allow (to 5 cm). Returns the floor and the size reached, or null if no change fits.
 */
export function fitRoomSize(f: Floor, id: string, w: number | undefined, d: number | undefined, W: number, D: number): { floor: Floor; w: number; d: number; exact: boolean } | null {
  const r = f.rooms.find((x) => x.id === id);
  if (!r) return null;
  const exact = setRoomSize(f, id, w, d, W, D);
  const done = (fl: Floor, ex: boolean) => {
    const n = fl.rooms.find((x) => x.id === id)!;
    return { floor: fl, w: n.w, d: n.d, exact: ex };
  };
  if (exact) return done(exact, true);
  // one axis at a time, binary search on the fraction of the change that fits
  let cur = f;
  for (const axis of ["x", "y"] as const) {
    const want = axis === "x" ? w : d;
    if (want === undefined) continue;
    const have = axis === "x" ? r.w : r.d;
    let lo = 0,
      hi = 1,
      best: Floor | null = null;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) / 2;
      const v = Math.round((have + (want - have) * mid) * 20) / 20;
      const t = setRoomSize(cur, id, axis === "x" ? v : undefined, axis === "y" ? v : undefined, W, D);
      if (t) {
        best = t;
        lo = mid;
      } else hi = mid;
    }
    if (best) cur = best;
  }
  return cur === f ? null : done(cur, false);
}

/** Swap what two rooms are (name and use); the walls stay where they are. */
export function swapRooms(f: Floor, a: string, b: string, W: number): Floor | null {
  const A = f.rooms.find((r) => r.id === a),
    B = f.rooms.find((r) => r.id === b);
  if (!A || !B || A === B) return null;
  const rooms = f.rooms.map((r) => (r.id === a ? { ...r, name: B.name, kind: B.kind } : r.id === b ? { ...r, name: A.name, kind: A.kind } : r));
  return { ...f, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors };
}

const KINDS = Object.keys(KIND_LABEL) as RoomKind[];

/** Words people use for a room type → our kinds (study/store become a utility-type room with their own name). */
export function kindOf(word: string | undefined): RoomKind | null {
  const w = norm(word ?? "").replace(/\s*\d+$/, "");
  if (!w) return null;
  if (/pooja|puja|prayer|mandir/.test(w)) return "pooja";
  if (/study|store|office|utility|wash area|laundry/.test(w)) return "utility";
  if (/toilet|wc/.test(w)) return "toilet";
  return KINDS.find((k) => k === w || norm(KIND_LABEL[k]) === w) ?? null;
}

/**
 * Carve a new room of `kind` out of an existing one (the existing room keeps the larger share
 * when it is a main room). Returns the new floor and the new room's id.
 */
export function addRoom(f: Floor, id: string, kind: RoomKind, W: number, name?: string): { floor: Floor; id: string } | null {
  const host = f.rooms.find((r) => r.id === id);
  if (!host || host.kind === "stair" || host.kind === "terrace" || Math.max(host.w, host.d) < 1.8) return null;
  const before = new Set(f.rooms.map((r) => r.id));
  const split = splitRoom(f, id, W);
  const half = split.rooms.find((r) => !before.has(r.id));
  if (!half) return null;
  // Small rooms take a slim slice along the far end, not half of the host.
  const SLICE: Partial<Record<RoomKind, number>> = { pooja: 1.4, toilet: 1.5, utility: 1.5, passage: 1.0, foyer: 1.8, stair: 2.4 };
  const want = SLICE[kind];
  const long = host.w >= host.d ? "w" : "d";
  const span = host[long];
  const cut = want && span - want >= 1.8 ? Math.round(want * 100) / 100 : null;
  const fresh: Room = cut
    ? long === "w"
      ? { ...half, x: Math.round((host.x + host.w - cut) * 100) / 100, w: cut }
      : { ...half, y: Math.round((host.y + host.d - cut) * 100) / 100, d: cut }
    : half;
  if (cut) {
    split.rooms = split.rooms.map((r) => (r.id === host.id ? (long === "w" ? { ...r, w: Math.round((host.w - cut) * 100) / 100 } : { ...r, d: Math.round((host.d - cut) * 100) / 100 }) : r.id === half.id ? fresh : r));
  }
  const n = f.rooms.filter((r) => r.kind === kind).length + 1;
  const label = name?.trim() || (kind === "bedroom" ? `Bedroom ${n}` : n > 1 ? `${KIND_LABEL[kind]} ${n}` : KIND_LABEL[kind]);
  const rooms = split.rooms.map((r) => (r.id === host.id ? { ...r, name: host.name } : r.id === fresh.id ? { ...r, kind, name: label } : r));
  return { floor: { ...split, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors }, id: fresh.id };
}

/**
 * Apply one edit to the plan. Looks on `preferFloor` first, then every home floor.
 * Returns the changed floor, or a short reason it could not be done.
 */
export function applyRoomEdit(plan: Plan, e: RoomEdit, preferFloor?: number): { level: number; floor: Floor; did: string } | { error: string } {
  const floors = [...plan.floors].sort((x, y) => (x.level === (e.floor ?? preferFloor) ? -1 : y.level === (e.floor ?? preferFloor) ? 1 : x.level - y.level));
  for (const f of floors) {
    if (e.floor !== undefined && f.level !== e.floor) continue;
    const r = findRoom(f, e.room);
    if (!r) continue;
    const W = plan.w,
      D = plan.d;
    let out: Floor | null = null;
    let did = "";
    switch (e.op) {
      case "resize": {
        const w = e.width && e.width > 0.9 ? e.width : undefined;
        const d = e.depth && e.depth > 0.9 ? e.depth : undefined;
        const fit = fitRoomSize(f, r.id, w, d, W, D);
        out = fit?.floor ?? null;
        if (fit) did = `${r.name} to ${fit.w.toFixed(2)} × ${fit.d.toFixed(2)} m${fit.exact ? "" : " (as far as the neighbouring rooms allow)"}`;
        break;
      }
      case "grow":
      case "shrink": {
        const by = (e.op === "grow" ? 1 : -1) * Math.min(2, Math.abs(e.by ?? 0.5));
        // widen the shorter side first: that is what makes a room feel bigger
        const tries: [number | undefined, number | undefined][] = r.w <= r.d ? [[r.w + by, undefined], [undefined, r.d + by]] : [[undefined, r.d + by], [r.w + by, undefined]];
        for (const [w, d] of tries) {
          const fit = fitRoomSize(f, r.id, w, d, W, D);
          if (fit) {
            out = fit.floor;
            did = `${r.name} ${e.op === "grow" ? "bigger" : "smaller"}: now ${fit.w.toFixed(2)} × ${fit.d.toFixed(2)} m`;
            break;
          }
        }
        break;
      }
      case "rename": {
        const kind = KINDS.find((k) => k === e.kind || norm(KIND_LABEL[k]) === norm(e.kind ?? ""));
        if (!e.name && !kind) return { error: "Say the new name or use for the room." };
        const rooms = f.rooms.map((x) => (x.id === r.id ? { ...x, name: e.name?.trim() || (kind ? KIND_LABEL[kind] : x.name), kind: kind ?? x.kind } : x));
        out = { ...f, rooms, doors: f.use === "home" ? autoDoors(rooms, W) : f.doors };
        did = `${r.name} is now ${e.name ?? KIND_LABEL[kind!]}`;
        break;
      }
      case "swap": {
        const o = e.with ? findRoom(f, e.with) : null;
        if (!o) return { error: `Could not find "${e.with ?? ""}" on the ${f.label.toLowerCase()} floor.` };
        out = swapRooms(f, r.id, o.id, W);
        did = `swapped ${r.name} and ${o.name}`;
        break;
      }
      case "split":
        out = splitRoom(f, r.id, W);
        did = `split ${r.name} in two`;
        break;
      case "merge":
        out = mergeRoom(f, r.id, W);
        did = `merged ${r.name} into its neighbour`;
        break;
      case "add": {
        const kind = kindOf(e.kind ?? e.name);
        if (!kind) return { error: "Say what kind of room to add (pooja, toilet, utility, bedroom…)." };
        const a = addRoom(f, r.id, kind, W, e.name);
        if (!a) return { error: `${r.name} is too small to take another room.` };
        out = a.floor;
        did = `added ${a.floor.rooms.find((x) => x.id === a.id)!.name} inside ${r.name}`;
        break;
      }
    }
    if (!out) return { error: `Could not ${e.op} ${r.name}: a neighbouring room would get narrower than 0.9 m, or it sits on an outer wall.` };
    return { level: f.level, floor: out, did };
  }
  return { error: `No room called "${e.room}" in this plan.` };
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, half: 0.5 };
const num = (s: string) => NUM[s] ?? Number(s);

/** Plain words → a room edit, for when the AI is off or replies without one. */
export function parseRoomEdit(text: string): RoomEdit | null {
  const t = text.toLowerCase().replace(/metres?|meters?|\bm\b/g, "m").trim();
  let m = t.match(/(?:add|put|make space for|carve out) (?:a |an |one )?(?:new )?(.+?)(?: room)? (?:in|inside|into|from|next to|beside|off) (?:the )?(.+?)$/);
  if (m && kindOf(m[1])) return { type: "room", op: "add", room: m[2], kind: m[1], name: /study|store|office/.test(m[1]) ? m[1].replace(/\b\w/g, (c) => c.toUpperCase()) : undefined };
  m = t.match(/swap (?:the )?(.+?) (?:and|with) (?:the )?(.+?)$/);
  if (m) return { type: "room", op: "swap", room: m[1], with: m[2] };
  m = t.match(/(?:make |set )?(?:the )?(.+?) (?:to |= ?|into )?(\d+(?:\.\d+)?) ?m? ?(?:x|by|×) ?(\d+(?:\.\d+)?)/);
  if (m && !/\bbhk\b/.test(t)) return { type: "room", op: "resize", room: m[1].replace(/^(make|set|resize)\s+/, ""), width: Number(m[2]), depth: Number(m[3]) };
  m = t.match(/(?:make )?(?:the )?(.+?) (bigger|larger|wider|deeper|longer|smaller|narrower|shorter)(?: by (\d+(?:\.\d+)?|half|one|two) ?m?)?/);
  if (m && !/\b(plot|building|house|floor)\b/.test(m[1])) return { type: "room", op: /bigger|larger|wider|deeper|longer/.test(m[2]) ? "grow" : "shrink", room: m[1], by: m[3] ? num(m[3]) : 0.5 };
  m = t.match(/rename (?:the )?(.+?) (?:to|as) (.+)$/) ?? t.match(/(?:turn|convert|make) (?:the )?(.+?) (?:into|a|an) (?:a |an )?(pooja|study|utility|store|bedroom|toilet|kitchen|dining|living|shop|foyer)(?: room)?$/);
  if (m) return { type: "room", op: "rename", room: m[1], name: m[2].replace(/\b\w/g, (c) => c.toUpperCase()), kind: m[2] === "study" || m[2] === "store" ? undefined : m[2] };
  m = t.match(/split (?:the )?(.+)$/);
  if (m) return { type: "room", op: "split", room: m[1] };
  m = t.match(/(?:merge|remove|delete) (?:the )?(.+?)(?: (?:into|with) .+)?$/);
  if (m) return { type: "room", op: "merge", room: m[1] };
  return null;
}
