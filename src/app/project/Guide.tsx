"use client";

import { AiMark } from "@/components/AiMark";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mic, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { Orb, orbLevel, type OrbState } from "@/components/Orb";
import type { Derived, ProjectState } from "@/lib/project/project";
import { contextOf, localAnswer } from "./Assistant";
import { track } from "@/lib/analytics/track";

/**
 * The Prach guide: an orb you can tap and talk to. Answers come from the
 * project's own rule engine (always on); when AI is switched on, Claude Haiku
 * answers with the same facts and can act in the app (change the brief, pick a
 * layout, fix every rule, move between steps). Voice in and out is Google Chirp 3.
 */
const SUGGEST = ["Why would it be rejected?", "Make it 3 BHK with stilt parking", "Fix everything you can", "Show me the plan from the top", "What are the fees?", "Which documents do I need?"];

const HINT: Record<string, string> = {
  pin: "Search the address or tap the plot on the map. Tap me to ask anything.",
  frame: "Drag the white corners onto the boundary stones, or drag inside the frame to slide it.",
  site: "The green glass box is everything the rules let you build here.",
  plan: "Tell me what the client wants, like two 2 BHK flats with parking, and I will redraw the layouts.",
  twin: "Pick a floor on the left to lift the roof off. Hover a room for its size.",
  rules: "Say fix everything and I will apply every safe fix in one go.",
  submit: "Fill the sample documents, sign and file. I will track the officer's review.",
};

type Msg = { who: "you" | "prach"; text: string; ai?: boolean; acts?: string[] };
export type AgentAction = { type: string; [k: string]: unknown };

const describe = (a: AgentAction) =>
  a.type === "go"
    ? `Opened ${String(a.step)}`
    : a.type === "brief"
      ? `Brief: ${[a.bhk && `${a.bhk} BHK`, a.unitsPerFloor && `${a.unitsPerFloor === 2 ? "two flats" : "one home"} per floor`, a.storeys && `${a.storeys} floors`, a.stilt !== undefined && (a.stilt ? "stilt parking" : "home on ground")].filter(Boolean).join(", ")}`
      : a.type === "plan"
        ? `Picked option ${String(a.option)}`
        : a.type === "fixAll"
          ? "Applied every safe rule fix"
          : a.type === "view"
            ? `3D view: ${String(a.name)}`
            : "Started the guide";

