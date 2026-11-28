import { z } from "zod";
import { Anthropic, claudeReady, claudeText, HAIKU } from "@/lib/ai/claude";
import { BudgetError } from "@/lib/ai/meter";

/**
 * "Ask Prach": the guide agent. Answers from this project's own facts and rule
 * checks, and returns actions the app carries out (change the brief, pick a
 * layout, fix every rule, go to a step, change the 3D view). Claude Haiku 5.5,
 * metered; off unless ANTHROPIC_API_KEY and PRACH_AI=on, in which case the app
 * falls back to Prach's deterministic rule engine.
 */
export const maxDuration = 60;
const MODEL = HAIKU;
const Body = z.object({ question: z.string().min(1).max(800), context: z.string().max(14_000), step: z.string().max(20).optional() });

const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("go"), step: z.enum(["pin", "frame", "site", "plan", "twin", "rules", "submit"]) }),
  z.object({
    type: z.literal("brief"),
    bhk: z.number().int().min(1).max(3).optional(),
    unitsPerFloor: z.number().int().min(1).max(2).optional(),
    storeys: z.number().int().min(1).max(4).optional(),
    stilt: z.boolean().optional(),
    stairHead: z.boolean().optional(),
  }),
  z.object({ type: z.literal("plan"), option: z.enum(["A", "B", "C"]) }),
  z.object({ type: z.literal("fixAll") }),
  z.object({ type: z.literal("guide") }),
  z.object({ type: z.literal("view"), name: z.enum(["top", "aerial", "front", "rear", "street", "context"]) }),
]);
const Reply = z.object({ answer: z.string(), actions: z.array(Action).max(4).catch([]) });

const SYSTEM = `You are Prach, the guide inside a building-permit app for India (Tamil Nadu TN CDBR 2019, Madhya Pradesh Bhumi Vikas Rules 2012).
You help owners and architects go from an address to a permit: pin, frame the plot, read the site, plan, 3D twin, rule check, submit.
Use ONLY the project facts and rule checks given. Be concrete: numbers, the clause, what to change. If the facts do not settle it, say what the authority must confirm.
You can act in the app. When the user asks for a change you can make, include actions:
- {"type":"brief","bhk":1-3,"unitsPerFloor":1|2,"storeys":1-4,"stilt":true|false,"stairHead":true|false}  (redraws the suggested layouts; only fields that change)
- {"type":"plan","option":"A"|"B"|"C"}   (pick a suggested layout)
- {"type":"fixAll"}                       (apply every safe rule fix)
- {"type":"go","step":"pin|frame|site|plan|twin|rules|submit"}
- {"type":"view","name":"top|aerial|front|rear|street|context"}   (3D camera)
- {"type":"guide"}                        (start the on-screen walkthrough)
Never invent abilities beyond these. Keep the answer under 90 words, plain language, spoken-friendly (it may be read aloud), no markdown.
Reply with JSON only: {"answer":"...","actions":[...]}`;

const hits = new Map<string, number[]>();

export async function GET() {
  return Response.json({ ai: claudeReady(), model: claudeReady() ? MODEL : null });
}

export async function POST(req: Request) {
  if (!claudeReady()) return Response.json({ error: "AI assistant is switched off" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 30) return Response.json({ error: "Too many questions, try again in a few minutes" }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { question, context, step } = parsed.data;
  try {
    const { text } = await claudeText({
      model: MODEL,
      feature: "ask-prach",
      maxTokens: 700,
      effort: "low",
      noThinking: true,
      system: SYSTEM,
      content: `Current step: ${step ?? "unknown"}\nProject facts and rule checks:\n${context}\n\nUser: ${question}`,
    });
    const m = text.match(/\{[\s\S]*\}/);
    let reply: z.infer<typeof Reply> = { answer: text, actions: [] };
    if (m) {
      try {
        const r = Reply.safeParse(JSON.parse(m[0]));
        if (r.success) reply = r.data;
      } catch {
        /* plain text answer */
      }
    }
    return Response.json({ ...reply, model: MODEL });
  } catch (err) {
    if (err instanceof BudgetError) return Response.json({ error: err.message }, { status: 402 });
    const status = err instanceof Anthropic.APIError ? (err.status ?? 502) : 502;
    return Response.json({ error: "The AI could not answer just now" }, { status });
  }
}
