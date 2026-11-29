/**
 * Vision models. Two models from different families look at the photos blind,
 * so a mistake one makes is unlikely to be repeated by the other.
 *
 * - Proposer: Claude Sonnet 5.5.
 * - Verifier: Gemini 2.5 Flash on Vertex AI (falls back to AI Studio).
 * - Fallback: if Gemini is unavailable, Claude Haiku 5.5 re-checks instead.
 *
 * Only Haiku and Sonnet are allowed on the Claude side (see src/lib/ai/meter.ts).
 */
export const PROPOSER_MODEL = "claude-sonnet-5-5";
export const VERIFIER_MODEL = "gemini-2.5-flash";
export const VERIFIER_FALLBACK_MODEL = "claude-haiku-5-5";
/** Kept for older imports. */
export const PROPOSER_FALLBACK_MODEL = VERIFIER_FALLBACK_MODEL;

export const MODEL_LABEL: Record<string, string> = {
  "claude-sonnet-5-5": "Sonnet 5.5",
  "claude-haiku-5-5": "Haiku 5.5",
  "gemini-2.5-flash": "Gemini 2.5 Flash",
  "gemini-2.5-flash-lite": "Gemini 2.5 Flash-Lite",
  "gemini-3.1-flash-lite": "Gemini 3.1 Flash-Lite",
};
