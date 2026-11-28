"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowRight, Play } from "lucide-react";

/**
 * Opening hero: a golden-hour film of a miniature Chennai neighbourhood
 * (Google Flow, Veo 3.1 Fast, from our own still) inside a rounded frame,
 * with the frosted headline card on top. The live 3D street follows below.
 */
export function HeroFilm() {
  const ref = useRef<HTMLElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [film, setFilm] = useState(false);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.08]);
  const lift = useTransform(scrollYProgress, [0, 1], [0, -80]);
  const fade = useTransform(scrollYProgress, [0, 0.7], [1, 0]);

  useEffect(() => {
    const v = vid.current;
    if (!v) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    v.play().catch(() => {});
  }, []);

  return (
    <section ref={ref} className="relative h-[100svh] min-h-[620px] px-3 pb-3 pt-[76px] sm:px-5 sm:pb-5">
      <div className="hero-frame relative h-full overflow-hidden rounded-[28px] sm:rounded-[34px]">
        <motion.div style={{ scale }} className="absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/hero/living-city.jpg" alt="" className={`absolute inset-0 h-full w-full object-cover ${film ? "opacity-0" : "kenburns opacity-100"} transition-opacity duration-1000`} />
          <video
            ref={vid}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${film ? "opacity-100" : "opacity-0"}`}
            poster="/media/hero/living-city.jpg"
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
            onPlaying={() => setFilm(true)}
          >
            <source src="/media/hero/living-city.webm" type="video/webm" />
            <source src="/media/hero/living-city.mp4" type="video/mp4" />
          </video>
        </motion.div>
        {/* golden-hour grade: warm light from the top right, soft umber vignette */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_85%_10%,rgba(255,190,110,.22),transparent_55%)] mix-blend-soft-light" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(140%_100%_at_50%_45%,transparent_55%,rgba(60,38,20,.38))]" />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[60%] bg-gradient-to-r from-[rgba(40,26,14,.28)] to-transparent" />

        {/* headline card */}
        <motion.div style={{ y: lift, opacity: fade }} className="absolute inset-x-4 top-[12%] sm:left-10 sm:right-auto sm:top-[16%] sm:w-[560px]">
          <motion.div initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1], delay: 0.15 }} className="hero-amber rounded-[26px] p-6 sm:p-9">
            <span className="inline-flex items-center gap-2 rounded-full bg-[rgba(255,248,236,.72)] px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#4b3a2a] ring-1 ring-white/60">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--p-accent)] opacity-70" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--p-accent)]" />
              </span>
              Now active in Chennai · Indore
            </span>
            <h1 className="mt-4 font-serif text-[44px] leading-[0.98] tracking-[-0.02em] text-[#1f160e] sm:text-[66px]">
              From an address
              <br />
              to a permit.
            </h1>
            <p className="mt-4 max-w-[40ch] text-[15px] leading-relaxed text-[#3d2e21]">Get your building permit in India digitally. Prach turns your address into a plan that passes every rule, files it with the authority, and proves it was built that way.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/project" className="p-btn p-btn-accent h-12 px-6 text-[14.5px] shadow-[0_10px_30px_-10px_rgba(201,90,51,.8)]">
                Start a project <ArrowRight size={16} />
              </Link>
              <a href="#street" className="p-btn h-12 border-white/60 bg-[rgba(255,248,236,.55)] px-6 text-[14.5px] backdrop-blur">
                Watch it happen <Play size={14} className="fill-current" />
              </a>
            </div>
          </motion.div>
        </motion.div>

        <p className="pointer-events-none absolute bottom-3 right-4 text-[10.5px] text-white/75">AI illustration · Google Flow</p>
      </div>
    </section>
  );
}
