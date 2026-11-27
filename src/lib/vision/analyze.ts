import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { ModelVerdict } from "../types";

/**
 * Two independent vision passes. Neither model sees the permit or the other
 * model's answer, so they cannot anchor on what "should" be there. The rule
 * engine, not the models, decides deviations.
 */

import { PROPOSER_FALLBACK_MODEL, PROPOSER_MODEL, VERIFIER_MODEL } from "../models";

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
  const t0 = Date.now();
  const response = await client.messages.parse({
    model,
    max_tokens: 16000,
    system,
    // Both models think adaptively by default; counting slab lines across
    // several photos is worth the extra thinking, so effort is set to high.
    output_config: { effort: "high", format: zodOutputFormat(VerdictSchema) },
    messages: [{ role: "user", content: [...toBlocks(photos), { type: "text", text: "Return your survey as JSON." }] }],
  });

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    return abstained(model, response.stop_reason === "refusal" ? "Model declined to analyse these photos" : "No structured answer returned", Date.now() - t0);
  }
  const o = response.parsed_output;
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
    latencyMs: Date.now() - t0,
  };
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
  const client = new Anthropic();
  const settle = async (model: string, prompt: string, fallback?: string): Promise<ModelVerdict> => {
    try {
      return await runPass(client, model, prompt, photos);
    } catch (err) {
      // A 400/403/404 here usually means the model is not enabled for this
      // organisation; retry once on the fallback so the demo keeps two models.
      if (
        fallback &&
        (err instanceof Anthropic.BadRequestError || err instanceof Anthropic.PermissionDeniedError || err instanceof Anthropic.NotFoundError)
      ) {
        return settle(fallback, prompt);
      }
      const msg =
        err instanceof Anthropic.AuthenticationError
          ? "API key missing or invalid"
          : err instanceof Anthropic.RateLimitError
            ? "Rate limited, try again shortly"
            : err instanceof Anthropic.APIError
              ? `API error ${err.status}`
              : "Network error";
      return abstained(model, msg);
    }
  };
  const [proposer, verifier] = await Promise.all([
    settle(PROPOSER_MODEL, PROPOSER_PROMPT, PROPOSER_FALLBACK_MODEL),
    settle(VERIFIER_MODEL, VERIFIER_PROMPT),
  ]);
  return { proposer, verifier };
}
