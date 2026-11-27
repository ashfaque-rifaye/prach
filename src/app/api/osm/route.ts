import { NextResponse, type NextRequest } from "next/server";

/**
 * Building footprints and streets around a point from OpenStreetMap (Overpass).
 * Public Overpass servers are often busy, so this tries mirrors in turn and
 * caches answers per ~10 m cell. Data © OpenStreetMap contributors (ODbL).
 */

const MIRRORS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
export const maxDuration = 60;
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
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return new NextResponse(hit.body, { headers: { "content-type": "application/json", "x-cache": "hit" } });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many site reads, wait a minute" }, { status: 429 });

  const A = `(around:${RADIUS_M},${lat},${lng})`;
  const q = `[out:json][timeout:14];(way["building"]${A};way["highway"]${A};way["leisure"~"park|garden|playground|pitch"]${A};way["landuse"~"grass|recreation_ground|village_green|forest|meadow"]${A};way["natural"~"water|wood|scrub"]${A};node["natural"="tree"]${A};);out tags geom;`;
  for (const url of MIRRORS) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "prach-studio/0.2 (building permit feasibility demo)" },
        body: new URLSearchParams({ data: q }),
        signal: AbortSignal.timeout(15_000),
        cache: "no-store",
      });
      if (!r.ok) continue;
      const j = (await r.json()) as { elements?: unknown[] };
      if (!Array.isArray(j.elements)) continue;
      const body = JSON.stringify({ elements: j.elements, source: new URL(url).host });
      cache.set(key, { at: Date.now(), body });
      return new NextResponse(body, { headers: { "content-type": "application/json", "x-cache": "miss" } });
    } catch {
      /* try next mirror */
    }
  }
  return NextResponse.json({ error: "OpenStreetMap servers are busy. Try again in a moment." }, { status: 503 });
}
