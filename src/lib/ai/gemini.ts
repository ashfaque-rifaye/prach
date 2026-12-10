import { execFile } from "node:child_process";
import { guard, record, type Provider } from "./meter";

/**
 * Gemini through two Google endpoints, both metered and monitored:
 * - AI Studio  generativelanguage.googleapis.com (GEMINI_API_KEY)
 * - Vertex AI  aiplatform.googleapis.com, project GOOGLE_CLOUD_PROJECT,
 *              authenticated with the local gcloud Application Default Credentials.
 */

/** Vertex still serves 2.5 Flash; AI Studio retired it for new keys, so it runs 3.1 Flash-Lite. */
export const FLASH = "gemini-2.5-flash";
export const STUDIO_MODEL = "gemini-3.1-flash-lite";
export type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
export type Via = "studio" | "vertex";

export const studioReady = () => !!process.env.GEMINI_API_KEY && process.env.PRACH_AI === "on";
export const vertexReady = () => !!process.env.GOOGLE_CLOUD_PROJECT && process.env.PRACH_AI === "on";

let tok: { v: string; until: number } | null = null;
export function adcToken(): Promise<string> {
  if (tok && tok.until > Date.now()) return Promise.resolve(tok.v);
  return new Promise((res, rej) => {
    const cmd = process.platform === "win32" ? "gcloud.cmd" : "gcloud";
    execFile(cmd, ["auth", "application-default", "print-access-token"], { timeout: 20_000, shell: process.platform === "win32" }, (e, out) => {
      if (e || !out.trim()) return rej(new Error("No gcloud ADC token"));
      tok = { v: out.trim(), until: Date.now() + 45 * 60_000 };
      res(tok.v);
    });
  });
}

export async function gemini(opts: { via: Via; model?: string; feature: string; parts: Part[]; system?: string; json?: boolean; schema?: object; maxTokens?: number; thinkingBudget?: number }) {
  const model = opts.model ?? (opts.via === "vertex" ? FLASH : STUDIO_MODEL);
  await guard(model);
  const provider: Provider = opts.via === "vertex" ? "gemini-vertex" : "gemini-studio";
  const loc = process.env.GOOGLE_CLOUD_LOCATION ?? "global";
  const host = opts.via === "vertex" ? (loc === "global" ? "aiplatform.googleapis.com" : `${loc}-aiplatform.googleapis.com`) : "generativelanguage.googleapis.com";
  const url =
    opts.via === "vertex"
      ? `https://${host}/v1/projects/${process.env.GOOGLE_CLOUD_PROJECT}/locations/${loc}/publishers/google/models/${model}:generateContent`
      : `https://${host}/v1beta/models/${model}:generateContent`;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.via === "vertex") headers.authorization = `Bearer ${await adcToken()}`;
  else headers["x-goog-api-key"] = process.env.GEMINI_API_KEY ?? "";
  // Vertex wants camelCase inline data; AI Studio accepts both.
  const parts = opts.parts.map((p) => ("inline_data" in p ? { inlineData: { mimeType: p.inline_data.mime_type, data: p.inline_data.data } } : p));
  const body = {
    contents: [{ role: "user", parts }],
    ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
    generationConfig: {
      maxOutputTokens: opts.maxTokens ?? 2048,
      temperature: 0.2,
      // No hidden thinking: keeps output tokens (and cost) predictable.
      thinkingConfig: model.startsWith("gemini-2.5") ? { thinkingBudget: opts.thinkingBudget ?? 0 } : { thinkingLevel: "low" },
      ...(opts.json || opts.schema ? { responseMimeType: "application/json" } : {}),
      ...(opts.schema ? { responseSchema: opts.schema } : {}),
    },
  };
  const t0 = Date.now();
  let status: number | "error" = "error";
  try {
    const r = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(90_000) });
    status = r.status;
    const j = (await r.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
      error?: { message?: string };
    };
    const u = j.usageMetadata ?? {};
    const outTok = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    record({ provider, endpoint: `${host} ${model}:generateContent`, model, feature: opts.feature, inTok: u.promptTokenCount ?? 0, outTok, ms: Date.now() - t0, status, note: j.error?.message?.slice(0, 120) ?? j.candidates?.[0]?.finishReason });
    if (!r.ok) throw new Error(`Gemini ${opts.via} ${r.status}: ${j.error?.message ?? ""}`.slice(0, 200));
    return { model, text: (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim(), finish: j.candidates?.[0]?.finishReason };
  } catch (err) {
    if (status === "error") record({ provider, endpoint: `${host} ${model}:generateContent`, model, feature: opts.feature, inTok: 0, outTok: 0, ms: Date.now() - t0, status, note: err instanceof Error ? err.message.slice(0, 120) : undefined });
    throw err;
  }
}

/** Parse a JSON answer, tolerating ```json fences. */
export function parseJson<T = unknown>(s: string): T | null {
  const m = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  try {
    return JSON.parse(m ? m[1] : s) as T;
  } catch {
    return null;
  }
}
