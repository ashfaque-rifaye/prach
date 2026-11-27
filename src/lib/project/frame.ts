import { axes, local, offset, SQFT_PER_M2, type LatLng } from "../site/geo";

/**
 * The plot, framed on the map. Four corners in a fixed order — front-left,
 * front-right, rear-right, rear-left — as seen standing on the road and
 * looking into the plot. "Front" is the edge on the road.
 */
export interface PlotFrame {
  corners: [LatLng, LatLng, LatLng, LatLng];
  /** Survey / patta details the customer confirms. */
  surveyNo: string;
  pattaNo: string;
  confirmed: boolean;
}

export interface FrameMeasure {
  /** Length of each edge: front, right side, rear, left side (m). */
  sides: { front: number; right: number; rear: number; left: number };
  areaM2: number;
  areaSqft: number;
  grounds: number; // Chennai: 1 ground = 2,400 sq ft
  cents: number; // 1 cent = 435.6 sq ft
  /** Effective rectangle the planner works with. */
  widthM: number;
  depthM: number;
  /** Bearing from the plot towards the road, degrees clockwise from north. */
  bearing: number;
  centre: LatLng;
  /** Corners in plot metres: u from the left boundary, v from the road edge. */
  uv: { u: number; v: number }[];
  /** How far the four corners are from a true rectangle (m). */
  skewM: number;
}

const M = 111_320;
const toEN = (o: LatLng, p: LatLng) => ({ e: (p.lng - o.lng) * M * Math.cos((o.lat * Math.PI) / 180), n: (p.lat - o.lat) * M });

export function frameFromRect(centre: LatLng, bearing: number, widthM: number, depthM: number): PlotFrame["corners"] {
  // local(): x is the plot's right-hand axis when facing the road, which is the
  // left side when standing on the road looking in.
  return [
    local(centre, bearing, widthM / 2, depthM / 2),
    local(centre, bearing, -widthM / 2, depthM / 2),
    local(centre, bearing, -widthM / 2, -depthM / 2),
    local(centre, bearing, widthM / 2, -depthM / 2),
  ];
}

export function measureFrame(c: PlotFrame["corners"]): FrameMeasure {
  const centre = { lat: c.reduce((s, p) => s + p.lat, 0) / 4, lng: c.reduce((s, p) => s + p.lng, 0) / 4 };
  const en = c.map((p) => toEN(centre, p));
  const len = (a: number, b: number) => Math.hypot(en[a].e - en[b].e, en[a].n - en[b].n);
  const sides = { front: len(0, 1), right: len(1, 2), rear: len(2, 3), left: len(3, 0) };
  let s = 0;
  for (let i = 0, j = 3; i < 4; j = i++) s += (en[j].e + en[i].e) * (en[j].n - en[i].n);
  const areaM2 = Math.abs(s / 2);
  // Road direction: from the rear-edge midpoint to the front-edge midpoint.
  const fm = { e: (en[0].e + en[1].e) / 2, n: (en[0].n + en[1].n) / 2 };
  const rm = { e: (en[2].e + en[3].e) / 2, n: (en[2].n + en[3].n) / 2 };
  const bearing = ((Math.atan2(fm.e - rm.e, fm.n - rm.n) * 180) / Math.PI + 360) % 360;
  const widthM = (sides.front + sides.rear) / 2;
  const depthM = (sides.left + sides.right) / 2;
  const { fwd, right } = axes(bearing);
  // u from the left boundary (local +x side), v from the road edge.
  const uv = en.map((p) => {
    const x = p.e * right.e + p.n * right.n;
    const y = p.e * fwd.e + p.n * fwd.n;
    return { u: +(widthM / 2 - x).toFixed(3), v: +(depthM / 2 - y).toFixed(3) };
  });
  const ideal = [
    { u: 0, v: 0 },
    { u: widthM, v: 0 },
    { u: widthM, v: depthM },
    { u: 0, v: depthM },
  ];
  const skewM = Math.max(...uv.map((p, i) => Math.hypot(p.u - ideal[i].u, p.v - ideal[i].v)));
  const areaSqft = areaM2 * SQFT_PER_M2;
  return { sides, areaM2, areaSqft, grounds: areaSqft / 2400, cents: areaSqft / 435.6, widthM, depthM, bearing, centre, uv, skewM };
}

/** Plot-frame metres (u from left boundary, v from road edge) to a map point. */
export function uvToLatLng(m: FrameMeasure, u: number, v: number): LatLng {
  return local(m.centre, m.bearing, m.widthM / 2 - u, m.depthM / 2 - v);
}

/** Map point to plot-frame metres. */
export function latLngToUV(m: FrameMeasure, p: LatLng) {
  const en = toEN(m.centre, p);
  const { fwd, right } = axes(m.bearing);
  const x = en.e * right.e + en.n * right.n;
  const y = en.e * fwd.e + en.n * fwd.n;
  return { u: m.widthM / 2 - x, v: m.depthM / 2 - y };
}

export const fmtSqft = (sqft: number) => `${Math.round(sqft).toLocaleString("en-IN")} sq ft`;
export const fmtM = (m: number, d = 2) => `${(+m.toFixed(d)).toString()} m`;
export { offset };
