import { local, type LatLng } from "./geo";

/**
 * Site intelligence from OpenStreetMap: building footprints and the street
 * network around a point. Google's photoreal tiles in India are imagery on
 * terrain (no building heights), so footprints and roads come from OSM and
 * heights are estimated unless OSM records them — and labelled as such.
 */

export interface OsmBuilding {
  id: number;
  ring: LatLng[];
  kind: string;
  levels?: number;
  heightM?: number;
}

export interface OsmRoad {
  id: number;
  line: LatLng[];
  kind: string;
  name?: string;
  lanes?: number;
  widthM?: number;
}

export interface OsmGreen {
  id: number;
  ring: LatLng[];
  kind: string; // park, garden, playground, pitch, grass, water, wood …
}

export interface OsmData {
  buildings: OsmBuilding[];
  roads: OsmRoad[];
  greens?: OsmGreen[];
  trees?: LatLng[];
}

type Way = { type: string; id: number; lat?: number; lon?: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };

const num = (s?: string) => {
  if (!s) return undefined;
  const n = parseFloat(s.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function parseOverpass(j: { elements?: Way[] }): OsmData {
  const buildings: OsmBuilding[] = [];
  const roads: OsmRoad[] = [];
  const greens: OsmGreen[] = [];
  const trees: LatLng[] = [];
  for (const e of j.elements ?? []) {
    const t = e.tags ?? {};
    if (e.type === "node") {
      if (t.natural === "tree" && e.lat !== undefined && e.lon !== undefined) trees.push({ lat: e.lat, lng: e.lon });
      continue;
    }
    if (e.type !== "way" || !e.geometry?.length) continue;
    const pts = e.geometry.map((g) => ({ lat: g.lat, lng: g.lon }));
    if (t.building && pts.length >= 4) buildings.push({ id: e.id, ring: pts, kind: t.building, levels: num(t["building:levels"]), heightM: num(t.height) });
    else if (t.highway && pts.length >= 2) roads.push({ id: e.id, line: pts, kind: t.highway, name: t.name, lanes: num(t.lanes), widthM: num(t.width) });
    else if ((t.leisure || t.landuse || t.natural) && pts.length >= 4) greens.push({ id: e.id, ring: pts, kind: t.leisure ?? t.natural ?? t.landuse });
  }
  return { buildings, roads, greens, trees };
}

// ── local metric frame ──
const M = 111_320;
export function toXY(o: LatLng, p: LatLng) {
  return { x: (p.lng - o.lng) * M * Math.cos((o.lat * Math.PI) / 180), y: (p.lat - o.lat) * M };
}

function inside(pt: { x: number; y: number }, poly: { x: number; y: number }[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

function area(poly: { x: number; y: number }[]) {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x + poly[i].x) * (poly[j].y - poly[i].y);
  return Math.abs(s / 2);
}

function nearestOnSeg(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  const q = { x: a.x + t * dx, y: a.y + t * dy };
  return { q, d: Math.hypot(p.x - q.x, p.y - q.y) };
}

/** Typical carriageway width by OSM road class, used only when OSM has no width or lanes. */
export const ROAD_DEFAULT_M: Record<string, number> = {
  motorway: 24,
  trunk: 18,
  primary: 18,
  secondary: 12,
  tertiary: 9,
  unclassified: 7.2,
  residential: 7.2,
  living_street: 6,
  service: 4.5,
  track: 3.5,
};

const STREETS = new Set(Object.keys(ROAD_DEFAULT_M));
export const LEVEL_M = 3.2;

export function roadWidth(r: OsmRoad): { m: number; source: "osm width" | "osm lanes" | "class default" } {
  if (r.widthM) return { m: r.widthM, source: "osm width" };
  if (r.lanes) return { m: Math.max(5, r.lanes * 3.5 + 1.5), source: "osm lanes" };
  return { m: ROAD_DEFAULT_M[r.kind] ?? 6, source: "class default" };
}

export function buildingHeight(b: OsmBuilding, areaM2: number): { m: number; levels: number; source: "osm height" | "osm levels" | "estimate" } {
  if (b.heightM) return { m: b.heightM, levels: Math.max(1, Math.round(b.heightM / LEVEL_M)), source: "osm height" };
  if (b.levels) return { m: b.levels * LEVEL_M + 0.5, levels: b.levels, source: "osm levels" };
  // Deterministic estimate: apartments and big footprints are taller; a stable
  // jitter from the way id keeps the street from looking like a flat cut-out.
  const base = b.kind === "apartments" ? 4 : areaM2 > 450 ? 3 : areaM2 > 140 ? 2 : 1;
  const jitter = b.id % 5 === 0 ? 1 : 0;
  const lv = Math.min(6, base + jitter);
  return { m: lv * LEVEL_M + 0.5, levels: lv, source: "estimate" };
}

export interface Neighbour {
  id: number;
  ring: LatLng[];
  heightM: number;
  levels: number;
  source: "osm height" | "osm levels" | "estimate";
  areaM2: number;
  distM: number;
  onPlot: boolean;
}

export interface SiteRead {
  road: { name?: string; kind: string; widthM: number; widthSource: string; bearing: number; distM: number } | null;
  plot: { at: LatLng; bearing: number; widthM: number; depthM: number; fromFootprint: boolean };
  onPlot: Neighbour | null;
  neighbours: Neighbour[];
  sides: { left: number; right: number; rear: number }; // tallest estimated neighbour on each side (m)
  skyline: { medianM: number; maxM: number; count: number; estimatedShare: number; builtShare: number };
}

/**
 * Read the site around a tapped point: which footprint the plot is, which
 * street it fronts, how wide that street is, and what stands around it.
 */
export function readSite(at: LatLng, d: OsmData, fallback: { widthM: number; depthM: number }): SiteRead {
  const nb: Neighbour[] = d.buildings.map((b) => {
    const poly = b.ring.map((p) => toXY(at, p));
    const a = area(poly);
    const h = buildingHeight(b, a);
    const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 });
    return { id: b.id, ring: b.ring, heightM: h.m, levels: h.levels, source: h.source, areaM2: a, distM: Math.hypot(c.x, c.y), onPlot: inside({ x: 0, y: 0 }, poly) };
  });
  const onPlot = nb.find((n) => n.onPlot) ?? null;

  // Nearest street (ignoring footways etc.)
  let best: { r: OsmRoad; q: { x: number; y: number }; d: number; seg: [{ x: number; y: number }, { x: number; y: number }] } | null = null;
  for (const r of d.roads) {
    if (!STREETS.has(r.kind)) continue;
    const pts = r.line.map((p) => toXY(at, p));
    for (let i = 0; i < pts.length - 1; i++) {
      const n = nearestOnSeg({ x: 0, y: 0 }, pts[i], pts[i + 1]);
      if (!best || n.d < best.d) best = { r, q: n.q, d: n.d, seg: [pts[i], pts[i + 1]] };
    }
  }
  let road: SiteRead["road"] = null;
  let bearing = 0;
  if (best) {
    const w = roadWidth(best.r);
    bearing = ((Math.atan2(best.q.x, best.q.y) * 180) / Math.PI + 360) % 360;
    if (best.d < 0.5) {
      // tapped on the road itself: face perpendicular to the segment
      const sx = best.seg[1].x - best.seg[0].x, sy = best.seg[1].y - best.seg[0].y;
      bearing = ((Math.atan2(-sy, sx) * 180) / Math.PI + 360) % 360;
    }
    road = { name: best.r.name, kind: best.r.kind, widthM: +w.m.toFixed(1), widthSource: w.source, bearing, distM: +best.d.toFixed(1) };
  }

  // Plot: from the tapped footprint if there is one, measured in the road-aligned frame
  let plot: SiteRead["plot"];
  const rad = (bearing * Math.PI) / 180;
  const fwd = { x: Math.sin(rad), y: Math.cos(rad) };
  const right = { x: Math.cos(rad), y: -Math.sin(rad) };
  if (onPlot && road) {
    const pts = onPlot.ring.map((p) => toXY(at, p));
    const xs = pts.map((p) => p.x * right.x + p.y * right.y);
    const ys = pts.map((p) => p.x * fwd.x + p.y * fwd.y);
    const x0 = Math.min(...xs) - 0.6, x1 = Math.max(...xs) + 0.6;
    const rear = Math.min(...ys) - 0.8;
    const roadEdge = Math.max(Math.max(...ys) + 1.0, road.distM - road.widthM / 2);
    const widthM = Math.min(30, Math.max(5, x1 - x0));
    const depthM = Math.min(40, Math.max(8, roadEdge - rear));
    const cx = (x0 + x1) / 2, cy = (rear + roadEdge) / 2;
    plot = { at: local(at, bearing, cx, cy), bearing, widthM: +widthM.toFixed(1), depthM: +depthM.toFixed(1), fromFootprint: true };
  } else {
    const shift = road ? Math.max(0, road.distM - road.widthM / 2) - fallback.depthM / 2 : 0;
    plot = { at: local(at, bearing, 0, shift), bearing, widthM: fallback.widthM, depthM: fallback.depthM, fromFootprint: false };
  }

  // Sides: tallest neighbour whose centroid falls in each sector around the plot
  const sides = { left: 0, right: 0, rear: 0 };
  for (const n of nb) {
    if (n.onPlot || n.distM > 30) continue;
    const pts = n.ring.map((p) => toXY(plot.at, p));
    const c = pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, y: s.y + p.y / pts.length }), { x: 0, y: 0 });
    const lx = c.x * right.x + c.y * right.y, ly = c.x * fwd.x + c.y * fwd.y;
    if (ly < -plot.depthM / 2 && Math.abs(lx) < plot.widthM) sides.rear = Math.max(sides.rear, n.heightM);
    else if (Math.abs(ly) <= plot.depthM / 2 + 2) {
      if (lx > 0) sides.left = Math.max(sides.left, n.heightM);
      else sides.right = Math.max(sides.right, n.heightM);
    }
  }

  const near = nb.filter((n) => n.distM <= 120 && !n.onPlot);
  const hs = near.map((n) => n.heightM).sort((a, b) => a - b);
  const builtArea = near.reduce((s, n) => s + n.areaM2, 0);
  return {
    road,
    plot,
    onPlot,
    neighbours: nb,
    sides,
    skyline: {
      medianM: hs.length ? hs[Math.floor(hs.length / 2)] : 0,
      maxM: hs.length ? hs[hs.length - 1] : 0,
      count: near.length,
      estimatedShare: near.length ? near.filter((n) => n.source === "estimate").length / near.length : 0,
      builtShare: Math.min(1, builtArea / (Math.PI * 120 * 120)),
    },
  };
}
