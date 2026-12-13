import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ModelVerdict } from "../types";

/**
 * Two independent vision passes. Neither model sees the permit or the other
 * model's answer, so they cannot anchor on what "should" be there. The rule
 * engine, not the models, decides deviations.
 */

import { PROPOSER_MODEL, VERIFIER_FALLBACK_MODEL, VERIFIER_MODEL } from "../models";
import { BudgetError, guard, record } from "../ai/meter";
import { gemini, parseJson, studioReady, vertexReady } from "../ai/gemini";
import { anthropicKey } from "../ai/claude";

export { PROPOSER_MODEL, VERIFIER_MODEL };

const conf = z.number().min(0).max(1);

export const VerdictSchema = z.object({
  storeys_above_ground: z
    .number()
    .int()
    .nullable()
    .describe("Habitable floors above ground INCLUDING the ground floor, EXCLUDING an open stilt and terrace rooms. G+2 = 3. Null if you cannot tell."),
  stilt: z.enum(["none", "open", "enclosed", "unclear"]),
  ground_floor_use: z.enum(["residential", "commercial", "mixed", "unclear"]),
  rooftop: z.enum(["none", "parapet_only", "room", "partial_floor", "unclear"]),
  basement: z.enum(["none", "visible", "unclear"]),
  confidence: z.object({ storeys: conf, stilt: conf, use: conf, rooftop: conf, basement: conf }),
  evidence: z
    .array(
      z.object({
        photo: z.number().int().describe("0-based index of the photo"),
        field: z.enum(["storeys", "stilt", "groundFloorUse", "rooftop", "basement"]),
        note: z.string().describe("What in the photo supports the answer, in under 20 words"),
        box: z
          .object({ x: conf, y: conf, w: conf, h: conf })
          .nullable()
          .describe("Normalised bounding box of the supporting region, or null"),
      }),
    )
    .max(12),
  abstain_reason: z.string().nullable().describe("Why the photos are insufficient, or null"),
});

const SHARED = `You are a building-survey assistant checking an Indian residential building from street-level photos.
Report only what is visible. When unsure, choose "unclear" or null and give low confidence: a wrong confident answer is worse than abstaining.
Definitions:
- A storey is a floor with its own slab line and openings. Count the ground floor. Do not count an open stilt (columns only, parking) or a small stair-head / lift room on the terrace.
- stilt "enclosed" = the stilt level has walls, shutters or glazing turning it into a room or shop.
- rooftop "room" = a single small roofed room (stair-head size); "partial_floor" = a roofed structure covering a substantial part of the terrace.
- ground_floor_use "commercial" = shop shutters, signboards, display or counters at ground level.`;

const PROPOSER_PROMPT = `${SHARED}
Examine every photo. For each field, cite the photo index and a bounding box for the strongest evidence.`;

const VERIFIER_PROMPT = `${SHARED}
Method, do this independently: for storeys, count horizontal slab bands and rows of windows on EACH photo separately, then take the count that the clearest photo supports. Look specifically at the terrace edge for any roofed structure and at the ground level for shutters or signage.`;

type ImageBlock = Anthropic.ImageBlockParam;

export interface IncomingPhoto {
  slot: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

function toBlocks(photos: IncomingPhoto[]): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];
  photos.forEach((p, i) => {
    blocks.push({ type: "text", text: `Photo ${i} (${p.slot}):` });
    blocks.push({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.base64 } } satisfies ImageBlock);
  });
  return blocks;
}

async function runPass(
  client: Anthropic,
  model: string,
  system: string,
  photos: IncomingPhoto[],
): Promise<ModelVerdict> {
  guard(model);
  const t0 = Date.now();
  let response;
  try {
    response = await client.messages.parse({
      model,
      max_tokens: 6000,
      system,
      // Medium effort: enough to count slab lines across photos, cheaper than high.
      output_config: { effort: "medium", format: zodOutputFormat(VerdictSchema) },
      messages: [{ role: "user", content: [...toBlocks(photos), { type: "text", text: "Return your survey as JSON." }] }],
    });
  } catch (err) {
    record({ provider: "anthropic", endpoint: "api.anthropic.com/v1/messages", model, feature: "facade-survey", inTok: 0, outTok: 0, ms: Date.now() - t0, status: err instanceof Anthropic.APIError ? (err.status ?? "error") : "error" });
    throw err;
  }
  record({ provider: "anthropic", endpoint: "api.anthropic.com/v1/messages", model, feature: "facade-survey", inTok: response.usage.input_tokens, outTok: response.usage.output_tokens, ms: Date.now() - t0, status: 200, note: response.stop_reason ?? undefined });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return abstained(model, response.stop_reason === "refusal" ? "Model declined to analyse these photos" : "No structured answer returned", Date.now() - t0);
  }
  return toVerdict(model, response.parsed_output, Date.now() - t0);
}

