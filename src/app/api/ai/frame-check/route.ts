import sharp from "sharp";
import { z } from "zod";
import { BudgetError } from "@/lib/ai/meter";
import { gemini, parseJson, studioReady, vertexReady } from "@/lib/ai/gemini";
import { mapsFetch } from "@/lib/maps-server";

/**
 * AI frame check: fetch the satellite photo around the plot, draw the user's
 * frame on it, and ask Gemini whether the frame sits on one real plot (compound
 * walls, building edges) and how far to nudge it. Google Static Maps when that
 * API is enabled on the Maps key; otherwise Esri World Imagery tiles.
 */
export const maxDuration = 60;

const P = z.object({ lat: z.number().min(-85).max(85), lng: z.number().min(-180).max(180) });
const Body = z.object({ corners: z.array(P).length(4), pin: P.optional() });

const SIZE = 640;
const Z = 20;
// Google Static Maps refused (API not enabled): retry after 2 minutes, so enabling it takes effect without a restart.
let googleOffUntil = 0;

const world = (lat: number, lng: number, zoom: number) => {
  const n = 256 * 2 ** zoom;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
};

async function googleImage(c: { lat: number; lng: number }, corners: z.infer<typeof P>[]) {
  const key = process.env.GOOGLE_MAPS_KEY;
  if (!key || Date.now() < googleOffUntil) return null;
  const path = `color:0xff7a3cff|weight:3|fillcolor:0xff7a3c22|${[...corners, corners[0]].map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|")}`;
  const u = `https://maps.googleapis.com/maps/api/staticmap?center=${c.lat},${c.lng}&zoom=${Z}&size=${SIZE}x${SIZE}&maptype=satellite&path=${encodeURIComponent(path)}&key=${key}`;
  const r = await mapsFetch("frame-check", "maps-static", u);
  if (r.status === 403) {
    googleOffUntil = Date.now() + 2 * 60_000;
    return null;
  }
  if (!r.ok) return null;
  return { buf: Buffer.from(await r.arrayBuffer()), source: "Google satellite" };
}

async function esriImage(c: { lat: number; lng: number }, corners: z.infer<typeof P>[], pin?: { lat: number; lng: number }) {
  for (const zoom of [Z, 19]) {
    const ctr = world(c.lat, c.lng, zoom);
    const x0 = ctr.x - SIZE / 2,
      y0 = ctr.y - SIZE / 2;
    const tx0 = Math.floor(x0 / 256),
      ty0 = Math.floor(y0 / 256),
      tx1 = Math.floor((x0 + SIZE) / 256),
      ty1 = Math.floor((y0 + SIZE) / 256);
    const tiles: { input: Buffer; left: number; top: number }[] = [];
    let blank = 0;
    await Promise.all(
      Array.from({ length: (tx1 - tx0 + 1) * (ty1 - ty0 + 1) }, async (_, k) => {
        const tx = tx0 + (k % (tx1 - tx0 + 1)),
          ty = ty0 + Math.floor(k / (tx1 - tx0 + 1));
        const r = await fetch(`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${ty}/${tx}`, { signal: AbortSignal.timeout(10_000) });
        const b = Buffer.from(await r.arrayBuffer());
        if (!r.ok || b.length < 3000) blank++;
        tiles.push({ input: b, left: tx * 256 - Math.floor(x0), top: ty * 256 - Math.floor(y0) });
      }),
    );
    if (blank > 2) continue;
    const px = corners.map((p) => {
      const w = world(p.lat, p.lng, zoom);
      return `${(w.x - x0).toFixed(1)},${(w.y - y0).toFixed(1)}`;
    });
    const pp = pin ? world(pin.lat, pin.lng, zoom) : null;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}"><polygon points="${px.join(" ")}" fill="rgba(255,122,60,0.13)" stroke="#ff7a3c" stroke-width="2"/>${pp ? `<circle cx="${pp.x - x0}" cy="${pp.y - y0}" r="5" fill="#fff" stroke="#ff7a3c" stroke-width="2"/>` : ""}</svg>`;
    const canvas = sharp({ create: { width: SIZE, height: SIZE, channels: 3, background: "#777" } });
    const full = await canvas
      .composite([...tiles.filter((t) => t.left > -256 && t.top > -256), { input: Buffer.from(svg), left: 0, top: 0 }])
      .png()
      .toBuffer();
    // zoom in on the plot: centre third, scaled back up, so the AI sees walls clearly
    const k = zoom === Z ? 1 : 2;
    const cw = Math.round(SIZE / k);
    const buf = await sharp(full)
      .extract({ left: Math.round((SIZE - cw) / 2), top: Math.round((SIZE - cw) / 2), width: cw, height: cw })
      .resize(SIZE, SIZE, { kernel: "lanczos3" })
      .jpeg({ quality: 90 })
      .toBuffer();
    return { buf, source: `Esri World Imagery (z${zoom})`, mpp: (156543.03 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom / k };
  }
  return null;
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    aligned: { type: "BOOLEAN" },
    confidence: { type: "NUMBER" },
    summary: { type: "STRING" },
    inside: { type: "STRING" },
    issues: { type: "ARRAY", items: { type: "STRING" } },
    move_north_m: { type: "NUMBER" },
    move_east_m: { type: "NUMBER" },
    rotate_deg: { type: "NUMBER" },
  },
  required: ["aligned", "confidence", "summary", "inside", "issues", "move_north_m", "move_east_m", "rotate_deg"],
};