export function Guide({ state, d, step }: { state: ProjectState; d: Derived; step: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [ai, setAi] = useState<boolean | null>(null);
  const [voice, setVoice] = useState<boolean | null>(null);
  const [speak, setSpeak] = useState(true);
  const [orb, setOrb] = useState<OrbState>("idle");
  const [hint, setHint] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const rec = useRef<{ stop: () => void } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    fetch("/api/assist")
      .then((r) => r.json())
      .then((j) => setAi(!!j.ai))
      .catch(() => setAi(false));
    fetch("/api/voice")
      .then((r) => r.json())
      .then((j) => setVoice(!!j.ready))
      .catch(() => setVoice(false));
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);
  useEffect(() => {
    const t = () => setOpen((o) => !o);
    window.addEventListener("prach-ask", t);
    return () => window.removeEventListener("prach-ask", t);
  }, []);
  // Other AI features (frame check, document check…) report through the guide, then and there.
  const sayRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    const on = (e: Event) => {
      const { text, speak: talk } = (e as CustomEvent<{ text: string; speak?: boolean }>).detail;
      setHint(text);
      window.setTimeout(() => setHint((h) => (h === text ? null : h)), 12000);
      if (talk) sayRef.current(text);
    };
    window.addEventListener("prach-hint", on);
    return () => window.removeEventListener("prach-hint", on);
  }, []);
  // A short hint each time the step changes: the guide walks alongside the user.
  useEffect(() => {
    if (open) return;
    const show = window.setTimeout(() => setHint(HINT[step] ?? null), 900);
    const hide = window.setTimeout(() => setHint(null), 5500);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [step, open]);

  const say = useCallback(
    async (text: string) => {
      if (!speak || !voice) return;
      try {
        const r = await fetch("/api/voice?op=tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
        if (!r.ok) return;
        const url = URL.createObjectURL(await r.blob());
        audio.current?.pause();
        const a = new Audio(url);
        audio.current = a;
        setOrb("speaking");
        const pulse = window.setInterval(() => (orbLevel.current = 0.3 + Math.random() * 0.5), 120);
        const done = () => {
          window.clearInterval(pulse);
          setOrb("idle");
          URL.revokeObjectURL(url);
        };
        a.onended = done;
        a.onerror = done;
        await a.play();
      } catch {
        setOrb("idle");
      }
    },
    [speak, voice],
  );

  useEffect(() => {
    sayRef.current = say;
  }, [say]);

  // Panels can hand the guide a request ("Tell the AI…" boxes).
  const askRef = useRef<(t: string) => void>(() => {});
  useEffect(() => {
    const on = (e: Event) => {
      setOpen(true);
      askRef.current((e as CustomEvent<string>).detail);
    };
    window.addEventListener("prach-ask-text", on);
    return () => window.removeEventListener("prach-ask-text", on);
  }, []);

  // Proactive: on the site step the guide reads the site out once per plot.
  const siteRead = useRef("");
  useEffect(() => {
    if (step !== "site" || !ai) return;
    const key = `${state.pin.lat.toFixed(5)},${state.pin.lng.toFixed(5)}`;
    if (siteRead.current === key) return;
    siteRead.current = key;
    fetch("/api/assist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: "In two short sentences, what should the owner know about this site before designing? Mention the road, the allowed height or floors, and any check like the airport or coast.", context: contextOf(state, d), step }) })
      .then((r) => r.json())
      .then((j: { answer?: string }) => {
        if (!j.answer) return;
        setHint(j.answer);
        setMsgs((m) => [...m, { who: "prach", text: j.answer!, ai: true }]);
        window.setTimeout(() => setHint((h) => (h === j.answer ? null : h)), 14000);
        sayRef.current(j.answer);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, ai]);

  const ask = async (text: string) => {
    if (!text.trim()) return;
    setQ("");
    setMsgs((m) => [...m, { who: "you", text }]);
    track("ask_prach", { ai: !!ai, step });
    if (!ai) {
      setMsgs((m) => [...m, { who: "prach", text: localAnswer(text, state, d) }]);
      return;
    }
    setOrb("thinking");
    try {
      const extra = `\nLayouts on offer: ${state.plans
        .filter((p) => p.source === "suggested")
        .map((p) => p.name)
        .join("; ")}. Brief: ${state.program.bhk} BHK, ${state.program.unitsPerFloor} home(s) per floor, ${state.program.storeys} floors, ${state.program.stilt ? "stilt parking" : "home on ground"}.`;
      const r = await fetch("/api/assist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: text, context: contextOf(state, d) + extra, step }) });
      const j = (await r.json()) as { answer?: string; actions?: AgentAction[] };
      const answer = j.answer ?? localAnswer(text, state, d);
      const acts = j.actions ?? [];
      if (acts.length) window.dispatchEvent(new CustomEvent("prach-agent", { detail: acts }));
      setMsgs((m) => [...m, { who: "prach", text: answer, ai: !!j.answer, acts: acts.map(describe) }]);
      setOrb("idle");
      say(answer);
    } catch {
      setMsgs((m) => [...m, { who: "prach", text: localAnswer(text, state, d) }]);
      setOrb("idle");
    }
  };

  useEffect(() => {
    askRef.current = ask;
  });

  const listen = async () => {
    if (rec.current) return rec.current.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let raf = 0;
      const meter = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        orbLevel.current = orbLevel.current * 0.6 + Math.min(1, Math.sqrt(sum / buf.length) * 4) * 0.4;
        raf = requestAnimationFrame(meter);
      };
      meter();
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      const cap = window.setTimeout(() => mr.state === "recording" && mr.stop(), 15000);
      mr.onstop = async () => {
        window.clearTimeout(cap);
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ctx.close();
        rec.current = null;
        setOrb("thinking");
        try {
          const r = await fetch("/api/voice?op=stt", { method: "POST", body: new Blob(chunks, { type: mr.mimeType || "audio/webm" }) });
          const j = (await r.json()) as { transcript?: string; error?: string };
          setOrb("idle");
          if (j.transcript) ask(j.transcript);
          else setMsgs((m) => [...m, { who: "prach", text: j.error ? `I could not hear that (${j.error}).` : "I did not catch that. Try again, a little closer to the mic." }]);
        } catch {
          setOrb("idle");
        }
      };
      mr.start();
      setOrb("listening");
      rec.current = { stop: () => mr.state === "recording" && mr.stop() };
    } catch {
      setMsgs((m) => [...m, { who: "prach", text: "The microphone is blocked. Allow it in the browser, or type instead." }]);
    }
  };

  return (
    <>
      <div data-coach="orb" className="fixed bottom-5 left-5 z-50 flex flex-row-reverse items-end gap-3 lg:bottom-6">
        <AnimatePresence>
          {hint && !open && (
            <motion.button
              initial={{ opacity: 0, x: 12, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 8 }}
              onClick={() => setOpen(true)}
              className="hero-amber mb-3 max-w-[260px] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-left text-[12.5px] leading-snug text-[#3d2e21] shadow-xl"
            >
              {hint}
            </motion.button>
          )}
        </AnimatePresence>
        <button onClick={() => setOpen((o) => !o)} className="relative grid h-[68px] w-[68px] place-items-center rounded-full transition hover:scale-105" aria-label={open ? "Close the Prach guide" : "Ask Prach"}>
          <Orb state={orb} size={68} />
          {open && <X size={16} className="absolute right-0 top-0 rounded-full bg-[var(--p-ink)] p-0.5 text-white" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="hero-amber fixed bottom-[96px] left-4 z-50 flex max-h-[72vh] w-[min(400px,calc(100vw-32px))] flex-col overflow-hidden rounded-[26px]"
          >
            <div className="flex items-center gap-3 border-b border-white/50 px-4 py-3">
              <Orb state={orb} size={44} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[14px] font-semibold text-[#1f160e]">
                  Prach guide <AiMark size="xs" />
                </p>
                <p className="text-[11px] text-[#6e5c4a]">
                  {orb === "listening" ? "Listening… tap stop when done" : orb === "thinking" ? "Thinking…" : orb === "speaking" ? "Speaking" : ai ? `Claude Haiku · acts in the app${voice ? " · Chirp 3 HD voice" : ""}` : "Rule engine answers with this project's numbers"}
                </p>
              </div>
              {voice && (
                <button
                  onClick={() => {
                    audio.current?.pause();
                    setSpeak((v) => !v);
                  }}
                  className="rounded-full p-1.5 text-[#6e5c4a] hover:bg-white/60"
                  aria-label={speak ? "Mute voice replies" : "Speak replies"}
                >
                  {speak ? <Volume2 size={16} /> : <VolumeX size={16} />}
                </button>
              )}
            </div>
            <div className="p-scroll min-h-[170px] flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {msgs.length === 0 && (
                <>
                  <p className="text-[12.5px] text-[#3d2e21]">Ask in English, Tamil or Hindi. I can explain the rules and change the design for you.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUGGEST.map((x) => (
                      <button key={x} onClick={() => ask(x)} className="rounded-full bg-white/70 px-3 py-1.5 text-left text-[12px] ring-1 ring-white hover:bg-white">
                        {x}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`max-w-[92%] whitespace-pre-line rounded-2xl px-3 py-2 text-[12.5px] leading-snug ${m.who === "you" ? "ml-auto bg-[var(--p-ink)] text-white" : "bg-white/75 text-[#1f160e]"}`}>
                  {m.text}
                  {m.acts?.map((a) => (
                    <span key={a} className="mt-1.5 flex items-center gap-1.5 rounded-lg bg-[rgba(47,158,111,.12)] px-2 py-1 text-[11px] font-semibold text-[var(--p-pass)]">
                      ✓ {a}
                    </span>
                  ))}
                  {m.ai && <span className="mt-1 block text-[10px] text-[#8a7560]">Claude · confirm with the authority</span>}
                </div>
              ))}
              <div ref={end} />
            </div>
            <form
              className="flex items-center gap-2 border-t border-white/50 p-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(q);
              }}
            >
              {voice && (
                <button type="button" onClick={listen} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${orb === "listening" ? "bg-[var(--p-fail)] text-white" : "bg-white/80 text-[#3d2e21]"}`} aria-label={orb === "listening" ? "Stop" : "Speak"}>
                  {orb === "listening" ? <Square size={14} className="fill-current" /> : <Mic size={16} />}
                </button>
              )}
              <input className="p-input h-10 bg-white/80" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask, or say what to change…" />
              <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--p-accent)] text-white" aria-label="Send">
                <Send size={15} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
