"use client";

import { GenVisual } from "./GenVisual";
import type { VisualSpec } from "@/lib/ai/assistReply";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Keyboard, MessageCircle, Mic, Send, Square, Volume2, VolumeX, X } from "lucide-react";
import { Orb, orbLevel, type OrbState } from "@/components/Orb";
import type { Derived, ProjectState } from "@/lib/project/project";
import { contextOf, localAnswer } from "./Assistant";
import { applyRoomEdit, parseRoomEdit, type RoomEdit } from "@/lib/project/planEdit";
import type { Plan } from "@/lib/project/plan";
import { vastuPlan } from "@/lib/project/vastu";
import { track } from "@/lib/analytics/track";

/**
 * The Prach guide: an orb you can tap and talk to. Answers come from the
 * project's own rule engine (always on); when AI is switched on, Claude Haiku
 * answers with the same facts and can act in the app (change the brief, pick a
 * layout, fix every rule, move between steps). Voice in and out is Google Chirp 3.
 */
const SUGGEST = ["Why would it be rejected?", "Make it 3 BHK with stilt parking", "Fix everything you can", "Show me the plan from the top", "What are the fees?", "Which documents do I need?"];

const HINT: Record<string, string> = {
  pin: "Tap where you're standing, or type the address.",
  frame: "Drag the corners onto the boundary stones.",
  site: "The green box is everything the rules let you build here.",
  plan: "Tell me what you need, or drag any wall yourself.",
  twin: "Pick a floor on the left to lift the roof off.",
  rules: "Say fix everything, and I'll apply every safe fix.",
  submit: "Sign and file. I'll track the officer's review for you.",
  build: "Five checks keep the house to its permit. AI flags, a person decides.",
};

/** What the guide says aloud when you arrive on a step, with voice guidance on. */
const TALK: Record<string, string> = {
  pin: "Let's start. Type the address, or tap your plot on the map. Say 'use the Indore sample' to try one.",
  frame: "Now drag the four corners onto the boundary. I keep each corner's GPS point. Say 'next' when it fits.",
  site: "Here's what stands within a hundred metres, and what the rules let you build. Say 'next' to plan the house.",
  plan: "Tell me who will live here, like 'three BHK, two floors', and I'll redraw the layouts. Say 'next' for 3D.",
  twin: "This is your house on its street. Say 'top view' or 'front view', or 'next' to check the rules.",
  rules: "Every rule is checked. Say 'fix everything' and I'll apply each safe fix. Then 'next' to file.",
  submit: "Last step to the permit: documents, signature and filing. I'll track the officer's review. Say 'next' for after the permit.",
  build: "After the permit, five checks: the owner's stage photos, Sky watch, City eyes, an AR ghost scan at completion, and the utility gate. AI flags drift; a person decides.",
};
const ORDER = ["pin", "frame", "site", "plan", "twin", "rules", "submit", "build"] as const;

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
    // before "permit", so "after the permit" lands on stage 8, not on filing
    [/\b(after (the )?permit|stage (8|eight)|monitor(ing)? (the )?construction)\b/, "build"],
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
  if (/\bvaa?stu\b/.test(t)) out.push({ type: "vastu" });
  const room = Object.keys(brief).length > 1 ? null : parseRoomEdit(text);
  if (room) out.push({ ...room, local: true });
  return out;
}

type Msg = { who: "you" | "prach"; text: string; ai?: boolean; acts?: string[]; visual?: VisualSpec; model?: string };
export type AgentAction = { type: string; [k: string]: unknown };

const describe = (a: AgentAction) =>
  a.type === "go"
    ? `Opened ${({ pin: "Pin", frame: "Frame", site: "Site", plan: "Plan", twin: "3D", rules: "Rules", submit: "Approval", build: "After the permit" } as Record<string, string>)[String(a.step)] ?? String(a.step)}`
    : a.type === "brief"
      ? `Brief: ${[a.bhk && `${a.bhk} BHK`, a.unitsPerFloor && `${a.unitsPerFloor === 2 ? "two flats" : "one home"} per floor`, a.storeys && `${a.storeys} floors`, a.stilt !== undefined && (a.stilt ? "stilt parking" : "home on ground")].filter(Boolean).join(", ")}`
      : a.type === "plan"
        ? `Picked option ${String(a.option)}`
        : a.type === "fixAll"
          ? "Applied every safe rule fix"
          : a.type === "view"
            ? `3D view: ${String(a.name)}`
            : a.type === "roomDone"
              ? `Plan: ${String(a.did)}`
              : a.type === "roomFail"
                ? `Not changed: ${String(a.error)}`
                : "Started the guide";

/**
 * Room edits are worked out here, against the plan on screen, so the reply can say
 * truthfully whether they worked. Several edits in one request build on each other.
 * Edits guessed from plain words that name no real room are dropped quietly.
 */
