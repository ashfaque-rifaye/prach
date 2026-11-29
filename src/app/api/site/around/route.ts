import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mapsFetch, mapsKey } from "@/lib/maps-server";

/**
 * Street View panoramas around the plot, for the "Around the plot" gallery.
 * Looks up panoramas at points on two rings (40 m and 90 m) with the free
 * Street View metadata API, keeps up to 6 that are at least 20 m apart, and
 * returns where each one stands. The photos themselves come from
 * /api/site/streetview (paid once each, then cached). Cached per ~11 m cell.
 * GET ?lat&lng
 */
const DIR = path.join(process.env.VERCEL ? os.tmpdir() : process.cwd(), ".osm-cache", "around");
const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

function move(lat: number, lng: number, bearing: number, m: number) {
  const b = rad(bearing);
  return { lat: lat + ((m * Math.cos(b)) / R) * (180 / Math.PI), lng: lng + ((m * Math.sin(b)) / (R * Math.cos(rad(lat)))) * (180 / Math.PI) };
}
function dist(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2));
  const y = rad(b.lat - a.lat);
  return Math.hypot(x, y) * R;
}
function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export async function GET(req: Request) {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat")),
    lng = Number(u.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !mapsKey()) return Response.json({ error: "lat,lng and a Maps key are needed" }, { status: 400 });
  const file = path.join(DIR, `${lat.toFixed(4)}_${lng.toFixed(4)}.v2.json`);
  try {
    return Response.json(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    /* not cached */
  }
  const probes = [
    { lat, lng },
    ...[0, 60, 120, 180, 240, 300].map((b) => move(lat, lng, b, 40)),
    ...[30, 90, 150, 210, 270, 330].map((b) => move(lat, lng, b, 90)),
  ];
  const found = await Promise.all(
    probes.map((p) =>
      mapsFetch("site-around", "streetview-meta", `https://maps.googleapis.com/maps/api/streetview/metadata?location=${p.lat},${p.lng}&radius=35&source=outdoor&key=${mapsKey()}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ status: string; pano_id?: string; date?: string; copyright?: string; location?: { lat: number; lng: number } }>) : null))
        .catch(() => null),
    ),
  );
  const views: { plat: number; plng: number; date: string | null; distM: number; side: string }[] = [];
  for (const f of found) {
    // Google's own street panoramas only: user uploads are often indoors or mislocated.
    if (f?.status !== "OK" || !f.location || !/google/i.test(f.copyright ?? "")) continue;
    const at = f.location;
    if (views.some((v) => dist({ lat: v.plat, lng: v.plng }, at) < 20)) continue;
    const d = dist({ lat, lng }, at);
    views.push({ plat: at.lat, plng: at.lng, date: f.date ?? null, distM: Math.round(d), side: COMPASS[Math.round(bearing({ lat, lng }, at) / 45) % 8] });
    if (views.length >= 6) break;
  }
  views.sort((a, b) => a.distM - b.distM);
  const out = { views };
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(out));
  } catch {
    /* read-only */
  }
  return Response.json(out);
}
