import { z } from "zod";
import { BudgetError } from "@/lib/ai/meter";
import { gemini, parseJson, studioReady, vertexReady } from "@/lib/ai/gemini";

/**
 * Read a plan drawing: Gemini (2.5 Flash on Vertex AI, or 3.1 Flash-Lite on AI Studio) finds the building outline, each room
 * box and the overall dimensions written on the sheet. The user then checks
 * and corrects the boxes in the trace editor; nothing is trusted blind.
 */
export const maxDuration = 60;

const Body = z.object({ mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().max(4_000_000) });
/** Gemini's native box format: [ymin, xmin, ymax, xmax] on a 0-1000 grid. Converted to 0-1 x/y/w/h for the client. */
const box = z
  .array(z.number().min(0).max(1000))
  .length(4)
  .transform(([y0, x0, y1, x1]) => ({ x: Math.min(x0, x1) / 1000, y: Math.min(y0, y1) / 1000, w: Math.abs(x1 - x0) / 1000, h: Math.abs(y1 - y0) / 1000 }));
const KINDS = ["living", "dining", "kitchen", "bedroom", "toilet", "stair", "passage", "foyer", "parking", "courtyard", "utility", "pooja", "shop"] as const;
const Answer = z.object({
  outline: box,
  width_m: z.number().positive().nullable(),
  depth_m: z.number().positive().nullable(),
  rooms: z.array(z.object({ name: z.string().max(40), kind: z.enum(KINDS).catch("utility"), box_2d: box, size_m: z.array(z.number().positive().max(40)).length(2).nullable().optional() })).max(30),
  note: z.string().max(200).nullable().optional(),
});

const SYSTEM = `You read Indian residential floor-plan drawings (photos, scans or CAD prints).
Return every box as box_2d: [ymin, xmin, ymax, xmax] normalised to 0-1000. Boxes follow the wall centre lines.
- outline: the outer walls of the building on the sheet (one floor; if several floors are drawn, use the first/ground floor).
- width_m / depth_m: the overall building width (left-right) and depth (top-bottom) in metres, read from dimension text on the drawing. Convert feet-inches to metres (1 ft = 0.3048 m). Null if no dimension is written.
- rooms: every enclosed room inside that outline, with the name written on it and the closest kind from: ${KINDS.join(", ")}.
- size_m: if the room's size is written inside it (e.g. "12'0\" x 10'6\"" or "3.6 x 3.0"), give [width left-right, depth top-bottom] in metres; otherwise null.
Neighbouring rooms share walls: make their box edges meet exactly.
Only report what is drawn. Reply with JSON only:
{"outline":[ymin,xmin,ymax,xmax],"width_m":number|null,"depth_m":number|null,"rooms":[{"name":"","kind":"","box_2d":[ymin,xmin,ymax,xmax]}],"note":string|null}`;

const BOX = { type: "ARRAY", items: { type: "INTEGER" }, minItems: 4, maxItems: 4 };
/** Structured output, so Gemini cannot drift from the shape. */
const SCHEMA = {
  type: "OBJECT",
  properties: {
    outline: BOX,
    width_m: { type: "NUMBER", nullable: true },
    depth_m: { type: "NUMBER", nullable: true },
    rooms: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, kind: { type: "STRING", enum: [...KINDS] }, box_2d: BOX, size_m: { type: "ARRAY", items: { type: "NUMBER" }, nullable: true } }, required: ["name", "kind", "box_2d"] } },
    note: { type: "STRING", nullable: true },
  },
  required: ["outline", "width_m", "depth_m", "rooms"],
};

const hits = new Map<string, number[]>();

export async function GET() {
  return Response.json({ ai: studioReady() || vertexReady(), model: "gemini-2.5-flash" });
}

export async function POST(req: Request) {
  if (!studioReady() && !vertexReady()) return Response.json({ error: "AI plan reading is switched off" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 8) return Response.json({ error: "Too many plan reads, try again in a few minutes" }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });

  const parts = [{ inline_data: { mime_type: parsed.data.mediaType, data: parsed.data.base64 } }, { text: "Read this plan." }];
  const order = [vertexReady() && "vertex", studioReady() && "studio"].filter(Boolean) as ("studio" | "vertex")[];
  let last = "The AI could not read this plan";
  for (const via of order) {
    try {
      const r = await gemini({ via, feature: "plan-read", parts, system: SYSTEM, schema: SCHEMA, maxTokens: 6000, thinkingBudget: via === "vertex" ? 1024 : undefined });
      const a = Answer.safeParse(parseJson(r.text));
      if (!a.success) {
        if (process.env.NODE_ENV !== "production") console.warn("[ai] plan-read parse", a.error.issues.slice(0, 3), r.text.slice(0, 400));
        return Response.json({ error: "The AI's answer was not a plan. Trace by hand." }, { status: 422 });
      }
      return Response.json({ ...a.data, rooms: a.data.rooms.map(({ box_2d, size_m, ...x }) => ({ ...x, box: box_2d, size: size_m ?? null })), model: r.model, via });
    } catch (e) {
      if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
      last = e instanceof Error ? e.message : last;
    }
  }
  return Response.json({ error: last.slice(0, 160) }, { status: 502 });
}
