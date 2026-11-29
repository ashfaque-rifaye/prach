import { z } from "zod";
import { analyzeFacades } from "@/lib/vision/analyze";
import { claudeReady } from "@/lib/ai/claude";
import { studioReady, vertexReady } from "@/lib/ai/gemini";

const live = () => claudeReady() || vertexReady() || studioReady();

export const maxDuration = 120;

const Body = z.object({
  photos: z
    .array(
      z.object({
        slot: z.string().max(20),
        mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        base64: z.string().max(8_000_000),
      }),
    )
    .min(1)
    .max(8),
});

// Each analysis makes two vision calls, so a public deploy is capped per
// client IP and per server instance. In-memory, so limits reset on cold start;
// that is enough to stop a script from draining the API key during judging.
const WINDOW_MS = 10 * 60 * 1000;
const PER_IP = 6;
const PER_INSTANCE_PER_DAY = 80;
const hits = new Map<string, number[]>();
let day = { start: Date.now(), count: 0 };

function limited(ip: string): string | null {
  const now = Date.now();
  if (now - day.start > 24 * 60 * 60 * 1000) day = { start: now, count: 0 };
  if (day.count >= PER_INSTANCE_PER_DAY) return "Daily analysis limit reached on this server";
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= PER_IP) return "Too many analyses, try again in a few minutes";
  recent.push(now);
  hits.set(ip, recent);
  day.count++;
  return null;
}

export async function GET() {
  return Response.json({ live: live() });
}

export async function POST(request: Request) {
  if (!live()) {
    return Response.json({ error: "Live models are not configured" }, { status: 503 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const reason = limited(ip);
  if (reason) return Response.json({ error: reason }, { status: 429 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const result = await analyzeFacades(parsed.data.photos);
  return Response.json(result);
}
