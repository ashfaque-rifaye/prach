"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Box, Clapperboard, Image as ImageIcon } from "lucide-react";
import { StreetTwin } from "./StreetTwin";
import { PhotoStreet } from "./PhotoStreet";
import { MEDIA, useMedia } from "@/lib/media";

/**
 * Home street: a cinematic fly-in (AI illustration, if the video exists) plays
 * once the street scrolls into view, then hands over to the live 3D twin. A
 * toggle switches to the photoreal plate with hotspots when that plate exists.
 */
export function StreetShowcase() {
  const hasPhoto = useMedia(MEDIA.streetPlan, MEDIA.streetPlanBoxes);
  const hasFilm = useMedia(MEDIA.flyin);
  const [view, setView] = useState<"3d" | "photo">("3d");
  const [filmDone, setFilmDone] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);

  // Start the film only when at least 40% of the street is on screen.
  useEffect(() => {
    if (!hasFilm || filmDone) return;
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const v = film.current;
        if (!v) return;
        if (e.isIntersecting) v.play().catch(() => setFilmDone(true));
        else v.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasFilm, filmDone]);

  const showFilm = hasFilm && !filmDone && view === "3d";

  return (
    <div ref={wrap} className="relative">
      <div className="absolute right-3 top-3 z-20 flex items-center gap-2 sm:right-5 sm:top-5">
        {hasFilm && filmDone && view === "3d" && (
          <button
            onClick={() => setFilmDone(false)}
            className="flex h-10 items-center gap-1.5 rounded-full bg-black/40 px-3 text-[12px] font-medium ring-1 ring-white/15 backdrop-blur-md hover:bg-black/55"
          >
            <Clapperboard size={13} /> Replay flight
          </button>
        )}
        {hasPhoto && (
          <div className="flex rounded-full bg-black/40 p-1 ring-1 ring-white/15 backdrop-blur-md">
            {(
              [
                ["3d", "Live 3D", Box],
                ["photo", "Photoreal", ImageIcon],
              ] as const
            ).map(([v, label, Icon]) => (
              <button key={v} onClick={() => setView(v)} className="relative flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium">
                {view === v && <motion.span layoutId="street-view" className="absolute inset-0 rounded-full bg-white/20" />}
                <Icon size={13} className="relative" />
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {view === "3d" ? <StreetTwin className="h-[440px] sm:h-[560px]" /> : <PhotoStreet />}
      <AnimatePresence>
        {showFilm && (
          <motion.div
            key="film"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, filter: "blur(10px)", scale: 1.04 }}
            transition={{ duration: 1.1 }}
            className="absolute inset-0 z-10 cursor-pointer overflow-hidden rounded-[26px] bg-black"
            onClick={() => setFilmDone(true)}
          >
            <video ref={film} src={MEDIA.flyin} muted playsInline preload="auto" onEnded={() => setFilmDone(true)} className="h-full w-full object-cover" />
            <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[10px] text-white/80 backdrop-blur">
              AI illustration · tap to skip to the live twin
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
