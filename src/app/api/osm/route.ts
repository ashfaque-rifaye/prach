import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Building footprints and streets around a point from OpenStreetMap (Overpass).
 * Public Overpass servers are often busy, so this tries mirrors in turn and
 * caches answers per ~10 m cell. Data © OpenStreetMap contributors (ODbL).
 */

const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
// Disk cache (/tmp on serverless, .osm-cache locally) so a revisited plot loads instantly.
const DIR = path.join(process.env.VERCEL ? os.tmpdir() : process.cwd(), ".osm-cache");
function loadDisk(key: string): { at: number; body: string } | undefined {
  try {
    const f = path.join(DIR, key.replace(/[^0-9.,-]/g, "_") + ".json");
    const st = fs.statSync(f);
    return { at: st.mtimeMs, body: fs.readFileSync(f, "utf8") };
  } catch {
    return undefined;
  }
}
function saveDisk(key: string, body: string) {
  try {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, key.replace(/[^0-9.,-]/g, "_") + ".json"), body);
  } catch {
    /* read-only: memory cache only */
  }
}
export const maxDuration = 60;
// Bundled extracts (public/osm) for the sample areas, served when every mirror is down.
const BUNDLED = [
  { file: "velachery.json", lat: 12.979398, lng: 80.217452 },
  { file: "annanagar.json", lat: 13.087, lng: 80.209079 },
  { file: "indore.json", lat: 22.752396, lng: 75.894775 },
];
const RADIUS_M = 160;
const cache = new Map<string, { at: number; body: string }>();
const TTL = 6 * 3600_000;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const xs = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  xs.push(now);
  hits.set(ip, xs);
  return xs.length > 12;
}

export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 85 || Math.abs(lng) > 180) return NextResponse.json({ error: "lat,lng required" }, { status: 400 });
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cache.get(key) ?? loadDisk(key);
  if (hit && Date.now() - hit.at < TTL) {
    cache.set(key, hit);
    return new NextResponse(hit.body, { headers: { "content-type": "application/json", "x-cache": "hit" } });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many site reads, wait a minute" }, { status: 429 });

  const A = `(around:${RADIUS_M},${lat},${lng})`;
  const q = `[out:json][timeout:12];(way["building"]${A};way["highway"]${A};way["leisure"~"park|garden|playground|pitch"]${A};way["landuse"~"grass|recreation_ground|village_green|forest|meadow"]${A};way["natural"~"water|wood|scrub"]${A};node["natural"="tree"]${A};);out tags geom;`;
  // Race every mirror at once and take the first good answer (was: one after another, 15 s each).
  const ctrl = new AbortController();
  const one = async (url: string) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "prach-studio/0.3 (building permit feasibility demo)" },
      body: new URLSearchParams({ data: q }),
      signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(12_000)]),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { elements?: unknown[] };
    if (!Array.isArray(j.elements) || !j.elements.length) throw new Error("empty");
    return JSON.stringify({ elements: j.elements, source: new URL(url).host });
  };
  try {
    const body = await Promise.any(MIRRORS.map(one));
    ctrl.abort();
    cache.set(key, { at: Date.now(), body });
    saveDisk(key, body);
    return new NextResponse(body, { headers: { "content-type": "application/json", "x-cache": "miss" } });
  } catch {
    /* every mirror failed */
  }
  // Fall back to an older answer for this cell, then to the bundled extract of a nearby sample area.
  if (hit) return new NextResponse(hit.body, { headers: { "content-type": "application/json", "x-cache": "stale" } });
  const near = BUNDLED.find((b) => Math.hypot((b.lat - lat) * 111_000, (b.lng - lng) * 111_000 * Math.cos((lat * Math.PI) / 180)) < 450);
  if (near) {
    try {
      const body = fs.readFileSync(path.join(process.cwd(), "public", "osm", near.file), "utf8");
      return new NextResponse(body, { headers: { "content-type": "application/json", "x-cache": "bundled" } });
    } catch {
      /* not bundled in this deployment */
    }
  }
  return NextResponse.json({ error: "OpenStreetMap servers are busy. Try again in a moment." }, { status: 503 });
}
