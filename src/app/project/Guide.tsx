"use client";

import { AiMark } from "@/components/AiMark";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Keyboard, Mic, Send, Square, Volume2, VolumeX, X } from "lucide-react";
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

/** What the guide says aloud when you arrive on a step, with voice guidance on. */
const TALK: Record<string, string> = {
  pin: "Let's start. Type the address, or tap your plot on the map. Say 'use the Indore sample' to try one.",
  frame: "Now drag the four corners onto the boundary. I keep each corner's GPS point. Say 'next' when it fits.",
  site: "Here's what stands within a hundred metres, and what the rules let you build. Say 'next' to plan the house.",
  plan: "Tell me who will live here, like 'three BHK, two floors', and I'll redraw the layouts. Say 'next' for 3D.",
  twin: "This is your house on its street. Say 'top view' or 'front view', or 'next' to check the rules.",
  rules: "Every rule is checked. Say 'fix everything' and I'll apply each safe fix. Then 'next' to file.",
  submit: "Last step: documents, signature and filing. I'll track the officer's review for you.",
};
const ORDER = ["pin", "frame", "site", "plan", "twin", "rules", "submit"] as const;

/**
 * Intent from plain words, so the guide can act even when the AI is off or
 * replies without actions: steps, views, the brief, layouts, fixes.
 */
export function localIntent(text: string, step: string): AgentAction[] {
  const t = text.toLowerCase();
  const out: AgentAction[] = [];
  const i = ORDER.indexOf(step as (typeof ORDER)[number]);
  if (/\b(next|continue|go on|aage|agla)\b/.test(t) && i >= 0 && i < ORDER.length - 1) out.push({ type: "go", step: ORDER[i + 1] });
  else if (/\b(back|previous|peeche)\b/.test(t) && i > 0) out.push({ type: "go", step: ORDER[i - 1] });
  const steps: [RegExp, string][] = [
    [/\b(pin|address)\b/, "pin"],
    [/\b(frame|corner|boundary)\b/, "frame"],
    [/\b(site|100 ?m|around|neighbou?r)/, "site"],
    [/\b(plan|layout|floor plan)\b/, "plan"],
    [/\b(3d|twin|model)\b/, "twin"],
    [/\b(rules?|check)\b/, "rules"],
    [/\b(submit|file|approval|permit)\b/, "submit"],
  ];
  if (!out.length && /\b(open|go to|show|take me|jump)\b/.test(t)) for (const [re, st] of steps) if (re.test(t)) {
    out.push({ type: "go", step: st });
    break;
  }
  const view = t.match(/\b(top|aerial|front|rear|street|context)\b(?: view)?/);
  if (view && /\bview|from the|camera|look\b/.test(t)) out.push({ type: "view", name: view[1] });
  const brief: AgentAction = { type: "brief" };
  const bhk = t.match(/([123])\s*-?\s*bhk/);
  if (bhk) brief.bhk = Number(bhk[1]);
  if (/two (flats|homes|units)|2 (flats|homes|units)|two per floor/.test(t)) brief.unitsPerFloor = 2;
  if (/one (home|flat|unit) per floor|single (home|flat)/.test(t)) brief.unitsPerFloor = 1;
  const fl = t.match(/\b([1-4]|one|two|three|four)\s*(floors|storeys|stories)\b/);
  if (fl) brief.storeys = { one: 1, two: 2, three: 3, four: 4 }[fl[1]] ?? Number(fl[1]);
  if (/stilt|parking below|car park/.test(t)) brief.stilt = true;
  if (/home on (the )?ground|no stilt/.test(t)) brief.stilt = false;
  if (Object.keys(brief).length > 1) out.push(brief);
  const opt = t.match(/\boption ([abc])\b/);
  if (opt) out.push({ type: "plan", option: opt[1].toUpperCase() });
  if (/fix (everything|all|it)|make it (pass|compliant)/.test(t)) out.push({ type: "fixAll" });
  if (/\b(tour|walk me through|show me around)\b/.test(t)) out.push({ type: "guide" });
  return out;
}

type Msg = { who: "you" | "prach"; text: string; ai?: boolean; acts?: string[] };
export type AgentAction = { type: string; [k: string]: unknown };

