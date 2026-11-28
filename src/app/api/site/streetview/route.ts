import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mapsFetch, mapsKey } from "@/lib/maps-server";

/**
 * Street View photo of the plot's frontage, looking from the nearest road
 * panorama towards the plot. Cached on disk so each view is paid for once.
 * GET ?lat&lng (plot) &plat&plng (panorama position, from /api/site/env)
 */
const DIR = path.join(process.env.VERCEL ? os.tmpdir() : process.cwd(), ".osm-cache", "sv");

export async function GET(req: Request) {
  const u = new URL(req.url);
  const n = (k: string) => Number(u.searchParams.get(k));
  const [lat, lng, plat, plng] = [n("lat"), n("lng"), n("plat"), n("plng")];
  if (![lat, lng, plat, plng].every(Number.isFinite) || !mapsKey()) return new Response("Bad request", { status: 400 });
  // heading from the panorama to the plot
  const y = Math.sin(((lng - plng) * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180);
  const x = Math.cos((plat * Math.PI) / 180) * Math.sin((lat * Math.PI) / 180) - Math.sin((plat * Math.PI) / 180) * Math.cos((lat * Math.PI) / 180) * Math.cos(((lng - plng) * Math.PI) / 180);
  const heading = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  const file = path.join(DIR, `${plat.toFixed(5)}_${plng.toFixed(5)}_${Math.round(heading)}.jpg`);
  try {
    return new Response(new Uint8Array(fs.readFileSync(file)), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
  } catch {
    /* not cached */
  }
  const r = await mapsFetch("site-streetview", "streetview-static", `https://maps.googleapis.com/maps/api/streetview?size=640x400&location=${plat},${plng}&heading=${heading.toFixed(0)}&pitch=8&fov=80&source=outdoor&key=${mapsKey()}`);
  if (!r.ok) return new Response("No Street View here", { status: 404 });
  const buf = Buffer.from(await r.arrayBuffer());
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(file, buf);
  } catch {
    /* read-only */
  }
  return new Response(new Uint8Array(buf), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
}
