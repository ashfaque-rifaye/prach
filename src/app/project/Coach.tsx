"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Icon3D, type Icon3DName } from "@/components/Icon3D";
import type { StepId } from "./Project";

/**
 * Onboarding cues: a spotlight on the real control plus a short card that says
 * what it is and what to do with it, walked through on a sample plot.
 */
export interface Cue {
  step: StepId;
  target: string;
  icon: Icon3DName;
  title: string;
  body: string;
}

export const CUES: Cue[] = [
  { step: "frame", target: "steps", icon: "logo", title: "Seven steps to the permit, then After the permit", body: "Pin, frame, read the site, plan, see it in 3D, check every rule, file. Then five checks keep the build to the approved plan. A sample plot is already loaded so you can try each one; at the end you start your own." },
  { step: "frame", target: "map", icon: "frame", title: "This orange frame is the plot", body: "It sits on the pin you dropped. Drag a white corner onto a boundary stone, or drag inside the frame to slide it. It will not fold or collapse." },
  { step: "frame", target: "area", icon: "frame", title: "Area updates as you move it", body: "Side lengths and area in sq ft, sq m, grounds and cents. Type the dimensions from the land record (patta / khasra map) if you have them." },
  { step: "frame", target: "geo", icon: "pin", title: "Every corner is geo-referenced", body: "Latitude and longitude for the pin, the centre and all four corners, ready for the survey sketch." },
  { step: "frame", target: "records", icon: "submit", title: "Survey number and owner", body: "Prach reads the survey (khasra) number and village for this point from the state land map, TNGIS in Tamil Nadu or MP Bhulekh in Madhya Pradesh, then opens the land record so the owner can be confirmed." },
  { step: "frame", target: "confirm", icon: "rules", title: "The customer confirms the plot", body: "One tick records that the owner agreed to this boundary before anything is designed." },
  { step: "site", target: "canvas", icon: "site", title: "What 100 m around allows", body: "Real streets and neighbours. The green box is exactly the volume the rules let you build on this plot." },
  { step: "plan", target: "canvas", icon: "plan", title: "Plans that already fit", body: "Generated to the rules for this plot. Drag walls or whole rooms, type sizes, add a pooja or a toilet, or just tell the AI: “make bedroom 1 bigger”. Undo any time." },
  { step: "plan", target: "upload", icon: "upload", title: "Already have a drawing?", body: "Photo, PDF or CAD. AI reads the rooms and the scale; you check each box." },
  { step: "twin", target: "canvas", icon: "twin", title: "Roof-off 3D twin", body: "Every room on its real street. Pick a floor to lift the roof off, stand at a window and play a day at home. Rest the camera and it turns into a photo-quality render." },
  { step: "rules", target: "score", icon: "fix", title: "Every rule, with the fix", body: "What you can, what you cannot and what to do instead. Fix all applies every safe fix in one go." },
  { step: "submit", target: "canvas", icon: "authority", title: "File with the right office", body: "Form, drawings, documents and fees for GCC, CMDA, DTCP or Indore IMC, then track the officer's review live." },
  { step: "submit", target: "orb", icon: "ask", title: "Ask Prach anytime", body: "Tap the orb and speak or type. It explains rules, drafts new layouts and walks you through each step." },
];