const describe = (a: AgentAction) =>
  a.type === "go"
    ? `Opened ${({ pin: "Pin", frame: "Frame", site: "Site", plan: "Plan", twin: "3D", rules: "Rules", submit: "Approval" } as Record<string, string>)[String(a.step)] ?? String(a.step)}`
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
  const [mode, setMode] = useState<"talk" | "chat">("chat");
  // Voice guidance through the journey: the guide speaks on every step (on once the user chooses Talk).
  const [walk, setWalk] = useState(false);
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
      if (!speak) return;
      const browserSay = () => {
        // Free fallback: the browser's own voice (works with AI off)
        if (!("speechSynthesis" in window)) return;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "en-IN";
        u.rate = 1.02;
        const v = window.speechSynthesis.getVoices().find((x) => /en[-_]IN/i.test(x.lang)) ?? window.speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
        if (v) u.voice = v;
        setOrb("speaking");
        const pulse = window.setInterval(() => (orbLevel.current = 0.3 + Math.random() * 0.5), 120);
        u.onend = u.onerror = () => {
          window.clearInterval(pulse);
          setOrb("idle");
        };
        window.speechSynthesis.speak(u);
      };
      if (!voice) return browserSay();
      try {
        const r = await fetch("/api/voice?op=tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
        if (!r.ok) return browserSay();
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

  // The guide walks the journey aloud: on each step it says what to do and what to say next.
  useEffect(() => {
    if (!walk || !TALK[step]) return;
    const t = window.setTimeout(() => sayRef.current(TALK[step]), 700);
    return () => window.clearTimeout(t);
  }, [step, walk]);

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
    const local = localIntent(text, step);
    const act = (acts: AgentAction[]) => {
      if (!acts.length) return;
      window.dispatchEvent(new CustomEvent("prach-agent", { detail: acts }));
    };
    if (!ai) {
      act(local);
      const answer = local.length ? `Done: ${local.map(describe).join(", ").toLowerCase()}.` : localAnswer(text, state, d);
      setMsgs((m) => [...m, { who: "prach", text: local.length ? answer : localAnswer(text, state, d), acts: local.map(describe) }]);
      if (local.length || mode === "talk" || walk) say(local.length ? answer : localAnswer(text, state, d).split("\n")[0]);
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
      // The AI's actions, or the words' plain intent when it named none.
      const acts = j.actions?.length ? j.actions : local;
      act(acts);
      setMsgs((m) => [...m, { who: "prach", text: answer, ai: !!j.answer, acts: acts.map(describe) }]);
      setOrb("idle");
      say(answer);
    } catch {
      act(local);
      setMsgs((m) => [...m, { who: "prach", text: localAnswer(text, state, d), acts: local.map(describe) }]);
      setOrb("idle");
    }
  };

  useEffect(() => {
    askRef.current = ask;
  });

  const listen = async () => {
    if (rec.current) return rec.current.stop();
    type SR = { lang: string; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void };
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Rec = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!voice && Rec) {
      // Free fallback: the browser's own speech recognition
      const r = new Rec();
      r.lang = "en-IN";
      r.interimResults = false;
      let heard = "";
      r.onresult = (e) => (heard = Array.from(e.results).map((x) => x[0].transcript).join(" "));
      r.onend = () => {
        rec.current = null;
        setOrb("idle");
        if (heard) ask(heard);
      };
      r.onerror = () => {
        rec.current = null;
        setOrb("idle");
      };
      r.start();
      setOrb("listening");
      const pulse = window.setInterval(() => (orbLevel.current = 0.2 + Math.random() * 0.4), 140);
      rec.current = {
        stop: () => {
          window.clearInterval(pulse);
          r.stop();
        },
      };
      return;
    }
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

  const last = [...msgs].reverse().find((m) => m.who === "prach");
  const lastYou = [...msgs].reverse().find((m) => m.who === "you");
  const status = orb === "listening" ? "Listening… tap to stop" : orb === "thinking" ? "Thinking…" : orb === "speaking" ? "Speaking" : "Tap the orb and talk";

  return (
    <>
      <div data-coach="orb" className="fixed bottom-[88px] left-3 z-50 flex flex-row-reverse items-end gap-2.5 lg:bottom-5 lg:left-4">
        <AnimatePresence>
          {hint && !open && (
            <motion.button
              initial={{ opacity: 0, x: 12, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 8 }}
              onClick={() => setOpen(true)}
              className="hero-amber mb-2 max-w-[250px] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-left text-[12.5px] leading-snug text-[#3d2e21] shadow-xl"
            >
              {hint}
            </motion.button>
          )}
        </AnimatePresence>
        <div className="flex flex-col items-center gap-1">
          <button onClick={() => setOpen((o) => !o)} className="relative grid h-[52px] w-[52px] place-items-center rounded-full transition hover:scale-105" aria-label={open ? "Close the Prach guide" : "Ask Prach"}>
            <Orb state={orb} size={52} />
            {open && <X size={14} className="absolute -right-0.5 -top-0.5 rounded-full bg-[var(--p-ink)] p-0.5 text-white" />}
          </button>
          {!open && (
            <div className="flex overflow-hidden rounded-full bg-[rgba(255,250,242,.9)] text-[#3d2e21] shadow-md ring-1 ring-black/5">
              <button
                onClick={() => {
                  setMode("talk");
                  setOpen(true);
                  setWalk(true);
                }}
                className="grid h-6 w-7 place-items-center hover:bg-white"
                aria-label="Talk to Prach"
                title="Talk"
              >
                <Mic size={12} />
              </button>
              <button
                onClick={() => {
                  setMode("chat");
                  setOpen(true);
                }}
                className="grid h-6 w-7 place-items-center border-l border-black/5 hover:bg-white"
                aria-label="Chat with Prach"
                title="Chat"
              >
                <Keyboard size={12} />
              </button>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="hero-amber fixed bottom-[168px] left-3 z-50 flex max-h-[min(70vh,calc(100svh-190px))] lg:bottom-[84px] lg:left-4 lg:max-h-[70vh] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-[24px]"
          >
            <div className="flex items-center gap-2.5 border-b border-white/50 px-3.5 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[14px] font-semibold text-[#1f160e]">
                  Prach guide <AiMark size="xs" />
                </p>
                <p className="truncate text-[11px] text-[#6e5c4a]">{ai ? `Claude Haiku · acts in the app${voice ? " · Chirp 3 HD voice" : " · browser voice"}` : "Rule engine · acts in the app · browser voice"}</p>
              </div>
              {/* Talk | Chat */}
              <div className="flex rounded-full bg-white/60 p-0.5 text-[12px] font-semibold">
                {(
                  [
                    ["talk", "Talk", <Mic key="m" size={13} />],
                    ["chat", "Chat", <Keyboard key="k" size={13} />],
                  ] as const
                ).map(([k, l, icon]) => (
                  <button
                    key={k}
                    onClick={() => {
                      setMode(k);
                      if (k === "talk") setWalk(true);
                    }}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 transition ${mode === k ? "bg-[var(--p-ink)] text-white" : "text-[#3d2e21]"}`}
                  >
                    {icon} {l}
                  </button>
                ))}
              </div>
              <button
                onClick={() => {
                  audio.current?.pause();
                  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
                  setSpeak((v) => !v);
                }}
                className="rounded-full p-1.5 text-[#6e5c4a] hover:bg-white/60"
                aria-label={speak ? "Mute voice replies" : "Speak replies"}
              >
                {speak ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </button>
            </div>

            {mode === "talk" ? (
              <div className="flex flex-col items-center px-5 pb-5 pt-4 text-center">
                <button onClick={listen} className="relative grid place-items-center transition hover:scale-[1.03]" aria-label={orb === "listening" ? "Stop listening" : "Talk"}>
                  <Orb state={orb} size={132} />
                  {orb === "listening" && <Square size={18} className="absolute fill-[#d63c52] text-[#d63c52]" />}
                </button>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[#8a7560]">{status}</p>
                {lastYou && <p className="mt-3 text-[12.5px] italic text-[#6e5c4a]">&ldquo;{lastYou.text}&rdquo;</p>}
                <p className="mt-2 min-h-[40px] text-[14px] leading-snug text-[#1f160e]">{last?.text.split("\n")[0] ?? TALK[step] ?? ""}</p>
                {last?.acts?.map((a) => (
                  <span key={a} className="mt-1.5 rounded-lg bg-[rgba(47,158,111,.12)] px-2 py-1 text-[11px] font-semibold text-[var(--p-pass)]">
                    ✓ {a}
                  </span>
                ))}
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {["Next", "Fix everything", "Top view", "Make it 3 BHK"].map((x) => (
                    <button key={x} onClick={() => ask(x)} className="rounded-full bg-white/70 px-3 py-1 text-[11.5px] ring-1 ring-white hover:bg-white">
                      {x}
                    </button>
                  ))}
                </div>
                <label className="mt-4 flex items-center gap-2 text-[12px] text-[#3d2e21]">
                  <input type="checkbox" checked={walk} onChange={(e) => setWalk(e.target.checked)} className="accent-[var(--p-accent)]" />
                  Guide me aloud through every step
                </label>
              </div>
            ) : (
              <>
                <div className="p-scroll min-h-[170px] flex-1 space-y-2 overflow-y-auto px-4 py-3">
                  {msgs.length === 0 && (
                    <>
                      <p className="text-[12.5px] text-[#3d2e21]">Ask in English or Hindi. I explain the rules and change the design for you: try &ldquo;next&rdquo;, &ldquo;3 BHK on two floors&rdquo; or &ldquo;fix everything&rdquo;.</p>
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
                  <button type="button" onClick={listen} className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${orb === "listening" ? "bg-[var(--p-fail)] text-white" : "bg-white/80 text-[#3d2e21]"}`} aria-label={orb === "listening" ? "Stop" : "Speak"}>
                    {orb === "listening" ? <Square size={14} className="fill-current" /> : <Mic size={16} />}
                  </button>
                  <input autoFocus className="p-input h-10 bg-white/80" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask, or say what to change…" />
                  <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--p-accent)] text-white" aria-label="Send">
                    <Send size={15} />
                  </button>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
