// Small-area geodesy helpers. Within ~200 m of a point an equirectangular
// approximation is accurate to centimetres, which is all a plot needs.

export interface LatLng {
  lat: number;
  lng: number;
}

const M_PER_DEG_LAT = 111_320;
const rad = (d: number) => (d * Math.PI) / 180;

export function offset(origin: LatLng, eastM: number, northM: number): LatLng {
  return {
    lat: origin.lat + northM / M_PER_DEG_LAT,
    lng: origin.lng + eastM / (M_PER_DEG_LAT * Math.cos(rad(origin.lat))),
  };
}

/** Unit vectors in metres (east, north) for a bearing measured clockwise from north. */
export function axes(bearingDeg: number) {
  const b = rad(bearingDeg);
  return {
    fwd: { e: Math.sin(b), n: Math.cos(b) },
    right: { e: Math.cos(b), n: -Math.sin(b) },
  };
}

/** A point in plot-local metres: x to the right of the frontage, y towards the road. */
export function local(origin: LatLng, bearingDeg: number, x: number, y: number): LatLng {
  const { fwd, right } = axes(bearingDeg);
  return offset(origin, right.e * x + fwd.e * y, right.n * x + fwd.n * y);
}

export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371.0088;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Shortest distance (km) from a point to a polyline, using a local flat projection. */
export function distanceToPolylineKm(p: LatLng, line: LatLng[]): number {
  const kx = (M_PER_DEG_LAT * Math.cos(rad(p.lat))) / 1000;
  const ky = M_PER_DEG_LAT / 1000;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i].lng - p.lng) * kx, ay = (line[i].lat - p.lat) * ky;
    const bx = (line[i + 1].lng - p.lng) * kx, by = (line[i + 1].lat - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}

export const SQFT_PER_M2 = 10.7639;

/** Civil aerodromes in Tamil Nadu (reference points, approximate to ~100 m). */
export const AERODROMES: { code: string; name: string; at: LatLng }[] = [
  { code: "MAA", name: "Chennai International", at: { lat: 12.9941, lng: 80.1709 } },
  { code: "CJB", name: "Coimbatore", at: { lat: 11.03, lng: 77.0434 } },
  { code: "IXM", name: "Madurai", at: { lat: 9.8345, lng: 78.0934 } },
  { code: "TRZ", name: "Tiruchirappalli", at: { lat: 10.7654, lng: 78.7097 } },
  { code: "TCR", name: "Thoothukudi", at: { lat: 8.7242, lng: 78.0258 } },
  { code: "SXV", name: "Salem", at: { lat: 11.7833, lng: 78.0656 } },
];

/**
 * Approximate Bay of Bengal shoreline from Pulicat to Mahabalipuram, traced at
 * ~5 km spacing. Good to a few hundred metres: enough to flag "check the CZMP
 * map", never enough to decide a CRZ case.
 */
export const COAST_CHENNAI: LatLng[] = [
  { lat: 13.42, lng: 80.318 },
  { lat: 13.3, lng: 80.338 },
  { lat: 13.2, lng: 80.326 },
  { lat: 13.13, lng: 80.303 },
  { lat: 13.09, lng: 80.296 },
  { lat: 13.05, lng: 80.2835 },
  { lat: 13.0, lng: 80.2735 },
  { lat: 12.96, lng: 80.2605 },
  { lat: 12.9, lng: 80.2525 },
  { lat: 12.84, lng: 80.2475 },
  { lat: 12.78, lng: 80.2425 },
  { lat: 12.72, lng: 80.2265 },
  { lat: 12.62, lng: 80.196 },
];

export function nearestAerodrome(p: LatLng) {
  return AERODROMES.map((a) => ({ ...a, km: haversineKm(p, a.at) })).sort((a, b) => a.km - b.km)[0];
}
