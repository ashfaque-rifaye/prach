"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";

/**
 * Opening welcome: the clay mark lands, the wordmark writes itself, a warm
 * line fills while the hero film buffers, then the curtain lifts into the hero.
 * Plays once per browser session.
 */
const WORD = "Prach".split("");

export function Welcome() {
  const [show, setShow] = useState(true);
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
    const t0 = performance.now();
    let ready = false;
    const onReady = () => (ready = true);
    window.addEventListener("prach-hero-ready", onReady);
    let raf = 0;
    const tick = (now: number) => {
      const el = now - t0;
      // at least 2.1 s of ceremony, at most 4 s waiting on the film
      const p = Math.min(1, ready ? el / 2100 : Math.min(0.88, el / 3200));
      setFill(p);
      if ((ready && el >= 2100) || el > 4000) {
        setFill(1);
        setTimeout(() => setShow(false), 260);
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
          {/* drifting warm light */}
          <motion.div className="absolute -left-40 -top-40 h-[70vh] w-[70vh] rounded-full bg-[#ffc27a] opacity-50 blur-[90px]" animate={{ x: [0, 80, 0], y: [0, 40, 0] }} transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }} />
          <motion.div className="absolute -bottom-40 -right-40 h-[60vh] w-[60vh] rounded-full bg-[#e0734a] opacity-30 blur-[90px]" animate={{ x: [0, -60, 0] }} transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }} />

          <div className="relative flex flex-col items-center">
            <motion.div initial={{ scale: 0.4, y: 40, opacity: 0, rotate: -12 }} animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 180, damping: 14, delay: 0.1 }} className="relative">
              <motion.div className="absolute inset-[-30%] rounded-full bg-[#ffb36b] blur-2xl" initial={{ opacity: 0 }} animate={{ opacity: [0, 0.7, 0.35] }} transition={{ duration: 1.6, delay: 0.3 }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icons/logo-512.png" alt="Prach" width={132} height={132} className="relative drop-shadow-[0_24px_40px_rgba(70,40,15,.45)]" />
            </motion.div>
            <div className="mt-6 flex overflow-hidden font-serif text-[64px] leading-none tracking-[-0.02em] text-[#1f160e] sm:text-[84px]">
              {WORD.map((c, i) => (
                <motion.span key={i} initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 0.7, delay: 0.55 + i * 0.07, ease: [0.16, 1, 0.3, 1] }}>
                  {c}
                </motion.span>
              ))}
            </div>
            <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.1, duration: 0.6 }} className="mt-3 text-[13px] uppercase tracking-[0.28em] text-[#6e5c4a]">
              From an address to a permit
            </motion.p>
            <div className="mt-8 h-[3px] w-48 overflow-hidden rounded-full bg-[rgba(90,55,20,.12)]">
              <div className="h-full rounded-full bg-gradient-to-r from-[#f3a957] to-[#e0734a]" style={{ width: `${fill * 100}%` }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
