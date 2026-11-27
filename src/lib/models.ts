/**
 * Vision models. Two different models look at the photos blind, so a mistake
 * one makes is unlikely to be repeated by the other.
 *
 * - Proposer: Claude Fable 5.2, the most capable model open to all customers.
 * - Verifier: Claude Opus 5.5, a different model family member, re-checks blind.
 * - Fallback: if Fable 5.2 is not available to the API key's organisation
 *   (for example without 30-day data retention), the proposer runs on
 *   Claude Sonnet 5.5 so the two passes stay on different models.
 */
export const PROPOSER_MODEL = "claude-fable-5-2";
export const VERIFIER_MODEL = "claude-opus-5-5";
export const PROPOSER_FALLBACK_MODEL = "claude-sonnet-5-5";

export const MODEL_LABEL: Record<string, string> = {
  "claude-fable-5-2": "Fable 5.2",
  "claude-opus-5-5": "Opus 5.5",
  "claude-sonnet-5-5": "Sonnet 5.5",
};
