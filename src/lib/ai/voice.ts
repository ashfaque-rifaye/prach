import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { adcToken } from "./gemini";
import { guard, record } from "./meter";

/**
 * Google Chirp 3 voice for the Prach guide, on the GOOGLE_CLOUD_PROJECT with
 * local gcloud credentials. Speech-to-text understands English, Tamil and Hindi
 * (and code-mixed speech); replies use a Chirp 3 HD voice. Every call is metered;
 * identical spoken lines are cached on disk, so repeats cost nothing.
 */
const CACHE = path.join(process.cwd(), ".ai-usage", "tts-cache");
const VOICE = process.env.CHIRP_VOICE || "Aoede";

export const voiceReady = () => !!process.env.GOOGLE_CLOUD_PROJECT && process.env.PRACH_AI === "on";

export async function chirpTts(text: string, lang = "en-IN"): Promise<Buffer> {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 700);
  const name = `${lang}-Chirp3-HD-${VOICE}`;
  const key = crypto.createHash("sha1").update(`${name}|${clean}`).digest("hex");
  const file = path.join(CACHE, `${key}.mp3`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  await guard("chirp3-hd");
  const t0 = Date.now();
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: { authorization: `Bearer ${await adcToken()}`, "x-goog-user-project": process.env.GOOGLE_CLOUD_PROJECT!, "content-type": "application/json" },
    body: JSON.stringify({ input: { text: clean }, voice: { languageCode: lang, name }, audioConfig: { audioEncoding: "MP3", speakingRate: 1.03 } }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json()) as { audioContent?: string; error?: { message?: string } };
  record({ provider: "google-speech", endpoint: "texttospeech.googleapis.com chirp3-hd", model: "chirp3-hd", feature: "guide-voice", inTok: res.ok ? clean.length : 0, outTok: 0, ms: Date.now() - t0, status: res.status, note: j.error?.message?.slice(0, 120) });
  if (!res.ok || !j.audioContent) throw new Error(j.error?.message ?? `TTS ${res.status}`);
  const buf = Buffer.from(j.audioContent, "base64");
  try {
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, buf);
  } catch {
    /* cache optional */
  }
  return buf;
}

export async function chirpStt(audio: Buffer): Promise<{ transcript: string; language: string | null }> {
  await guard("chirp3-stt");
  const p = process.env.GOOGLE_CLOUD_PROJECT!;
  const t0 = Date.now();
  const res = await fetch(`https://us-speech.googleapis.com/v2/projects/${p}/locations/us/recognizers/_:recognize`, {
    method: "POST",
    headers: { authorization: `Bearer ${await adcToken()}`, "x-goog-user-project": p, "content-type": "application/json" },
    body: JSON.stringify({ config: { autoDecodingConfig: {}, model: "chirp_3", languageCodes: ["auto"], features: { enableAutomaticPunctuation: true } }, content: audio.toString("base64") }),
    signal: AbortSignal.timeout(25_000),
  });
  const j = (await res.json()) as { results?: { alternatives?: { transcript?: string }[]; languageCode?: string }[]; error?: { message?: string } };
  const secs = Math.max(1, Math.round(audio.length / 4000)); // ~32 kbps opus
  record({ provider: "google-speech", endpoint: "us-speech.googleapis.com chirp_3", model: "chirp3-stt", feature: "guide-listen", inTok: res.ok ? secs : 0, outTok: 0, ms: Date.now() - t0, status: res.status, note: j.error?.message?.slice(0, 120) });
  if (!res.ok) throw new Error(j.error?.message ?? `STT ${res.status}`);
  const r = j.results ?? [];
  return { transcript: r.map((x) => x.alternatives?.[0]?.transcript ?? "").join(" ").trim(), language: r[0]?.languageCode ?? null };
}
