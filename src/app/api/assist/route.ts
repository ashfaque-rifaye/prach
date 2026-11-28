import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

/**
 * "Ask Prach": open questions about a project, answered by Claude with the
 * project's own rule-check results as context. Off unless the operator sets
 * ANTHROPIC_API_KEY and PRACH_ASSIST_AI=on; the client then falls back to
 * Prach's deterministic rule engine.
 */
export const maxDuration = 60;
const MODEL = "claude-opus-5-5";
const Body = z.object({ question: z.string().min(2).max(800), context: z.string().max(12_000) });

const enabled = () => !!process.env.ANTHROPIC_API_KEY && process.env.PRACH_ASSIST_AI === "on";
const hits = new Map<string, number[]>();

export async function GET() {
  return Response.json({ ai: enabled(), model: enabled() ? MODEL : null });
}

export async function POST(req: Request) {
  if (!enabled()) return Response.json({ error: "AI assistant is switched off" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 20) return Response.json({ error: "Too many questions, try again in a few minutes" }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { question, context } = parsed.data;
  try {
    const client = new Anthropic();
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 900,
      system:
        "You are Prach, a building-permit assistant for India (Tamil Nadu TN CDBR 2019 and Madhya Pradesh Bhumi Vikas Rules 2012). Answer the applicant's question using ONLY the project facts and rule-check results provided. Be concrete: give numbers, the clause, and what to change. If the facts do not settle it, say what the authority must confirm. Plain language, under 150 words, no markdown headings.",
      messages: [{ role: "user", content: `Project facts and rule checks:\n${context}\n\nQuestion: ${question}` }],
    });
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    return Response.json({ answer: text, model: MODEL });
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? (err.status ?? 502) : 502;
    return Response.json({ error: "The AI could not answer just now" }, { status });
  }
}
