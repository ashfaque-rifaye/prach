import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after } from "next/server";
import { all, analyticsReady, db } from "@/lib/analytics/db";

/**
 * Every model call in Prach goes through here: tokens, cost, latency, status
 * and the endpoint hit are appended to .ai-usage/usage.jsonl (git-ignored),
 * and a hard budget stops calls once spend reaches PRACH_AI_BUDGET_USD.
 * On Vercel the disk does not last, so spend is also kept in Turso (prach_ai_usage)
 * and the cap is checked against that shared total. If Turso cannot be read there,
 * calls are refused rather than risk spending past the cap.
 */

export type Provider = "anthropic" | "gemini-studio" | "gemini-vertex" | "google-speech" | "google-maps";

/** USD per million tokens, [input, output]. Only these models may be called. */
export const PRICES: Record<string, [number, number]> = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "gemini-2.5-flash": [0.3, 2.5],
  "gemini-2.5-flash-lite": [0.1, 0.4],
  "gemini-3.1-flash-lite": [0.25, 1.5],
  // Gemini 2.5 Flash Image: $30 / 1M output tokens, 1,290 tokens a picture → about $0.039 each.
  // Only on an explicit "Show me" tap in Ask Prach; capped and cached (api/ai/visualize).
  "gemini-2.5-flash-image": [0.3, 30],
  // Speech, priced per million units: Chirp 3 HD voice per character ($30 / 1M chars),
  // Chirp 3 speech-to-text per second (~$0.016 / minute = $266.67 / 1M seconds).
  "chirp3-hd": [30, 0],
  // Gemini 2.5 Flash TTS through Cloud Text-to-Speech: $10 / 1M audio tokens at ~25 tokens a second,
  // ~15 characters a second spoken → about $17 per million characters.
  "gemini-tts": [17, 0],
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
  if (remote()) {
    remoteSpent += row.usd;
    const save = () =>
      db()
        .then((c) => c.execute({ sql: "INSERT INTO prach_ai_usage (t, provider, endpoint, model, feature, in_tok, out_tok, usd, ms, status, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)", args: [row.t, row.provider, row.endpoint, row.model, row.feature, row.inTok, row.outTok, row.usd, row.ms, String(row.status), row.note ?? null] }))
        .catch((e) => console.error("[ai] usage not saved", e));
    try {
      after(save);
    } catch {
      void save();
    }
  }
  const tag = r.status === 200 ? "ok" : `FAIL ${r.status}`;
  console.log(`[ai] ${r.provider} ${r.model} ${r.feature} ${tag} in=${r.inTok} out=${r.outTok} $${row.usd.toFixed(5)} ${r.ms}ms ${r.endpoint}`);
  return row;
}

export const budgetUsd = () => Number(process.env.PRACH_AI_BUDGET_USD ?? "2");
export const spentUsd = () => rows().reduce((s, r) => s + r.usd, 0);
export const aiOn = () => process.env.PRACH_AI === "on";

export class BudgetError extends Error {}

/** Deployed with Turso: the shared spend table is the source of truth. */
const remote = () => !!process.env.VERCEL && analyticsReady();
let remoteSpent = 0;
let remoteAt = 0;
async function remoteSpend() {
  if (Date.now() - remoteAt < 15_000) return remoteSpent;
  const r = await all<{ s: number }>("SELECT COALESCE(SUM(usd), 0) AS s FROM prach_ai_usage");
  remoteSpent = Number(r[0]?.s ?? 0);
  remoteAt = Date.now();
  return remoteSpent;
}

/** Throws before a call if the cap is reached or the model is not allowed. */
export async function guard(model: string) {
  if (!aiOn()) throw new BudgetError("AI is switched off (PRACH_AI)");
  if (!ALLOWED.has(model)) throw new BudgetError(`Model ${model} is not allowed`);
  let spent = spentUsd();
  if (remote()) {
    try {
      spent = Math.max(spent, await remoteSpend());
    } catch {
      throw new BudgetError("AI spend could not be checked, so the call was not made");
    }
  }
  if (spent >= budgetUsd()) throw new BudgetError(`AI budget of $${budgetUsd().toFixed(2)} reached`);
}

/** Spend report: the shared table when deployed, the local file otherwise. */
export async function summaryAll() {
  if (!remote()) return summary();
  const r = await all<{ t: string; provider: Provider; endpoint: string; model: string; feature: string; in_tok: number; out_tok: number; usd: number; ms: number; status: string; note: string | null }>("SELECT * FROM prach_ai_usage ORDER BY id");
  memory = r.map((x) => ({ t: x.t, provider: x.provider, endpoint: x.endpoint, model: x.model, feature: x.feature, inTok: Number(x.in_tok), outTok: Number(x.out_tok), usd: Number(x.usd), ms: Number(x.ms), status: x.status === "200" ? 200 : x.status === "error" ? "error" : Number(x.status), note: x.note ?? undefined }));
  return summary();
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