const clip = (n: number) => z.string().transform((v) => v.slice(0, n));
const num = (lo: number, hi: number) => z.number().transform((v) => Math.max(lo, Math.min(hi, v))).catch(0);
const Answer = z.object({
  aligned: z.boolean(),
  confidence: z.number().transform((v) => Math.max(0, Math.min(1, v))).catch(0.5),
  summary: clip(420),
  inside: clip(220),
  issues: z.array(clip(220)).transform((v) => v.slice(0, 5)),
  move_north_m: num(-30, 30),
  move_east_m: num(-30, 30),
  rotate_deg: num(-45, 45),
});

export async function POST(req: Request) {
  if (!vertexReady() && !studioReady()) return Response.json({ error: "AI is switched off" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { corners, pin } = parsed.data;
  const c = { lat: corners.reduce((s, p) => s + p.lat, 0) / 4, lng: corners.reduce((s, p) => s + p.lng, 0) / 4 };
  try {
    const img = (await googleImage(c, corners).catch(() => null)) ?? (await esriImage(c, corners, pin));
    if (!img) return Response.json({ error: "No satellite photo for this spot" }, { status: 502 });
    const mpp = "mpp" in img ? (img.mpp as number) : (156543.03 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** Z;
    const system = `You check plot boundaries on satellite photos of Indian cities for a building-permit app.
The photo is ${SIZE}x${SIZE} px, north is up, about ${mpp.toFixed(2)} m per pixel. The ORANGE outline is the plot the user framed${pin ? "; the white dot is their pin" : ""}.
Judge whether the orange outline sits on ONE real plot: its edges should follow compound walls, building edges or a clear boundary, and it should not straddle two buildings or spill onto the road.
If it is off, say how far to move the whole outline (metres north and east, negative for south / west) and how much to rotate it (degrees clockwise) so it matches. Keep numbers small and realistic; 0 when it already fits.
Describe what is inside (e.g. "a two-storey house", "vacant land with a tree"). Plain language, no markdown.`;
    const parts = [{ inline_data: { mime_type: img.source.startsWith("Google") ? "image/png" : "image/jpeg", data: img.buf.toString("base64") } }, { text: "Check this frame." }];
    // Vertex first; AI Studio if Vertex is busy (429) or down.
    let r: Awaited<ReturnType<typeof gemini>> | null = null;
    let lastErr: unknown = null;
    for (const via of [vertexReady() && "vertex", studioReady() && "studio"].filter(Boolean) as ("vertex" | "studio")[]) {
      try {
        r = await gemini({ via, feature: "frame-check", parts, system, schema: SCHEMA, maxTokens: 4000, thinkingBudget: via === "vertex" ? 1024 : undefined });
        break;
      } catch (e) {
        lastErr = e;
        if (e instanceof BudgetError) throw e;
      }
    }
    if (!r) throw lastErr ?? new Error("Gemini unavailable");
    const a = Answer.safeParse(parseJson(r.text));
    if (!a.success) return Response.json({ error: "The AI's answer was unclear. Check the frame by eye." }, { status: 422 });
    return Response.json({ ...a.data, model: r.model, source: img.source, image: `data:${img.source.startsWith("Google") ? "image/png" : "image/jpeg"};base64,${img.buf.toString("base64")}` });
  } catch (e) {
    if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Frame check failed" }, { status: 502 });
  }
}
