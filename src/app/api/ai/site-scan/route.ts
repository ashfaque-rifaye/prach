import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { BudgetError } from "@/lib/ai/meter";
import { gemini, parseJson, studioReady, vertexReady } from "@/lib/ai/gemini";
import { mapsFetch } from "@/lib/maps-server";
import { SPOT_KINDS } from "@/lib/rules/location";

/**
 * Spot scan: Gemini looks at a wider satellite photo around the plot (about
 * 190 m each way) and lists what it can actually see that matters for building
 * here: power lines, drains, water, rail, highways, old monuments, schools and
 * hospitals, fuel stations, tall neighbours, trees. The rule engine, not the
 * model, turns each finding into a check. Answers are cached per spot so the
 * same plot never spends twice.
 */
export const maxDuration = 60;

const P = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });
const Body = z.object({ corners: z.array(P).length(4) });
const SIZE = 640;
const Z = 18;
// Saved scans ship in the project folder; on Vercel that folder is read-only, so new ones go to /tmp.
const CACHE = path.join(process.cwd(), ".ai-usage", "scan-cache");
const TMP_CACHE = path.join(os.tmpdir(), "prach-scan-cache");
const WRITE_CACHE = process.env.VERCEL ? TMP_CACHE : CACHE;

function readCache(name: string): Buffer | null {
  for (const dir of [CACHE, TMP_CACHE]) {
    try {
      const f = path.join(dir, name);
      if (fs.existsSync(f)) return fs.readFileSync(f);
    } catch {
      /* unreadable: try the next place */
    }
  }
  return null;
}

function writeCache(name: string, body: string) {
  try {
    fs.mkdirSync(WRITE_CACHE, { recursive: true });
    fs.writeFileSync(path.join(WRITE_CACHE, name), body);
  } catch {
    /* a cache that can't be saved must never cost the answer */
  }
}

const world = (lat: number, lng: number, zoom: number) => {
  const n = 256 * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};

async function image(c: { lat: number; lng: number }, corners: z.infer<typeof P>[]) {
  const key = process.env.GOOGLE_MAPS_KEY;
  if (key) {
    const p = `color:0xff7a3cff|weight:3|fillcolor:0xff7a3c33|${[...corners, corners[0]].map((q) => `${q.lat.toFixed(6)},${q.lng.toFixed(6)}`).join("|")}`;
    const r = await mapsFetch("site-scan", "maps-static", `https://maps.googleapis.com/maps/api/staticmap?center=${c.lat},${c.lng}&zoom=${Z}&size=${SIZE}x${SIZE}&maptype=satellite&path=${encodeURIComponent(p)}&key=${key}`).catch(() => null);
    if (r?.ok) return { buf: Buffer.from(await r.arrayBuffer()), mime: "image/png", source: "Google satellite" };
  }
  const ctr = world(c.lat, c.lng, Z);
  const x0 = ctr.x - SIZE / 2,
    y0 = ctr.y - SIZE / 2;
  const tiles: { input: Buffer; left: number; top: number }[] = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + SIZE) / 256); tx++)
    for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + SIZE) / 256); ty++) {
      const r = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${ty}/${tx}`, { signal: AbortSignal.timeout(10_000) });
      if (r.ok) tiles.push({ input: Buffer.from(await r.arrayBuffer()), left: Math.round(tx * 256 - x0), top: Math.round(ty * 256 - y0) });
    }
  if (!tiles.length) return null;
  const pts = corners.map((q) => {
    const w = world(q.lat, q.lng, Z);
    return `${(w.x - x0).toFixed(1)},${(w.y - y0).toFixed(1)}`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><polygon points="${pts.join(" ")}" fill="rgba(255,122,60,0.2)" stroke="#ff7a3c" stroke-width="3"/></svg>`;
  const buf = await sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#777" } })
    .composite([...tiles.filter((t) => t.left > -256 && t.top > -256 && t.left < SIZE && t.top < SIZE), { input: Buffer.from(svg), left: 0, top: 0 }])
    .jpeg({ quality: 88 })
    .toBuffer();
  return { buf, mime: "image/jpeg", source: "Esri World Imagery" };
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    features: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: [...SPOT_KINDS] },
          direction: { type: "STRING", enum: ["N", "NE", "E", "SE", "S", "SW", "W", "NW", "on plot"] },
          distance_m: { type: "NUMBER" },
          what: { type: "STRING" },
          confidence: { type: "NUMBER" },
        },
        required: ["kind", "direction", "distance_m", "what", "confidence"],
      },
    },
  },
  required: ["summary", "features"],
};

