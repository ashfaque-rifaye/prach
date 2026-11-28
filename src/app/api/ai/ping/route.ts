import { connection } from "next/server";
import { claudeReady, claudeText, HAIKU } from "@/lib/ai/claude";
import { gemini, studioReady, vertexReady } from "@/lib/ai/gemini";

/**
 * Health check for each AI endpoint: one tiny call each (a few tokens, well
 * under $0.0001), metered like every other call. Dev only.
 * GET /api/ai/ping?via=vertex|studio|claude
 */

export async function GET(req: Request) {
  await connection();
  if (process.env.NODE_ENV === "production") return Response.json({ error: "Dev only" }, { status: 404 });
  const via = new URL(req.url).searchParams.get("via") ?? "vertex";
  const t0 = Date.now();
  try {
    if (via === "claude") {
      if (!claudeReady()) return Response.json({ via, ok: false, error: "not configured" });
      const r = await claudeText({ model: HAIKU, feature: "ping", system: "Reply with one word.", content: "Say OK.", maxTokens: 8, effort: "low", noThinking: true });
      return Response.json({ via, ok: true, model: HAIKU, reply: r.text, ms: Date.now() - t0 });
    }
    if (via !== "vertex" && via !== "studio") return Response.json({ error: "via must be vertex, studio or claude" }, { status: 400 });
    if (!(via === "vertex" ? vertexReady() : studioReady())) return Response.json({ via, ok: false, error: "not configured" });
    const r = await gemini({ via, feature: "ping", parts: [{ text: "Say OK." }], maxTokens: 24 });
    return Response.json({ via, ok: true, model: r.model, reply: r.text, ms: Date.now() - t0 });
  } catch (e) {
    return Response.json({ via, ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed", ms: Date.now() - t0 });
  }
}
