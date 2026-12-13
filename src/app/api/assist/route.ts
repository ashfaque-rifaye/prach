import { z } from "zod";
import { readReply } from "@/lib/ai/assistReply";
import { Anthropic, claudeReady, claudeText, HAIKU } from "@/lib/ai/claude";
import { BudgetError } from "@/lib/ai/meter";
import { gemini, STUDIO_MODEL, studioReady, vertexReady } from "@/lib/ai/gemini";

/**
 * "Ask Prach": the guide agent. Answers from this project's own facts and rule
 * checks, and returns actions the app carries out (change the brief, pick a
 * layout, fix every rule, go to a step, change the 3D view).
 *
 * Engines, in order (all metered, text only, no images):
 *   1. Claude Haiku 5.5                      (ANTHROPIC_API_KEY_ASH, else ANTHROPIC_API_KEY)
 *   2. Gemini 2.5 Flash-Lite on Vertex AI    (GOOGLE_CLOUD_PROJECT)
 *   3. Gemini 3.1 Flash-Lite on AI Studio    (GEMINI_API_KEY)
 * PRACH_ASSIST=gemini puts Gemini first. With none available (or PRACH_AI off)
 * the app answers from Prach's deterministic rule engine instead.
 */
export const maxDuration = 60;
const LITE = "gemini-2.5-flash-lite";
type Engine = { id: string; model: string; run: (system: string, content: string) => Promise<string> };

function engines(prefer?: string | null): Engine[] {
  const claude: Engine[] = claudeReady()
    ? [{ id: "claude", model: HAIKU, run: async (system, content) => (await claudeText({ model: HAIKU, feature: "ask-prach", maxTokens: 1000, effort: "low", noThinking: true, system, content })).text }]
    : [];
  const g: Engine[] = [
    ...(vertexReady() ? [{ id: "vertex", model: LITE, run: async (system: string, content: string) => (await gemini({ via: "vertex", model: LITE, feature: "ask-prach", system, parts: [{ text: content }], json: true, maxTokens: 1000 })).text }] : []),
    ...(studioReady() ? [{ id: "studio", model: STUDIO_MODEL, run: async (system: string, content: string) => (await gemini({ via: "studio", model: STUDIO_MODEL, feature: "ask-prach", system, parts: [{ text: content }], json: true, maxTokens: 1000 })).text }] : []),
  ];
  return (prefer ?? process.env.PRACH_ASSIST) === "gemini" ? [...g, ...claude] : [...claude, ...g];
}
const Body = z.object({ question: z.string().min(1).max(800), context: z.string().max(14_000), step: z.string().max(20).optional() });


const SYSTEM = `You are Prach, the guide inside a building-permit app for India (Tamil Nadu TN CDBR 2019, Madhya Pradesh Bhumi Vikas Rules 2012).
You help owners and architects go from an address to a permit: pin, frame the plot, read the site, plan, 3D twin, rule check, submit. After the permit comes step "build": five checks keep the house to its permit (owner's stage photos, Sky watch, City eyes, AR ghost scan at completion, utility gate); AI flags drift, a person decides.
Use ONLY the project facts and rule checks given. Be concrete: numbers, the clause, what to change. If the facts do not settle it, say what the authority must confirm.
You can act in the app. When the user asks for a change you can make, include actions:
- {"type":"brief","bhk":1-3,"unitsPerFloor":1|2,"storeys":1-4,"stilt":true|false,"stairHead":true|false}  (redraws the suggested layouts; only fields that change)
- {"type":"plan","option":"A"|"B"|"C"}   (pick a suggested layout)
- {"type":"fixAll"}                       (apply every safe rule fix)
- {"type":"go","step":"pin|frame|site|plan|twin|rules|submit|build"}
- {"type":"view","name":"top|aerial|front|rear|street|context"}   (3D camera)
- {"type":"guide"}                        (start the on-screen walkthrough)
- {"type":"vastu"}                        (rearrange the drawn plan to be Vastu-friendly: kitchen south-east, pooja north-east, master bedroom south-west; only when asked)
- {"type":"room","op":"resize|grow|shrink|rename|swap|split|merge|add","room":"<room name as in the plan>", ...}  (edit the drawn plan itself)
    resize: "width"/"depth" in metres; grow|shrink: "by" metres (default 0.5); rename: "name" and/or "kind" (living, dining, kitchen, bedroom, toilet, pooja, utility, shop, foyer);
    swap: "with" another room; split; merge (joins it into its neighbour); add: carves a new room of "kind" (pooja, toilet, utility, bedroom…, optional "name" e.g. Study) out of "room". Optional "floor": level number (0 = ground).
    Use room edits for changes to one room; use "brief" only for whole-house changes (BHK, floors, stilt).
When a picture explains the answer better than words, add ONE "visual" (the app draws it; use only numbers from the facts):
- {"kind":"bars","title":"...","unit":"m"|"sq ft"|"%"|...,"items":[{"label":"Front setback","value":3.0,"limit":3.0}]}  (value against the limit: setbacks, FAR, height, coverage, room sizes; add "ok":false on every item that fails the rule and "ok":true on those that pass)
- {"kind":"checklist","title":"...","items":[{"label":"Kitchen in SE","ok":true,"note":"..."}]}  (what passes and what does not)
- {"kind":"split","title":"...","unit":"sq ft","items":[{"label":"Ground floor","value":820}]}  (how an area or cost divides)
- {"kind":"steps","title":"...","items":[{"label":"File online","note":"day 1"}]}  (a process or timeline)
- {"kind":"image","title":"...","prompt":"..."}  (ONLY when the user asks to see or imagine how something looks, e.g. a facade or a room; the prompt describes a photoreal picture of THIS house)
Never invent abilities beyond these. Keep the answer under 90 words, plain language, spoken-friendly (it may be read aloud), no markdown.
Do only what the user asked. Never add "go" unless they ask to move to a step, and never add "fixAll" unless they ask to fix the rules: suggest those in words instead.
At most 4 actions; for a room change, one action per room the user named (never resize every room).
Reply with JSON only: {"answer":"...","actions":[...],"visual":{...}}  (visual is optional)`;

const hits = new Map<string, number[]>();

export async function GET() {
  const e = engines();
  return Response.json({ ai: e.length > 0, model: e[0]?.model ?? null, fallbacks: e.slice(1).map((x) => x.model) });
}

export async function POST(req: Request) {
  // Dev only: ?engine=gemini tries Gemini first, to test the fallback.
  const list = engines(process.env.NODE_ENV !== "production" ? new URL(req.url).searchParams.get("engine") : null);
  if (!list.length) return Response.json({ error: "AI assistant is switched off" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 30) return Response.json({ error: "Too many questions, try again in a few minutes" }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { question, context, step } = parsed.data;
  const content = `Current step: ${step ?? "unknown"}
Project facts and rule checks:
${context}

User: ${question}`;
  let last: unknown = null;
  for (const e of list) {
    try {
      const text = await e.run(SYSTEM, content);
      const reply = readReply(text);
      if (!reply || !reply.answer.trim()) throw new Error("Unreadable answer");
      return Response.json({ ...reply, model: e.model, engine: e.id });
    } catch (err) {
      last = err;
      if (err instanceof BudgetError) break;
      // try the next engine
    }
  }
  if (last instanceof BudgetError) return Response.json({ error: last.message }, { status: 402 });
  const status = last instanceof Anthropic.APIError ? (last.status ?? 502) : 502;
  return Response.json({ error: "The AI could not answer just now" }, { status });
}
