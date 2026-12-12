import { BudgetError } from "@/lib/ai/meter";
import { chirpStt, chirpTts, geminiTts, voiceReady } from "@/lib/ai/voice";

/**
 * Voice for the Prach guide.
 * GET                         → { ready }
 * POST ?op=tts  {text, lang}  → audio/mpeg (guide: Chirp 3 HD Aoede at 0.97, like Jugnu; film styles: Gemini TTS)
 * POST ?op=stt  <audio bytes> → { transcript, language } (Chirp 3)
 */
export const maxDuration = 40;
const hits = new Map<string, number[]>();

export async function GET() {
  return Response.json({ ready: voiceReady() });
}

export async function POST(req: Request) {
  if (!voiceReady()) return Response.json({ error: "Voice is switched off" }, { status: 503 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 60) return Response.json({ error: "Too many voice requests, try again shortly" }, { status: 429 });
  hits.set(ip, [...recent, now]);
  const op = new URL(req.url).searchParams.get("op");
  try {
    if (op === "tts") {
      const { text, lang, style, voice, rate } = (await req.json().catch(() => ({}))) as { text?: string; lang?: string; style?: string; voice?: string; rate?: number };
      if (!text?.trim()) return Response.json({ error: "No text" }, { status: 400 });
      const l = lang && /^[a-z]{2}-IN$/.test(lang) ? lang : "en-IN";
      // The in-app guide speaks like Jugnu's assistant: Chirp 3 HD "Aoede", en-IN, rate 0.97
      // (Gemini's voice only as a fallback). Film narration ("narrator"/"launch") keeps Gemini TTS.
      const film = style === "narrator" || style === "launch";
      const audio = style === "chirp"
        ? await chirpTts(text, l, voice)
        : film
        ? await geminiTts(text, l, style, { voice, rate }).catch((e) => {
            if (e instanceof BudgetError) throw e;
            return chirpTts(text, l);
          })
        : await chirpTts(text, l).catch((e) => {
            if (e instanceof BudgetError) throw e;
            return geminiTts(text, l, "guide", {});
          });
      return new Response(new Uint8Array(audio), { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });
    }
    if (op === "stt") {
      const buf = Buffer.from(await req.arrayBuffer());
      if (buf.length < 800) return Response.json({ transcript: "", language: null });
      if (buf.length > 3_000_000) return Response.json({ error: "Clip too long" }, { status: 413 });
      return Response.json(await chirpStt(buf));
    }
    return Response.json({ error: "op must be tts or stt" }, { status: 400 });
  } catch (e) {
    if (e instanceof BudgetError) return Response.json({ error: e.message }, { status: 402 });
    return Response.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Voice failed" }, { status: 502 });
  }
}
