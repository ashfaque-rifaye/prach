"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, LayoutGroup, motion } from "motion/react";

/**
 * Opening welcome that explains the name, in about two seconds.
 * Prach = pramāṇa (Sanskrit: proof) + check. The two words appear; the
 * letters that are not in the name lift away; "Pra" and "ch" glide together
 * (transform-only, so it never jitters) and a check mark is drawn under it.
 * Plays once per browser session. The heavy 3D below waits until it is done.
 */
type Tok = { id: string; t: string; keep: boolean; to?: string };
const TOKS: Tok[] = [
  { id: "pra", t: "Pra", keep: true },
  { id: "mana", t: "māṇa", keep: false },
  { id: "plus", t: "+", keep: false },
  { id: "ch", t: "Ch", keep: true, to: "ch" },
  { id: "eck", t: "eck", keep: false },
];
const EASE = [0.22, 1, 0.36, 1] as const;

export function Welcome() {
  const [show, setShow] = useState(true);
  const [stage, setStage] = useState(0); // 0 words · 1 merge · 2 name + check

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("prach-welcome") === "1";
    } catch {}
    const done = () => {
      setShow(false);
      try {
        sessionStorage.setItem("prach-welcome", "1");
      } catch {}
      (window as unknown as { __prachIntroDone?: boolean }).__prachIntroDone = true;
      window.dispatchEvent(new Event("prach-intro-done"));
    };
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = window.setTimeout(done, 0);
      return () => window.clearTimeout(t);
    }
    document.documentElement.style.overflow = "hidden";
    const t1 = window.setTimeout(() => setStage(1), 1150);
    const t2 = window.setTimeout(() => setStage(2), 1750);
    const t3 = window.setTimeout(done, 2700);
    return () => [t1, t2, t3].forEach((t) => window.clearTimeout(t));
  }, []);

  useEffect(() => {
    if (!show) document.documentElement.style.overflow = "";
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="welcome"
          className="fixed inset-0 z-[200] grid place-items-center overflow-hidden"
          style={{ background: "radial-gradient(110% 80% at 50% 0%, #f8e2c0 0%, #f2e7d7 50%, #ead9c1 100%)" }}
          exit={{ opacity: 0, transition: { duration: 0.55, ease: EASE } }}
        >
          <div className="relative flex flex-col items-center px-6 text-center" style={{ willChange: "transform" }}>
            <motion.div initial={{ scale: 0.6, opacity: 0, y: 14 }} animate={{ scale: stage === 2 ? 1.04 : 1, opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 22 }} className="relative">
              <div className="absolute inset-[-26%] rounded-full bg-[radial-gradient(circle,rgba(255,168,90,.55),transparent_68%)]" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/logo-512.png" alt="Prach" width={104} height={104} className="relative drop-shadow-[0_18px_30px_rgba(70,40,15,.35)]" />
            </motion.div>

            {/* Pramāṇa + Check → Prach : only transforms and opacity, laid out by FLIP */}
            <LayoutGroup>
              <div className="relative mt-8 flex items-baseline justify-center font-serif text-[54px] leading-none tracking-[-0.02em] text-[#1f160e] sm:text-[88px]">
                <AnimatePresence mode="popLayout" initial={false}>
                  {TOKS.filter((k) => stage === 0 || k.keep).map((k, i) => (
                    <motion.span
                      key={k.id}
                      layout="position"
                      className={`inline-block whitespace-pre ${k.keep ? "" : "text-[#b08f72]"} ${k.id === "plus" ? "mx-[0.22em] font-sans font-light" : ""}`}
                      initial={{ opacity: 0, y: 22 }}
                      animate={{ opacity: 1, y: 0, transition: { duration: 0.55, delay: stage === 0 ? 0.15 + i * 0.07 : 0, ease: EASE } }}
                      exit={{ opacity: 0, y: -18, transition: { duration: 0.32, ease: EASE } }}
                      transition={{ layout: { duration: 0.6, ease: EASE } }}
                    >
                      {stage >= 1 && k.to ? k.to : k.t}
                    </motion.span>
                  ))}
                </AnimatePresence>
              </div>
            </LayoutGroup>

            <div className="relative mt-4 h-14 w-[min(560px,90vw)]">
              <AnimatePresence mode="wait">
                {stage === 0 ? (
                  <motion.div key="gloss" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.55 } }} exit={{ opacity: 0, transition: { duration: 0.2 } }} className="flex justify-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-[#7a6450]">
                    <span>pramāṇa · Sanskrit for proof</span>
                    <span className="opacity-40">+</span>
                    <span>check</span>
                  </motion.div>
                ) : (
                  <motion.div key="meaning" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col items-center">
                    <svg width="96" height="20" viewBox="0 0 96 20" aria-hidden>
                      <motion.path d="M4 11 L32 17 L92 3" fill="none" stroke="#e0734a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, ease: "easeOut", delay: 0.15 }} />
                    </svg>
                    <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.45 }} className="mt-2 text-[12px] uppercase tracking-[0.26em] text-[#6e5c4a]">
                      Proof, checked · address to permit
                    </motion.p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** True once the welcome has finished (or was skipped). */
export function useIntroDone() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if ((window as unknown as { __prachIntroDone?: boolean }).__prachIntroDone) {
      const t = window.setTimeout(() => setDone(true), 0);
      return () => window.clearTimeout(t);
    }
    const on = () => setDone(true);
    window.addEventListener("prach-intro-done", on);
    return () => window.removeEventListener("prach-intro-done", on);
  }, []);
  return done;
}
