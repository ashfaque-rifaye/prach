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
  { step: "frame", target: "steps", icon: "logo", title: "Seven steps, address to permit", body: "Pin, frame, read the site, plan, see it in 3D, check every rule, file. This sample plot in Velachery is already loaded so you can try each one." },
  { step: "frame", target: "map", icon: "frame", title: "This orange frame is the plot", body: "It sits on the pin you dropped. Drag a white corner onto a boundary stone, or drag inside the frame to slide it. It will not fold or collapse." },
  { step: "frame", target: "area", icon: "frame", title: "Area updates as you move it", body: "Side lengths and area in sq ft, sq m, grounds and cents. Type the patta / FMB dimensions if you have them." },
  { step: "frame", target: "geo", icon: "pin", title: "Every corner is geo-referenced", body: "Latitude and longitude for the pin, the centre and all four corners, ready for the survey sketch." },
  { step: "frame", target: "records", icon: "submit", title: "Survey number and owner", body: "Prach reads the survey and village for this point from TNGIS, then opens the patta record so the owner can be confirmed." },
  { step: "frame", target: "confirm", icon: "rules", title: "The customer confirms the plot", body: "One tick records that the owner agreed to this boundary before anything is designed." },
  { step: "site", target: "canvas", icon: "site", title: "What 100 m around allows", body: "Real streets and neighbours. The green box is exactly the volume the rules let you build on this plot." },
  { step: "plan", target: "canvas", icon: "plan", title: "Plans that already fit", body: "Generated to the rules for this plot. Edit walls here, ask the AI for another layout, or upload your architect's drawing." },
  { step: "plan", target: "upload", icon: "upload", title: "Already have a drawing?", body: "Photo, PDF or CAD. AI reads the rooms and the scale; you check each box." },
  { step: "twin", target: "canvas", icon: "twin", title: "Roof-off 3D twin", body: "Every room on its real street. Hover a room for its size, pick a floor, play the build month by month." },
  { step: "rules", target: "score", icon: "fix", title: "Every rule, with the fix", body: "What you can, what you cannot and what to do instead. Fix all applies every safe fix in one go." },
  { step: "submit", target: "canvas", icon: "authority", title: "File with the right office", body: "Form, drawings, documents and fees for GCC, CMDA, DTCP or Indore IMC, then track the officer's review live." },
  { step: "submit", target: "orb", icon: "ask", title: "Ask Prach anytime", body: "Tap the orb and speak or type. It explains rules, drafts new layouts and walks you through each step." },
];

export function Coach({ i, setI, go, step }: { i: number | null; setI: (n: number | null) => void; go: (s: StepId) => void; step: StepId }) {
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
  const pad = 8;
  const r = rect ? { x: rect.x - pad, y: rect.y - pad, w: rect.width + pad * 2, h: rect.height + pad * 2 } : null;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  // card next to the spotlight: right of it if there is room, else left, else below/above
  const CW = 340;
  let cx = vw / 2 - CW / 2,
    cy = vh / 2 - 110;
  if (r) {
    const big = r.w > vw * 0.5 || r.h > vh * 0.6;
    if (big) {
      cx = Math.min(vw - CW - 24, Math.max(24, r.x + r.w / 2 - CW / 2));
      cy = Math.min(vh - 260, r.y + Math.min(r.h * 0.22, 120));
    } else if (r.x + r.w + CW + 28 < vw) {
      cx = r.x + r.w + 18;
      cy = Math.min(vh - 260, Math.max(16, r.y));
    } else if (r.x - CW - 18 > 0) {
      cx = r.x - CW - 18;
      cy = Math.min(vh - 260, Math.max(16, r.y));
    } else {
      cx = Math.min(vw - CW - 16, Math.max(16, r.x));
      cy = r.y + r.h + 14 + 240 < vh ? r.y + r.h + 14 : Math.max(16, r.y - 254);
    }
  }
  const last = i === CUES.length - 1;
  return (
    <div className="fixed inset-0 z-[80]" aria-live="polite">
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          <mask id="coach-hole">
            <rect width="100%" height="100%" fill="#fff" />
            {r && <motion.rect animate={{ x: r.x, y: r.y, width: r.w, height: r.h }} transition={{ type: "spring", stiffness: 260, damping: 30 }} rx={18} fill="#000" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(31,22,14,.52)" mask="url(#coach-hole)" />
        {r && <motion.rect animate={{ x: r.x, y: r.y, width: r.w, height: r.h }} transition={{ type: "spring", stiffness: 260, damping: 30 }} rx={18} fill="none" stroke="#ffb27a" strokeWidth={2.5} className="coach-ring" />}
      </svg>
      <button className="absolute inset-0 cursor-default" aria-label="Close guide" onClick={() => setI(null)} />
      <AnimatePresence mode="wait">
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 10, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1, left: cx, top: cy }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          style={{ width: CW, left: cx, top: cy }}
          className="hero-amber absolute rounded-3xl p-5 shadow-2xl"
        >
          <div className="flex items-start gap-3">
            <Icon3D name={cue.icon} size={44} className="-ml-1 -mt-1" />
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[10.5px] text-[var(--p-accent)]">
                Guide · {i + 1}/{CUES.length}
              </p>
              <p className="mt-0.5 text-[16px] font-semibold leading-tight tracking-tight text-[#1f160e]">{cue.title}</p>
            </div>
            <button onClick={() => setI(null)} className="rounded-full p-1 text-[#6e5c4a] hover:bg-white/60" aria-label="Skip the guide">
              <X size={16} />
            </button>
          </div>
          <p className="mt-2.5 text-[13px] leading-relaxed text-[#3d2e21]">{cue.body}</p>
          <div className="mt-4 flex items-center gap-2">
            <div className="flex gap-1">
              {CUES.map((_, k) => (
                <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-5 bg-[var(--p-accent)]" : "w-1.5 bg-[rgba(90,55,20,.2)]"}`} />
              ))}
            </div>
            <div className="ml-auto flex gap-1.5">
              {i > 0 && (
                <button onClick={() => setI(i - 1)} className="p-btn h-9 w-9 justify-center p-0" aria-label="Back">
                  <ArrowLeft size={15} />
                </button>
              )}
              <button onClick={() => setI(last ? null : i + 1)} className="p-btn p-btn-accent h-9 px-4 text-[12.5px]">
                {last ? "Start building" : "Next"} {!last && <ArrowRight size={14} />}
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
