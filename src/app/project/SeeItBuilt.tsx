"use client";

import { useEffect, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import { MapPin, Sparkles, X } from "lucide-react";
import type { TwinHandle } from "./TwinCanvas";
import type { ViewName } from "./twin";
import { useMedia } from "@/lib/media";

/**
 * "See it built", inside the 3D view: the camera moves to an angle, the live 3D frame is captured,
 * Prach reads the street around the plot, and the realistic version of that same frame wipes in
 * over it. The realistic images are AI illustrations made from this design's own 3D frames; the
 * model and drawings stay the source of truth.
 */
type Angle = { k: string; label: string; view: ViewName; photo: (id: string) => string; plate?: (id: string) => string };

const ANGLES: Angle[] = [
  { k: "corner", label: "Corner", view: "aerial", photo: (id) => `/media/project/${id}-34.jpg`, plate: (id) => `/media/project/${id}-34-plate.jpg` },
  { k: "street", label: "From the street", view: "street", photo: (id) => `/media/project/${id}-street-street.jpg` },
  { k: "front", label: "Front", view: "front", photo: (id) => `/media/project/${id}-street-front.jpg` },
  { k: "above", label: "From above", view: "aerial", photo: (id) => `/media/project/${id}-street-aerial.jpg` },
];

const READS = ["Street View around the plot", "Neighbours' heights and colours", "This design, floor by floor", "Indore light, late afternoon"];

export function useSeeItBuilt(placeId: string | null) {
  return useMedia(...(placeId ? [ANGLES[0].photo(placeId), ANGLES[1].photo(placeId)] : []));
}

export function SeeItBuilt({ twin, placeId, area, coords, onClose }: { twin: RefObject<TwinHandle | null>; placeId: string; area: string; coords: string; onClose: () => void }) {
  const [angle, setAngle] = useState(0);
  const [phase, setPhase] = useState<"read" | "reveal" | "done">("read");
  const [still, setStill] = useState<string>(() => ANGLES[0].plate?.(placeId) ?? "");
  const a = ANGLES[angle];

  // A new angle (or plot) starts again at "read". Reset while rendering, not inside the effect.
  // Keep the last frame on screen until the new one is ready, so switching angles never flashes dark.
  const shot = `${angle}|${placeId}`;
  const [shown, setShown] = useState(shot);
  if (shown !== shot) {
    setShown(shot);
    setPhase("read");
    if (a.plate) setStill(a.plate(placeId));
  }

  useEffect(() => {
    let stop = false;
    const timers: number[] = [];
    if (!a.plate) {
      twin.current?.view(a.view);
      const t = window.setTimeout(() => {
        if (stop) return;
        const s = twin.current?.stills([a.view], 1280) ?? {};
        if (s[a.view]) setStill(s[a.view]);
      }, 700);
      timers.push(t);
    }
    const t1 = window.setTimeout(() => !stop && setPhase("reveal"), 2600);
    const t2 = window.setTimeout(() => !stop && setPhase("done"), 4000);
    timers.push(t1, t2);
    return () => {
      stop = true;
      timers.forEach((x) => window.clearTimeout(x));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [angle, placeId]);

  return (
    <motion.div data-coach="see-built" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`absolute inset-0 z-30 overflow-hidden ${still ? "bg-[#1a120d]" : "bg-transparent"}`}>
      {/* the live 3D frame */}
      {still && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={still} alt="Live 3D frame of the design" className="absolute inset-0 h-full w-full object-cover" />
      )}
      {/* the realistic version wipes in over the same frame */}
      <motion.div
        key={a.k}
        className="absolute inset-0"
        initial={{ clipPath: "inset(0 100% 0 0)" }}
        animate={{ clipPath: phase === "read" ? "inset(0 100% 0 0)" : "inset(0 0% 0 0)" }}
        transition={{ duration: 1.3, ease: [0.65, 0, 0.35, 1] }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={a.photo(placeId)} alt={`How it could look when built: ${a.label.toLowerCase()}`} className="h-full w-full object-cover" />
      </motion.div>
      {phase === "reveal" && <motion.span className="absolute inset-y-0 w-[3px] bg-white shadow-[0_0_24px_6px_rgba(255,180,120,.8)]" initial={{ left: "0%" }} animate={{ left: "100%" }} transition={{ duration: 1.3, ease: [0.65, 0, 0.35, 1] }} />}

      {/* reading the street */}
      <AnimatePresence>
        {phase === "read" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute left-5 top-5 w-[340px] rounded-2xl bg-[#120c09]/85 p-4 text-white backdrop-blur-md">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              <Sparkles size={15} className="text-[#ffb36b]" /> Picturing it built
            </p>
            <p className="mt-0.5 flex items-center gap-1 font-mono text-[10.5px] text-white/60">
              <MapPin size={11} /> {area} · {coords}
            </p>
            <ul className="mt-3 space-y-1.5">
              {READS.map((r, i) => (
                <motion.li key={r} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.45 }} className="flex items-center gap-2 text-[12.5px]">
                  <span className="grid size-4 place-items-center rounded-full bg-[#2fb36a] text-[9px]">✓</span> {r}
                </motion.li>
              ))}
            </ul>
            <span className="mt-3 block h-1 overflow-hidden rounded-full bg-white/10">
              <motion.span className="block h-full bg-gradient-to-r from-[#ffb36b] to-[#ff6a3d]" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: 2.5, ease: "linear" }} />
            </span>
          </motion.div>
        )}
      </AnimatePresence>
      {/* scan line while reading */}
      {phase === "read" && <motion.span className="pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-[#ffb36b]/25 to-transparent" initial={{ top: "-15%" }} animate={{ top: "105%" }} transition={{ duration: 2.4, ease: "linear" }} />}

      {/* labels */}
      <div className="absolute left-4 right-4 top-4 flex justify-end">
        <button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-black/55 text-white hover:bg-black/70" aria-label="Back to the 3D model">
          <X size={16} />
        </button>
      </div>
      {phase === "done" && (
        <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="absolute left-5 top-5 rounded-full bg-black/60 px-3 py-1.5 font-mono text-[11px] text-white/90">
          {area} · AI illustration from this 3D model
        </motion.p>
      )}
      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-[#120c09]/80 p-1 backdrop-blur-md">
        {ANGLES.map((x, i) => (
          <button key={x.k} onClick={() => setAngle(i)} className={`h-9 rounded-full px-4 text-[12.5px] font-semibold transition ${i === angle ? "bg-white text-[#2b211a]" : "text-white/75 hover:text-white"}`}>
            {x.label}
          </button>
        ))}
      </div>
    </motion.div>
  );
}

