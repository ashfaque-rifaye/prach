import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Every model call in Prach goes through here: tokens, cost, latency, status
 * and the endpoint hit are appended to .ai-usage/usage.jsonl (git-ignored),
 * and a hard budget stops calls once spend reaches PRACH_AI_BUDGET_USD.
 */

export type Provider = "anthropic" | "gemini-studio" | "gemini-vertex" | "google-speech" | "google-maps";

/** USD per million tokens, [input, output]. Only these models may be called. */
export const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "gemini-2.5-flash": [0.3, 2.5],
  "gemini-2.5-flash-lite": [0.1, 0.4],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  // Speech, priced per million units: Chirp 3 HD voice per character ($30 / 1M chars),
  // Chirp 3 speech-to-text per second (~$0.016 / minute = $266.67 / 1M seconds).
  "chirp3-hd": [30, 0],
  "chirp3-stt": [266.67, 0],
  // Google Maps Platform, list prices per 1,000 requests expressed per 1M (one request = 1 unit).
  "maps-static": [2000, 0],
  "streetview-static": [7000, 0],
  "streetview-meta": [0, 0],
  "air-quality": [5000, 0],
  "solar-insights": [10000, 0],
  "weather-current": [150, 0],
};
/** Not AI models: allowed without the PRACH_AI switch, still counted against the budget. */
export const MAPS_MODELS = new Set(["maps-static", "streetview-static", "streetview-meta", "air-quality", "solar-insights", "weather-current"]);
export const ALLOWED = new Set(Object.keys(PRICES));

export interface UsageRow {
  t: string;
  provider: Provider;
  endpoint: string;
  model: string;
  feature: string;
  inTok: number;
  outTok: number;
  usd: number;
  ms: number;
  status: number | "error";
  note?: string;
}

const DIR = path.join(process.cwd(), ".ai-usage");
const FILE = path.join(DIR, "usage.jsonl");
let memory: UsageRow[] | null = null;

export function costOf(model: string, inTok: number, outTok: number) {
  const p = PRICES[model] ?? [0, 0];
  // Haiku 5.5 doubles past 100K-token prompts; we never send that much, but be honest.
  const k = model === "claude-haiku-5-5" && inTok > 100_000 ? 5 : 1;
  return (inTok * p[0] * k + outTok * p[1] * k) / 1e6;
}

export function rows(): UsageRow[] {
  if (memory) return memory;
  memory = [];
  try {
    if (existsSync(FILE))
      memory = readFileSync(FILE, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as UsageRow);
  } catch {
    /* read-only or missing: keep in memory only */
  }
  return memory;
}

export function record(r: Omit<UsageRow, "t" | "usd">) {
  const row: UsageRow = { ...r, t: new Date().toISOString(), usd: costOf(r.model, r.inTok, r.outTok) };
  rows().push(row);
  try {
    mkdirSync(DIR, { recursive: true });
    appendFileSync(FILE, JSON.stringify(row) + "\n");
  } catch {
    /* serverless read-only filesystem */
  }
  const tag = r.status === 200 ? "ok" : `FAIL ${r.status}`;
  console.log(`[ai] ${r.provider} ${r.model} ${r.feature} ${tag} in=${r.inTok} out=${r.outTok} $${row.usd.toFixed(5)} ${r.ms}ms ${r.endpoint}`);
  return row;
}

export const budgetUsd = () => Number(process.env.PRACH_AI_BUDGET_USD ?? "2");
export const spentUsd = () => rows().reduce((s, r) => s + r.usd, 0);
export const aiOn = () => process.env.PRACH_AI === "on";

export class BudgetError extends Error {}

/** Throws before a call if the cap is reached or the model is not allowed. */
export function guard(model: string) {
  if (!aiOn()) throw new BudgetError("AI is switched off (PRACH_AI)");
  if (!ALLOWED.has(model)) throw new BudgetError(`Model ${model} is not allowed`);
  if (spentUsd() >= budgetUsd()) throw new BudgetError(`AI budget of $${budgetUsd().toFixed(2)} reached`);
}

export function summary() {
  const all = rows();
  const by: Record<string, { calls: number; fails: number; inTok: number; outTok: number; usd: number; avgMs: number }> = {};
  for (const r of all) {
    const k = `${r.provider} · ${r.model}`;
    const b = (by[k] ??= { calls: 0, fails: 0, inTok: 0, outTok: 0, usd: 0, avgMs: 0 });
    b.avgMs = (b.avgMs * b.calls + r.ms) / (b.calls + 1);
    b.calls++;
    if (r.status !== 200) b.fails++;
    b.inTok += r.inTok;
    b.outTok += r.outTok;
    b.usd += r.usd;
  }
  return { on: aiOn(), budgetUsd: budgetUsd(), spentUsd: spentUsd(), calls: all.length, byModel: by, last: all.slice(-10).reverse() };
}