function toVerdict(model: string, o: z.infer<typeof VerdictSchema>, latencyMs: number): ModelVerdict {
  return {
    model,
    storeys: o.storeys_above_ground,
    stilt: o.stilt,
    groundFloorUse: o.ground_floor_use,
    rooftop: o.rooftop,
    basement: o.basement,
    confidence: o.confidence,
    evidence: o.evidence.map((e) => ({ ...e, box: e.box ?? undefined })),
    abstain: o.abstain_reason ?? undefined,
    latencyMs,
  };
}

const JSON_SHAPE = `Reply with JSON only, exactly these keys:
{"storeys_above_ground": int|null, "stilt": "none"|"open"|"enclosed"|"unclear", "ground_floor_use": "residential"|"commercial"|"mixed"|"unclear", "rooftop": "none"|"parapet_only"|"room"|"partial_floor"|"unclear", "basement": "none"|"visible"|"unclear", "confidence": {"storeys":0-1,"stilt":0-1,"use":0-1,"rooftop":0-1,"basement":0-1}, "evidence": [{"photo": int, "field": "storeys"|"stilt"|"groundFloorUse"|"rooftop"|"basement", "note": string, "box": {"x":0-1,"y":0-1,"w":0-1,"h":0-1}|null}], "abstain_reason": string|null}`;

/** Gemini re-check: Vertex AI first, AI Studio if Vertex is unreachable. */
async function geminiPass(system: string, photos: IncomingPhoto[]): Promise<ModelVerdict> {
  const t0 = Date.now();
  const parts = [
    ...photos.flatMap((p, i) => [{ text: `Photo ${i} (${p.slot}):` }, { inline_data: { mime_type: p.mediaType, data: p.base64 } }]),
    { text: `Return your survey.
${JSON_SHAPE}` },
  ];
  const order = [vertexReady() && "vertex", studioReady() && "studio"].filter(Boolean) as ("vertex" | "studio")[];
  let last: unknown = new Error("Gemini not configured");
  for (const via of order) {
    try {
      const r = await gemini({ via, feature: "facade-recheck", parts, system, json: true, maxTokens: 2000 });
      const o = VerdictSchema.safeParse(parseJson(r.text));
      if (!o.success) return abstained(VERIFIER_MODEL, "No structured answer returned", Date.now() - t0);
      return toVerdict(r.model, o.data, Date.now() - t0);
    } catch (e) {
      last = e;
      if (e instanceof BudgetError) break;
    }
  }
  throw last;
}

export function abstained(model: string, reason: string, latencyMs = 0): ModelVerdict {
  return {
    model,
    storeys: null,
    stilt: "unclear",
    groundFloorUse: "unclear",
    rooftop: "unclear",
    basement: "unclear",
    confidence: { storeys: 0, stilt: 0, use: 0, rooftop: 0, basement: 0 },
    evidence: [],
    abstain: reason,
    latencyMs,
  };
}

export async function analyzeFacades(photos: IncomingPhoto[]) {
  // same key order as claudeReady(), so "ready" and the real call agree
  const client = new Anthropic({ apiKey: anthropicKey() });
  const why = (err: unknown) =>
    err instanceof BudgetError
      ? err.message
      : err instanceof Anthropic.AuthenticationError
        ? "API key missing or invalid"
        : err instanceof Anthropic.RateLimitError
          ? "Rate limited, try again shortly"
          : err instanceof Anthropic.APIError
            ? `API error ${err.status}`
            : err instanceof Error && err.message.startsWith("Gemini")
              ? err.message.slice(0, 80)
              : "Network error";
  // Claude unavailable: Gemini proposes instead, so the survey still runs (two passes, one family).
  const proposerP = runPass(client, PROPOSER_MODEL, PROPOSER_PROMPT, photos).catch((e) =>
    e instanceof BudgetError ? abstained(PROPOSER_MODEL, e.message) : geminiPass(PROPOSER_PROMPT, photos).catch(() => abstained(PROPOSER_MODEL, why(e))),
  );
  const verifierP = geminiPass(VERIFIER_PROMPT, photos).catch(async (e) => {
    if (e instanceof BudgetError) return abstained(VERIFIER_MODEL, e.message);
    // Gemini down on both endpoints: Haiku re-checks so the demo keeps two models.
    return runPass(client, VERIFIER_FALLBACK_MODEL, VERIFIER_PROMPT, photos).catch((e2) => abstained(VERIFIER_FALLBACK_MODEL, why(e2)));
  });
  const [proposer, verifier] = await Promise.all([proposerP, verifierP]);
  return { proposer, verifier };
}
