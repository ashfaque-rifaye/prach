import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { BudgetError } from "@/lib/ai/meter";
import { gemini, parseJson, studioReady, vertexReady } from "@/lib/ai/gemini";

/**
 * AI document check: Gemini reads the attached ownership papers (deed, patta,
 * FMB sketch, EC, tax receipt…) and cross-checks owner, survey number, extent and
 * dimensions against the project before filing. Only Prach's own specimen files
 * are read server-side; real uploads stay on the user's device.
 */
export const maxDuration = 60;
const ALLOWED = ["deed", "patta", "ec", "fmb", "tax", "own", "khasra", "aff"];
const Body = z.object({
  docs: z.array(z.string().max(24)).max(16),
  facts: z.object({ owner: z.string().max(120).optional().default(""), survey: z.string().max(120).optional().default(""), areaSqft: z.number(), widthM: z.number(), depthM: z.number(), address: z.string().max(240) }),
});
const SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    checks: { type: "ARRAY", items: { type: "OBJECT", properties: { doc: { type: "STRING" }, ok: { type: "BOOLEAN" }, note: { type: "STRING" } }, required: ["doc", "ok", "note"] } },
  },
  required: ["summary", "checks"],
};
const Answer = z.object({
  summary: z.string().transform((v) => v.slice(0, 400)),
  checks: z.array(z.object({ doc: z.string().transform((v) => v.slice(0, 60)), ok: z.boolean(), note: z.string().transform((v) => v.slice(0, 240)) })).transform((v) => v.slice(0, 8)),
});

export async function POST(req: Request) {
  if (!vertexReady() && !studioReady()) return Response.json({ error: "AI is switched off" }, { status: 503 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request" }, { status: 400 });
  const { docs, facts } = parsed.data;
  // Ownership papers first: they carry the owner, survey/khasra number and extent the check is about.
  const PRIORITY = ["deed", "own", "patta", "khasra", "fmb", "ec", "aff", "tax"];
  const ids = PRIORITY.filter((d) => docs.includes(d) && ALLOWED.includes(d)).slice(0, 3);
  if (!ids.length) return Response.json({ error: "Attach the deed, patta or FMB sketch first" }, { status: 400 });
  try {
    const parts: ({ text: string } | { inline_data: { mime_type: string; data: string } })[] = [];
    for (const id of ids) {
      const buf = await fs.readFile(path.join(process.cwd(), "public", "docs", "samples", `${id}.png`));
      parts.push({ text: `Document: ${id}` }, { inline_data: { mime_type: "image/png", data: buf.toString("base64") } });
    }
    parts.push({ text: `Project facts to verify against:\nOwner on the application: ${facts.owner || "(not entered)"}\nSurvey / T.S. no.: ${facts.survey || "(not entered)"}\nPlot framed: ${Math.round(facts.areaSqft)} sq ft, ${facts.widthM.toFixed(2)} m x ${facts.depthM.toFixed(2)} m\nAddress: ${facts.address}` });
    const system = `You are a document scrutiny assistant for a building-permit office in India. Read each attached ownership document and check it against the project facts: owner name matches, survey number matches, extent / area matches the framed plot within 5%, dimensions match within 0.2 m, and nothing on the document blocks a permit (encumbrance, mortgage). Note that these are watermarked demo specimens; still check their contents. One check per document, short notes, plain language, no markdown.`;
    let r: Awaited<ReturnType<typeof gemini>> | null = null;
    let lastErr: unknown = null;
    for (const via of [vertexReady() && "vertex", studioReady() && "studio"].filter(Boolean) as ("vertex" | "studio")[]) {
      try {
        r = await gemini({ via, feature: "doc-check", parts, system, schema: SCHEMA, maxTokens: 2500 });
        break;
      } catch (e) {
        lastErr = e;
        if (e instanceof BudgetError) throw e;
      }
    }
    if (!r) throw lastErr ?? new Error("Gemini unavailable");
    const a = Answer.safeParse(parseJson(r.text));
    if (!a.success) return Response.json({ error: "The AI's answer was unclear" }, { status: 422 });
    return Response.json({ ...a.data, model: r.model });
  } catch (e) {
    if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Document check failed" }, { status: 502 });
  }
}
