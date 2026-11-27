import { autoDoors, KIND_LABEL, type Floor, type Plan, type Room, type RoomKind } from "./plan";

/**
 * CAD exchange. `planToDxf` writes each floor as closed LWPOLYLINE rooms with
 * a TEXT label, one layer per floor (FLOOR_0, FLOOR_1 …), in metres.
 * `dxfToPlan` reads the same shape back — and any DXF whose rooms are closed
 * polylines with a name inside — so an architect's file becomes a 3D model.
 */

const KEYWORDS: [RegExp, RoomKind][] = [
  [/bed|br\b|master/i, "bedroom"],
  [/toilet|wc|bath|t\s*&\s*b|wash/i, "toilet"],
  [/kitchen|kit\b/i, "kitchen"],
  [/dining|din\b/i, "dining"],
  [/living|hall|drawing|lounge/i, "living"],
  [/stair|stc|lift/i, "stair"],
  [/passage|corridor|lobby/i, "passage"],
  [/foyer|entry|porch|sit.?out/i, "foyer"],
  [/park|car|stilt/i, "parking"],
  [/court|open to sky|ots|light well/i, "courtyard"],
  [/pooja|puja|prayer|store/i, "pooja"],
  [/utility|wash area|service/i, "utility"],
  [/shop|office|study/i, "shop"],
  [/terrace/i, "terrace"],
];

export function kindFromName(name: string): RoomKind {
  for (const [re, k] of KEYWORDS) if (re.test(name)) return k;
  return "living";
}

export function planToDxf(plan: Plan): string {
  const L: string[] = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const n = (v: number) => (+v.toFixed(3)).toString();
  plan.floors.forEach((f, i) => {
    // Floors are laid side by side, 3 m apart, like sheets on a drawing.
    const ox = i * (plan.w + 3);
    const layer = `FLOOR_${f.level}`;
    for (const r of f.rooms) {
      L.push("0", "LWPOLYLINE", "8", layer, "90", "4", "70", "1");
      for (const [x, y] of [
        [r.x, r.y],
        [r.x + r.w, r.y],
        [r.x + r.w, r.y + r.d],
        [r.x, r.y + r.d],
      ])
        L.push("10", n(ox + x), "20", n(-y));
      L.push("0", "TEXT", "8", layer, "10", n(ox + r.x + 0.2), "20", n(-(r.y + r.d / 2)), "40", "0.25", "1", r.name);
    }
    L.push("0", "TEXT", "8", layer, "10", n(ox), "20", "1.2", "40", "0.5", "1", f.label);
  });
  L.push("0", "ENDSEC", "0", "EOF");
  return L.join("\n");
}

interface DxfEntity {
  type: string;
  layer?: string;
  vertices?: { x: number; y: number }[];
  shape?: boolean;
  closed?: boolean;
  text?: string;
  startPoint?: { x: number; y: number };
  position?: { x: number; y: number };
}

export async function dxfToPlan(text: string, name = "Imported CAD plan"): Promise<Plan> {
  const { default: DxfParser } = await import("dxf-parser");
  const parsed = new DxfParser().parseSync(text) as { entities: DxfEntity[] } | null;
  if (!parsed) throw new Error("Could not read this DXF file.");
  const polys = parsed.entities.filter((e) => (e.type === "LWPOLYLINE" || e.type === "POLYLINE") && (e.shape || e.closed || (e.vertices?.length ?? 0) >= 4) && (e.vertices?.length ?? 0) >= 4);
  const texts = parsed.entities.filter((e) => e.type === "TEXT" || e.type === "MTEXT");
  if (!polys.length) throw new Error("No closed room outlines (polylines) found in this file.");
  // Units: drawings in millimetres are common; detect by size.
  const allX = polys.flatMap((p) => p.vertices!.map((v) => v.x));
  const span = Math.max(...allX) - Math.min(...allX);
  const k = span > 2000 ? 0.001 : span > 200 ? 0.01 : 1;
  const byLayer = new Map<string, { box: { x0: number; y0: number; x1: number; y1: number }; label?: string }[]>();
  for (const p of polys) {
    const xs = p.vertices!.map((v) => v.x * k),
      ys = p.vertices!.map((v) => v.y * k);
    const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    if (box.x1 - box.x0 < 0.6 || box.y1 - box.y0 < 0.6) continue;
    const layer = p.layer ?? "0";
    if (!byLayer.has(layer)) byLayer.set(layer, []);
    byLayer.get(layer)!.push({ box });
  }
  for (const t of texts) {
    const pt = t.startPoint ?? t.position;
    if (!pt || !t.text) continue;
    const x = pt.x * k,
      y = pt.y * k;
    const label = t.text.replace(/\\P/g, " ").replace(/[{}]|\\[A-Za-z][^;]*;/g, "").trim();
    for (const list of byLayer.values()) {
      // smallest box containing the text
      const hit = list.filter((b) => x >= b.box.x0 && x <= b.box.x1 && y >= b.box.y0 && y <= b.box.y1).sort((a, b) => (a.box.x1 - a.box.x0) * (a.box.y1 - a.box.y0) - (b.box.x1 - b.box.x0) * (b.box.y1 - b.box.y0))[0];
      if (hit && !hit.label) hit.label = label;
    }
  }
  const layers = [...byLayer.keys()].sort();
  const floors: Floor[] = [];
  let W = 0,
    D = 0;
  layers.forEach((layer, i) => {
    let boxes = byLayer.get(layer)!;
    // Drop the outline that contains every other room (outer wall polyline).
    const outer = boxes.find((b) => boxes.every((o) => o === b || (o.box.x0 >= b.box.x0 - 0.01 && o.box.x1 <= b.box.x1 + 0.01 && o.box.y0 >= b.box.y0 - 0.01 && o.box.y1 <= b.box.y1 + 0.01)));
    if (outer && boxes.length > 2) boxes = boxes.filter((b) => b !== outer);
    const x0 = Math.min(...boxes.map((b) => b.box.x0)),
      y1 = Math.max(...boxes.map((b) => b.box.y1));
    const rooms: Room[] = boxes.map((b, j) => {
      const label = b.label ?? `Room ${j + 1}`;
      return { id: `cad-${i}-${j}`, name: label, kind: kindFromName(label), x: +(b.box.x0 - x0).toFixed(2), y: +(y1 - b.box.y1).toFixed(2), w: +(b.box.x1 - b.box.x0).toFixed(2), d: +(b.box.y1 - b.box.y0).toFixed(2) };
    });
    W = Math.max(W, ...rooms.map((r) => r.x + r.w));
    D = Math.max(D, ...rooms.map((r) => r.y + r.d));
    const m = /(\d+)$/.exec(layer);
    const level = m ? +m[1] : i;
    const terrace = rooms.some((r) => r.kind === "terrace");
    const parking = rooms.filter((r) => r.kind === "parking").length > rooms.length / 3;
    floors.push({ level, label: terrace ? "Terrace" : level === 0 ? (parking ? "Stilt" : "Ground") : `Floor ${level}`, use: terrace ? "terrace" : parking ? "parking" : "home", rooms, doors: [] });
  });
  floors.sort((a, b) => a.level - b.level).forEach((f, i) => (f.level = i));
  for (const f of floors) if (f.use === "home") f.doors = autoDoors(f.rooms, W);
  return { id: `cad-${Date.now()}`, name, summary: `${floors.length} floor${floors.length > 1 ? "s" : ""} read from your CAD file`, source: "cad", w: +W.toFixed(2), d: +D.toFixed(2), floors, notes: [] };
}

export { KIND_LABEL };
