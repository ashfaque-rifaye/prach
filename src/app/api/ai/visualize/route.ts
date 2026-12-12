import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { BudgetError, guard, record, rows } from "@/lib/ai/meter";
import { adcToken, vertexReady } from "@/lib/ai/gemini";

/**
 * "Show me": Ask Prach draws a picture of this house with Gemini 2.5 Flash Image (about $0.04 each).
 * Only on the user's tap, never automatic. Cached by prompt, at most 5 per visitor in 10 minutes and
 * 25 a day for the whole site, and every picture is metered against the AI budget.
 */
export const maxDuration = 60;
const MODEL = "gemini-2.5-flash-image";
const DAILY = 25;
const CACHE = path.join(process.cwd(), ".ai-usage", "visual-cache");
const Body = z.object({ prompt: z.string().min(8).max(400), facts: z.string().max(600).optional() });
const hits = new Map<string, number[]>();

export async function POST(req: Request) {
  if (!vertexReady()) return Response.json({ error: "Pictures are switched off" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { prompt, facts } = parsed.data;
  const full = `Photorealistic architectural visualisation, natural light, true-to-life materials, no text, no logos, no watermark. A home in Indore, Madhya Pradesh, India. ${facts ? `The house: ${facts}. ` : ""}${prompt}`;
  const id = createHash("sha1").update(full).digest("hex");
  const file = path.join(CACHE, `${id}.png`);
  if (fs.existsSync(file)) return Response.json({ image: `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`, model: MODEL, cached: true });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 5) return Response.json({ error: "That is a lot of pictures. Try again in a few minutes." }, { status: 429 });
  const today = new Date().toISOString().slice(0, 10);
  if (rows().filter((r) => r.model === MODEL && r.t.startsWith(today)).length >= DAILY) return Response.json({ error: "Today's pictures are used up" }, { status: 429 });
  hits.set(ip, [...recent, now]);

  try {
    await guard(MODEL);
    const loc = process.env.GOOGLE_CLOUD_LOCATION ?? "global";
    const host = loc === "global" ? "aiplatform.googleapis.com" : `${loc}-aiplatform.googleapis.com`;
    const t0 = Date.now();
    const r = await fetch(`https://${host}/v1/projects/${process.env.GOOGLE_CLOUD_PROJECT}/locations/${loc}/publishers/google/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await adcToken()}` },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: full }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } } }),
      signal: AbortSignal.timeout(55_000),
    });
    const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }; error?: { message?: string } };
    record({ provider: "gemini-vertex", endpoint: `${host} ${MODEL}:generateContent`, model: MODEL, feature: "ask-prach-picture", inTok: j.usageMetadata?.promptTokenCount ?? 0, outTok: j.usageMetadata?.candidatesTokenCount ?? (r.ok ? 1290 : 0), ms: Date.now() - t0, status: r.status, note: j.error?.message?.slice(0, 120) });
    const data = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
    if (!r.ok || !data) throw new Error(j.error?.message ?? "No picture came back");
    try {
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, "base64"));
    } catch {
      /* cache optional */
    }
    return Response.json({ image: `data:image/png;base64,${data}`, model: MODEL });
  } catch (e) {
    if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Picture failed" }, { status: 502 });
  }
}