const Answer = z.object({
  summary: z.string().transform((v) => v.slice(0, 300)),
  features: z
    .array(
      z.object({
        kind: z.enum(SPOT_KINDS),
        direction: z.string().max(8),
        distance_m: z.number().transform((v) => Math.max(0, Math.min(400, Math.round(v)))),
        what: z.string().transform((v) => v.slice(0, 160)),
        confidence: z.number().transform((v) => Math.max(0, Math.min(1, v))),
      }),
    )
    .transform((v) => v.slice(0, 8)),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { corners } = parsed.data;
  const c = { lat: corners.reduce((s, p) => s + p.lat, 0) / 4, lng: corners.reduce((s, p) => s + p.lng, 0) / 4 };
  const id = createHash("sha1").update(`v2|${c.lat.toFixed(5)},${c.lng.toFixed(5)}`).digest("hex").slice(0, 16);
  const name = `${id}.json`;
  const cached = readCache(name);
  if (cached) return new Response(new Uint8Array(cached), { headers: { "content-type": "application/json" } });
  if (!vertexReady() && !studioReady()) return Response.json({ error: "AI is switched off" }, { status: 503 });
  try {
    const img = await image(c, corners);
    if (!img) return Response.json({ error: "No satellite photo for this spot" }, { status: 502 });
    const mpp = (156543.03 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** Z;
    const system = `You survey the surroundings of a house plot on a satellite photo of an Indian city, for a building-permit app.
The photo is ${SIZE}x${SIZE} px, north is up, about ${mpp.toFixed(2)} m per pixel (about ${Math.round(SIZE * mpp)} m across). The ORANGE outline in the middle is the plot.
List only things you can actually see that affect building on this plot: overhead power lines or pylons/transformers (powerline), open drains or nalas (drain), ponds, lakes or rivers (water), railway tracks at ground level (rail), elevated metro viaducts or stations (metro), wide arterial roads or highways (highway), old temples, forts or monuments that could be protected heritage (heritage), schools or colleges (school), hospitals (hospital), petrol pumps (fuel), buildings much taller than their neighbours within 40 m (tall), big trees on or at the edge of the plot (tree), empty or low-lying land that may flood (lowland).
For each: compass direction from the plot (or "on plot"), distance in metres from the plot edge, what you see in a few words, and your confidence 0-1. Be strict: if you are not sure, give low confidence; never invent things. An empty list is a fine answer.
summary: one sentence on the neighbourhood (density, roads, open land). Plain language.`;
    let r: Awaited<ReturnType<typeof gemini>> | null = null;
    let lastErr: unknown = null;
    for (const via of [vertexReady() && "vertex", studioReady() && "studio"].filter(Boolean) as ("vertex" | "studio")[]) {
      try {
        r = await gemini({ via, feature: "site-scan", parts: [{ inline_data: { mime_type: img.mime, data: img.buf.toString("base64") } }, { text: "Survey around this plot." }], system, schema: SCHEMA, maxTokens: 3000, thinkingBudget: via === "vertex" ? 1024 : undefined });
        break;
      } catch (e) {
        lastErr = e;
        if (e instanceof BudgetError) throw e;
      }
    }
    if (!r) throw lastErr ?? new Error("Gemini unavailable");
    const a = Answer.safeParse(parseJson(r.text));
    if (!a.success) return Response.json({ error: "The AI's answer was unclear." }, { status: 422 });
    const body = JSON.stringify({ ...a.data, model: r.model, source: img.source, image: `data:${img.mime};base64,${img.buf.toString("base64")}`, mpp });
    writeCache(name, body);
    return new Response(body, { headers: { "content-type": "application/json" } });
  } catch (e) {
    if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Scan failed" }, { status: 502 });
  }
}
