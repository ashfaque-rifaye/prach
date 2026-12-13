import Anthropic from "@anthropic-ai/sdk";
import { guard, record } from "./meter";

/** Claude for Prach: Haiku 5.5 or Sonnet 5.5 only, every call metered. */
export const HAIKU = "claude-haiku-5-5";
export const SONNET = "claude-sonnet-5-5";
export type ClaudeModel = typeof HAIKU | typeof SONNET;

/** The Anthropic key: ANTHROPIC_API_KEY_ASH wins when set (local), else ANTHROPIC_API_KEY (Vercel). */
export const anthropicKey = () => process.env.ANTHROPIC_API_KEY_ASH || process.env.ANTHROPIC_API_KEY || undefined;

export const claudeReady = () => !!anthropicKey() && process.env.PRACH_AI === "on";

let client: Anthropic | null = null;
const get = () => (client ??= new Anthropic({ apiKey: anthropicKey() }));

export async function claudeText(opts: {
  model: ClaudeModel;
  feature: string;
  system: string;
  content: Anthropic.ContentBlockParam[] | string;
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  /** Short answers: skip thinking so the whole budget goes to the reply. */
  noThinking?: boolean;
}) {
  await guard(opts.model);
  const t0 = Date.now();
  try {
    const msg = await get().messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: opts.system,
      ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
      // Haiku 5.5 accepts "disabled" at effort high or below; Sonnet 5.5 uses "between_tools".
      ...(opts.noThinking ? { thinking: (opts.model === HAIKU ? { type: "disabled" } : { type: "between_tools" }) as never } : {}),
      messages: [{ role: "user", content: opts.content }],
    });
    record({ provider: "anthropic", endpoint: "api.anthropic.com/v1/messages", model: opts.model, feature: opts.feature, inTok: msg.usage.input_tokens, outTok: msg.usage.output_tokens, ms: Date.now() - t0, status: 200, note: msg.stop_reason ?? undefined });
    return { text: msg.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim(), stop: msg.stop_reason };
  } catch (err) {
    record({ provider: "anthropic", endpoint: "api.anthropic.com/v1/messages", model: opts.model, feature: opts.feature, inTok: 0, outTok: 0, ms: Date.now() - t0, status: err instanceof Anthropic.APIError ? (err.status ?? "error") : "error", note: err instanceof Error ? err.message.slice(0, 120) : undefined });
    throw err;
  }
}

export { Anthropic };
