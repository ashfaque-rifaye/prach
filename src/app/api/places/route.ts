import { NextResponse, type NextRequest } from "next/server";

/**
 * Address search for the studio, proxied so the Places key never reaches the
 * browser. GET ?q=... → autocomplete suggestions (India); GET ?id=... → the
 * place's location. Both share a session token so Google bills one session.
 */

const KEY = process.env.GOOGLE_MAPS_KEY;
const WINDOW_MS = 60_000;
const PER_IP = 40;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const xs = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  xs.push(now);
  hits.set(ip, xs);
  return xs.length > PER_IP;
}

export async function GET(req: NextRequest) {
  if (!KEY) return NextResponse.json({ error: "Search is not configured" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "Too many searches, wait a minute" }, { status: 429 });

  const q = req.nextUrl.searchParams.get("q")?.slice(0, 120);
  const id = req.nextUrl.searchParams.get("id")?.slice(0, 300);
  const session = req.nextUrl.searchParams.get("s")?.slice(0, 64) || undefined;
  const near = req.nextUrl.searchParams.get("near")?.split(",").map(Number);

  try {
    if (q) {
      const body: Record<string, unknown> = { input: q, includedRegionCodes: ["in"], sessionToken: session };
      if (near?.length === 2 && near.every(Number.isFinite))
        body.locationBias = { circle: { center: { latitude: near[0], longitude: near[1] }, radius: 50000 } };
      const r = await fetch("https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const j = await r.json();
      if (!r.ok) return NextResponse.json({ error: j?.error?.message ?? "Search failed" }, { status: 502 });
      type S = { placePrediction?: { placeId: string; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } } };
      const items = ((j.suggestions ?? []) as S[])
        .map((s) => s.placePrediction)
        .filter((p): p is NonNullable<S["placePrediction"]> => !!p)
        .map((p) => ({ id: p.placeId, main: p.structuredFormat?.mainText?.text ?? "", secondary: p.structuredFormat?.secondaryText?.text ?? "" }));
      return NextResponse.json({ items });
    }
    if (id) {
      const u = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`);
      if (session) u.searchParams.set("sessionToken", session);
      const r = await fetch(u, { headers: { "X-Goog-Api-Key": KEY, "X-Goog-FieldMask": "formattedAddress,location,viewport" }, cache: "no-store" });
      const j = await r.json();
      if (!r.ok) return NextResponse.json({ error: j?.error?.message ?? "Lookup failed" }, { status: 502 });
      return NextResponse.json({ address: j.formattedAddress, lat: j.location?.latitude, lng: j.location?.longitude, viewport: j.viewport });
    }
  } catch {
    return NextResponse.json({ error: "Search unavailable" }, { status: 502 });
  }
  return NextResponse.json({ error: "Pass q or id" }, { status: 400 });
}
