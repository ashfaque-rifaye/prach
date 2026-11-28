"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

/**
 * Opening welcome that explains the name. Prach = pramāṇa (Sanskrit: proof,
 * measure) + check. The two words appear, the letters that are not in the name
 * fold away, "Pra" and "ch" slide together, and a check mark is drawn under
 * the result while the hero film buffers. Plays once per browser session.
 */
type Tok = { t: string; keep: boolean; low?: string };
const TOKS: Tok[] = [
  { t: "Pra", keep: true },
  { t: "māṇa", keep: false },
  { t: " + ", keep: false },
  { t: "C", keep: true, low: "c" },
  { t: "h", keep: true },
  { t: "eck", keep: false },
];

export function Welcome() {
  const [show, setShow] = useState(true);
  const [stage, setStage] = useState(0); // 0 words · 1 fold · 2 name + check
  const [fill, setFill] = useState(0);

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("prach-welcome") === "1";
    } catch {}
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = window.setTimeout(() => setShow(false), 0);
      return () => window.clearTimeout(t);
    }
    document.documentElement.style.overflow = "hidden";
    const t1 = window.setTimeout(() => setStage(1), 2600);
    const t2 = window.setTimeout(() => setStage(2), 3500);
    const t0 = performance.now();
    let ready = false;
    const onReady = () => (ready = true);
    window.addEventListener("prach-hero-ready", onReady);
    let raf = 0;
    const MIN = 5000;
    const tick = (now: number) => {
      const el = now - t0;
      setFill(Math.min(1, ready ? el / MIN : Math.min(0.9, el / 6000)));
      if ((ready && el >= MIN) || el > 7000) {
        setFill(1);
        window.setTimeout(() => setShow(false), 280);
        try {
          sessionStorage.setItem("prach-welcome", "1");
        } catch {}
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("prach-hero-ready", onReady);
    };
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
          style={{ background: "radial-gradient(120% 90% at 70% 0%, #f7d9ac 0%, #f1e6d5 45%, #e9d6bb 100%)" }}
          exit={{ clipPath: "inset(0 0 100% 0 round 0 0 40px 40px)" }}
          transition={{ duration: 0.9, ease: [0.76, 0, 0.24, 1] }}
        >
          <motion.div className="absolute -left-40 -top-40 h-[70vh] w-[70vh] rounded-full bg-[#ffc27a] opacity-50 blur-[90px]" animate={{ x: [0, 80, 0], y: [0, 40, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} />
          <motion.div className="absolute -bottom-40 -right-40 h-[60vh] w-[60vh] rounded-full bg-[#e0734a] opacity-30 blur-[90px]" animate={{ x: [0, -60, 0] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }} />

          <div className="relative flex flex-col items-center px-6 text-center">
            <motion.div initial={{ scale: 0.4, y: 40, opacity: 0, rotate: -12 }} animate={{ scale: stage === 2 ? 1 : 0.82, y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 180, damping: 14, delay: 0.1 }} className="relative">
              <motion.div className="absolute inset-[-30%] rounded-full bg-[#ffb36b] blur-2xl" initial={{ opacity: 0 }} animate={{ opacity: stage === 2 ? 0.7 : 0.3 }} transition={{ duration: 0.8 }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/logo-512.png" alt="Prach" width={120} height={120} className="relative drop-shadow-[0_24px_40px_rgba(70,40,15,.45)]" />
            </motion.div>

            {/* Pramāṇa + Check  →  Prach */}
            <div className="mt-7 flex items-end justify-center font-serif text-[52px] leading-none tracking-[-0.02em] text-[#1f160e] sm:text-[84px]">
              {TOKS.map((k, i) => (
                <motion.span
                  key={i}
                  className={`inline-block overflow-hidden whitespace-nowrap ${k.keep ? "" : "text-[#a5866a]"}`}
                  initial={{ opacity: 0, y: 30 }}
                  animate={stage >= 1 && !k.keep ? { opacity: 0, maxWidth: 0, y: 0 } : { opacity: 1, y: 0, maxWidth: 400 }}
                  transition={stage >= 1 ? { duration: 0.7, ease: [0.76, 0, 0.24, 1] } : { duration: 0.6, delay: 0.35 + i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                >
                  {k.low && stage >= 1 ? k.low : k.t}
                </motion.span>
              ))}
            </div>

            {/* glosses under the words, then the meaning */}
            <div className="relative mt-4 h-12 w-[min(560px,90vw)]">
              <AnimatePresence mode="wait">
                {stage < 2 ? (
                  <motion.div key="gloss" initial={{ opacity: 0 }} animate={{ opacity: stage === 0 ? 1 : 0.25 }} exit={{ opacity: 0 }} transition={{ delay: stage === 0 ? 0.9 : 0 }} className="flex justify-center gap-10 font-mono text-[11.5px] uppercase tracking-[0.2em] text-[#6e5c4a]">
                    <span>pramāṇa · proof (Sanskrit)</span>
                    <span>check</span>
                  </motion.div>
                ) : (
                  <motion.div key="meaning" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="flex flex-col items-center">
                    <svg width="120" height="22" viewBox="0 0 120 22" className="-mt-1">
                      <motion.path d="M4 12 L44 19 L116 3" fill="none" stroke="#e0734a" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease: "easeOut" }} />
                    </svg>
                    <p className="mt-1 text-[12.5px] uppercase tracking-[0.24em] text-[#6e5c4a]">Proof, checked · from an address to a permit</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="mt-6 h-[3px] w-48 overflow-hidden rounded-full bg-[rgba(90,55,20,.12)]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#f3a957] to-[#e0734a]" style={{ width: `${fill * 100}%` }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