export function Coach({ i, setI, go, step, onFinish }: { i: number | null; setI: (n: number | null) => void; go: (s: StepId) => void; step: StepId; onFinish?: () => void }) {
  const cue = i === null ? null : CUES[i];
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (cue && cue.step !== step) go(cue.step);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  useLayoutEffect(() => {
    if (!cue) return;
    let raf = 0;
    const find = () => {
      const el = document.querySelector(`[data-coach="${cue.target}"]`) as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.width > 0) {
          if (!rect || Math.abs(r.x - rect.x) + Math.abs(r.y - rect.y) + Math.abs(r.width - rect.width) > 1) {
            if (r.bottom < 60 || r.top > window.innerHeight - 60) el.scrollIntoView({ block: "center", behavior: "smooth" });
            setRect(r);
          }
        }
      } else if (rect) setRect(null);
      raf = requestAnimationFrame(find);
    };
    raf = requestAnimationFrame(find);
    return () => cancelAnimationFrame(raf);
  }, [cue, rect]);

  useEffect(() => {
    if (!cue) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") setI(null);
      if (e.key === "ArrowRight" && i !== null) setI(i + 1 < CUES.length ? i + 1 : null);
      if (e.key === "ArrowLeft" && i) setI(i - 1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [cue, i, setI]);

  if (!cue || i === null) return null;
  const pad = 10;
  const r = rect ? { x: rect.x - pad, y: rect.y - pad, w: rect.width + pad * 2, h: rect.height + pad * 2 } : null;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const CW = 380,
    CH = 270;
  // Place the callout beside the spotlight with room for a leader line.
  let cx = vw / 2 - CW / 2,
    cy = vh / 2 - CH / 2;
  if (r) {
    const big = r.w > vw * 0.5 || r.h > vh * 0.6;
    if (big) {
      cx = Math.min(vw - CW - 28, Math.max(28, r.x + r.w - CW - 40));
      cy = Math.min(vh - CH - 28, Math.max(28, r.y + 60));
    } else if (r.x + r.w + CW + 90 < vw) {
      cx = r.x + r.w + 70;
      cy = Math.min(vh - CH - 20, Math.max(20, r.y + r.h / 2 - CH / 2));
    } else if (r.x - CW - 90 > 0) {
      cx = r.x - CW - 70;
      cy = Math.min(vh - CH - 20, Math.max(20, r.y + r.h / 2 - CH / 2));
    } else {
      cx = Math.min(vw - CW - 16, Math.max(16, r.x + r.w / 2 - CW / 2));
      cy = r.y + r.h + 60 + CH < vh ? r.y + r.h + 60 : Math.max(16, r.y - CH - 60);
    }
  }
  // leader line: from the spotlight edge to the nearest callout edge
  const big = !!r && (r.w > vw * 0.5 || r.h > vh * 0.6);
  const from = r ? (big ? { x: r.x + r.w * 0.5, y: r.y + r.h * 0.45 } : { x: cx > r.x + r.w ? r.x + r.w : cx + CW < r.x ? r.x : r.x + r.w / 2, y: cx > r.x + r.w || cx + CW < r.x ? r.y + r.h / 2 : cy > r.y ? r.y + r.h : r.y }) : null;
  const to = { x: from && from.x < cx ? cx : from && from.x > cx + CW ? cx + CW : cx + CW / 2, y: from && from.y < cy ? cy + 34 : cy + CH - 34 };
  const mid = from ? { x: (from.x + to.x) / 2, y: from.y } : null;
  const last = i === CUES.length - 1;
  const n = String(i + 1).padStart(2, "0");
  return (
    <div className="fixed inset-0 z-[80]" aria-live="polite">
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          <mask id="coach-hole">
            <rect width="100%" height="100%" fill="#fff" />
            {r && <motion.rect animate={{ x: r.x, y: r.y, width: r.w, height: r.h }} transition={{ type: "spring", stiffness: 240, damping: 30 }} rx={20} fill="#000" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(22,14,8,.7)" mask="url(#coach-hole)" />
        {r && (
          <>
            <motion.rect animate={{ x: r.x, y: r.y, width: r.w, height: r.h }} transition={{ type: "spring", stiffness: 240, damping: 30 }} rx={20} fill="none" stroke="#ffb27a" strokeWidth={3} />
            <motion.rect animate={{ x: r.x - 6, y: r.y - 6, width: r.w + 12, height: r.h + 12, opacity: [0.7, 0, 0.7] }} transition={{ opacity: { duration: 2.2, repeat: Infinity }, default: { type: "spring", stiffness: 240, damping: 30 } }} rx={24} fill="none" stroke="#ffb27a" strokeWidth={2} />
          </>
        )}
        {from && mid && (
          <motion.path key={i} d={`M ${from.x} ${from.y} Q ${mid.x} ${mid.y} ${to.x} ${to.y}`} fill="none" stroke="#ffb27a" strokeWidth={2} strokeDasharray="1 0" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease: "easeOut", delay: 0.15 }} />
        )}
        {from && <circle cx={from.x} cy={from.y} r={6} fill="#ffb27a" stroke="#1f160e" strokeWidth={2} />}
      </svg>
      <button className="absolute inset-0 cursor-default" aria-label="Close guide" onClick={() => setI(null)} />
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 14, scale: 0.97, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          style={{ width: CW, left: cx, top: cy }}
          className="absolute overflow-hidden rounded-[26px] bg-[#1f160e] text-[#fbf3e6] shadow-[0_30px_80px_-20px_rgba(0,0,0,.7)] ring-1 ring-white/10"
        >
          <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-[#e0734a]/35 blur-3xl" />
          <div className="relative p-6">
            <div className="flex items-start gap-3">
              <span className="font-serif text-[54px] leading-[0.8] text-[#ffb27a]">{n}</span>
              <div className="min-w-0 flex-1 pt-1">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-white/55">
                  Guided tour · {i + 1} of {CUES.length}
                </p>
                <p className="mt-1 text-[19px] font-semibold leading-tight tracking-tight">{cue.title}</p>
              </div>
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[#fbf3e6]">
                <Icon3D name={cue.icon} size={38} />
              </span>
            </div>
            <p className="mt-3 text-[14px] leading-relaxed text-white/80">{cue.body}</p>
            <div className="mt-5 flex gap-1">
              {CUES.map((_, k) => (
                <span key={k} className={`h-1 flex-1 rounded-full transition-colors ${k <= i ? "bg-[#ffb27a]" : "bg-white/15"}`} />
              ))}
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button onClick={() => setI(null)} className="rounded-full px-3 py-2 text-[12.5px] text-white/60 hover:text-white">
                Skip tour
              </button>
              <span className="hidden font-mono text-[10px] text-white/35 sm:inline">← → esc</span>
              <div className="ml-auto flex gap-1.5">
                {i > 0 && (
                  <button onClick={() => setI(i - 1)} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Back">
                    <ArrowLeft size={15} />
                  </button>
                )}
                {last ? (
                  <button
                    onClick={() => {
                      setI(null);
                      onFinish?.();
                    }}
                    className="flex h-10 items-center gap-1.5 rounded-full bg-[#e0734a] px-5 text-[13px] font-semibold text-white hover:bg-[#c95a33]"
                  >
                    Start my own project <ArrowRight size={14} />
                  </button>
                ) : (
                  <button onClick={() => setI(i + 1)} className="flex h-10 items-center gap-1.5 rounded-full bg-[#e0734a] px-5 text-[13px] font-semibold text-white hover:bg-[#c95a33]">
                    Next <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