export function resolveRoomEdits(acts: AgentAction[], plan: Plan, roadBearing = 0): AgentAction[] {
  let cur = plan;
  const out: AgentAction[] = [];
  const home = plan.floors.find((f) => f.use === "home")?.level;
  for (const a of acts) {
    if (a.type === "vastu") {
      const v = vastuPlan(cur, roadBearing);
      if (!v.floors.length) {
        out.push({ type: "roomFail", error: `already as Vastu-friendly as these rooms allow (${v.before}/10)` });
        continue;
      }
      cur = v.plan;
      v.floors.forEach((f, i) => out.push({ type: "roomDone", level: f.level, floor: f, did: i ? `${f.label} follows the same layout` : `Vastu score ${v.before} to ${v.after} out of 10: ${v.moves.join(", ")}` }));
      continue;
    }
    if (a.type !== "room") {
      out.push(a);
      continue;
    }
    const r = applyRoomEdit(cur, a as unknown as RoomEdit, home);
    if ("error" in r) {
      if (!a.local) out.push({ type: "roomFail", error: r.error });
      continue;
    }
    cur = { ...cur, floors: cur.floors.map((f) => (f.level === r.level ? r.floor : f)) };
    out.push({ type: "roomDone", level: r.level, floor: r.floor, did: r.did });
  }
  return out;
}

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
    const phone = window.innerWidth < 1024;
    const text = phone && step === "twin" ? "Pick a floor at the top to lift the roof off. Tap a room for its size." : HINT[step] ?? null;
    const show = window.setTimeout(() => setHint(text), 900);
    const hide = window.setTimeout(() => setHint(null), 5500);
    return () => {
      window.clearTimeout(show);
      window.clearTimeout(hide);
    };
  }, [step, open]);

  const sayId = useRef(0);
  const say = useCallback(
    async (text: string) => {
      if (!speak) return;
      const browserSay = () => {
        // Free fallback: the browser's own voice (works with AI off)
        if (!("speechSynthesis" in window)) return;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = "en-IN";
        u.rate = 1.0;
        u.pitch = 1.05;
        // Best natural female English voice available: Indian English first, "Natural"/"Online" neural voices
        // (Edge, Windows) and Google's voices over the old robotic ones.
        const all = window.speechSynthesis.getVoices().filter((x) => /^en/i.test(x.lang));
        const score = (x: SpeechSynthesisVoice) =>
          (/en[-_]IN/i.test(x.lang) ? 40 : /en[-_]GB/i.test(x.lang) ? 10 : 0) +
          (/natural|online|neural/i.test(x.name) ? 30 : 0) +
          (/google/i.test(x.name) ? 15 : 0) +
          (/neerja|heera|ananya|swara|aria|jenny|sonia|libby|female|zira|samantha|karen|moira|tessa|veena/i.test(x.name) ? 25 : 0) -
          (/male\b|david|mark|ravi|prabhat|george|daniel|guy|ryan/i.test(x.name) && !/female/i.test(x.name) ? 50 : 0);
        const v = all.sort((a, b) => score(b) - score(a))[0];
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
      // Gemini's voice takes a few seconds per request, so the first sentence is voiced on its own and
      // starts playing while the rest is still being made; every piece is requested at once.
      const parts = (text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [text]).map((x) => x.trim()).filter(Boolean);
      const chunks = parts.length > 1 ? [parts[0], ...(parts.slice(1).join(" ").match(/.{1,420}(?:[.!?]["”’)]*\s|$)/g) ?? []).map((x) => x.trim()).filter(Boolean)] : parts;
      const my = ++sayId.current;
      audio.current?.pause();
      const loads = chunks.map((c) =>
        fetch("/api/voice?op=tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: c }) })
          .then((r) => (r.ok ? r.blob() : null))
          .catch(() => null),
      );
      let pulse = 0;
      try {
        for (let i = 0; i < loads.length; i++) {
          const blob = await loads[i];
          if (my !== sayId.current) return;
          if (!blob) {
            if (i === 0) return browserSay();
            break;
          }
          const url = URL.createObjectURL(blob);
          const a = new Audio(url);
          audio.current = a;
          setOrb("speaking");
          if (!pulse) pulse = window.setInterval(() => (orbLevel.current = 0.3 + Math.random() * 0.5), 120);
          await new Promise<void>((res) => {
            a.onended = a.onerror = a.onpause = () => res();
            a.play().catch(() => res());
          });
          URL.revokeObjectURL(url);
          if (my !== sayId.current || a.currentTime < a.duration - 0.05) break; // stopped or interrupted
        }
      } finally {
        window.clearInterval(pulse);
        if (my === sayId.current) setOrb("idle");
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
    const local = resolveRoomEdits(localIntent(text, step), d.plan, d.measure.bearing);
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
      const j = (await r.json()) as { answer?: string; actions?: AgentAction[]; visual?: VisualSpec; model?: string };
      // Moving to another step or fixing every rule only when the words ask for it; the model sometimes adds them unasked.
      const wantsGo = /\b(go|open|next|back|take me|move on|show me the|step)\b/i.test(text);
      const wantsFix = /\b(fix|pass|compliant|approvable)\b/i.test(text);
      const asked = (j.actions ?? []).filter((a) => (a.type !== "go" || wantsGo) && (a.type !== "fixAll" || wantsFix));
      const aiActs = asked.length ? resolveRoomEdits(asked, d.plan, d.measure.bearing) : [];
      // A plain room edit ("make bedroom 1 bigger", "swap kitchen and dining") is done exactly as asked, at once;
      // the AI may add other actions but not swap the layout underneath it.
      const localRooms = local.filter((a) => a.type === "roomDone");
      const acts = localRooms.length ? [...localRooms, ...aiActs.filter((a) => a.type !== "roomDone" && a.type !== "roomFail" && a.type !== "plan")] : aiActs.length ? aiActs : local;
      const aiDidRoom = aiActs.some((a) => a.type === "roomDone");
      const answer = localRooms.length && !aiDidRoom ? `Done. ${localRooms.map((a) => String(a.did)).join("; ")}. Every rule is checked again.` : (j.answer ?? localAnswer(text, state, d));
      act(acts);
      setMsgs((m) => [...m, { who: "prach", text: answer, ai: !!j.answer, acts: acts.map(describe), visual: j.visual, model: j.model }]);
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
  const status = orb === "listening" ? "Listening… tap to stop" : orb === "thinking" ? "Thinking…" : orb === "speaking" ? "Speaking…" : "Tap the orb to talk";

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
              className="hint-bubble mb-2 max-w-[260px] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-left text-[13px] leading-snug text-[#2a1d12]"
            >
              <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#c45a2c]">Prach says</span>
              {hint}
            </motion.button>
          )}
        </AnimatePresence>
        {/* The guide: the orb in a fine turning colour ring (tap it to talk), its name and live status, and a chat button to type. */}
        <div className="guide-dock flex items-center gap-2.5 rounded-full p-1.5 pr-1.5" data-state={orb}>
          <button
            onClick={() => {
              if (open) return setOpen(false);
              setMode("talk");
              setOpen(true);
              setWalk(true);
            }}
            className="guide-ring relative grid h-[50px] w-[50px] shrink-0 place-items-center rounded-full transition hover:scale-105"
            aria-label={open ? "Close the Prach guide" : "Talk to Prach"}
            title={open ? "Close" : "Tap to talk"}
          >
            <span className="guide-ring-glow" aria-hidden />
            <span className="relative grid h-[45px] w-[45px] place-items-center overflow-hidden rounded-full bg-[#fbf1e3]">
              <Orb state={orb} size={54} />
            </span>
            {open && <X size={14} className="absolute -right-0.5 -top-0.5 rounded-full bg-[var(--p-ink)] p-0.5 text-white" />}
          </button>
          {!open && (
            <>
              <button
                onClick={() => {
                  setMode("chat");
                  setOpen(true);
                }}
                className="min-w-0 text-left leading-tight"
                aria-label="Open the Prach guide"
              >
                <span className="flex items-center gap-1 whitespace-nowrap text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--p-ink)]">
                  Ask Prach <span className="guide-spark" aria-label="AI">✦</span>
                </span>
                <span className="guide-status mt-0.5 block whitespace-nowrap text-[11px]">{status}</span>
              </button>
              <button
                onClick={() => {
                  setMode("chat");
                  setOpen(true);
                }}
                className="ml-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--p-accent)] text-white shadow-[0_6px_14px_-6px_rgba(201,90,51,.8)] transition hover:bg-[var(--p-accent-2)]"
                aria-label="Chat with Prach"
                title="Type a message"
              >
                <MessageCircle size={17} />
              </button>
            </>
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
                  Prach guide <span className="guide-spark" aria-label="AI">✦</span>
                </p>
                <p className="truncate text-[11px] text-[#6e5c4a]">{ai ? `Claude Haiku · acts in the app${voice ? " · Gemini voice" : " · browser voice"}` : "Rule engine · acts in the app · browser voice"}</p>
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
                      {m.visual && <GenVisual v={m.visual} model={m.model} facts={`${state.program.bhk} BHK, ${state.program.storeys} floors, ${d.feas.heightM} m tall, plot ${state.proposal.plotWidthM} x ${state.proposal.plotDepthM} m, on a narrow residential street`} />}
                      {m.ai && <span className="mt-1 block text-[10px] text-[#8a7560]">{m.model?.startsWith("gemini") ? "Gemini" : "Claude"} · confirm with the authority</span>}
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
