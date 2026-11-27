"use client";

import { motion } from "motion/react";
import { useState } from "react";
import { CompareSlider } from "./CompareSlider";
import { VIEWS_MEDIA, VIEW_KEYS, useMedia, type ViewKey } from "@/lib/media";

/**
 * Four matched AI-illustrated camera views of the sample house. In "compare"
 * mode each view is a drag slider between sanctioned and as-built; in
 * "sanctioned" mode it is a simple gallery of the approved design.
 */
export function ViewCompare({ mode = "compare", className = "" }: { mode?: "compare" | "sanctioned"; className?: string }) {
  const all = VIEW_KEYS.flatMap((k) => (mode === "compare" ? [VIEWS_MEDIA[k].sanctioned, VIEWS_MEDIA[k].built] : [VIEWS_MEDIA[k].sanctioned]));
  const ok = useMedia(...all);
  const [view, setView] = useState<ViewKey>("aerial");
  if (!ok) return null;
  const m = VIEWS_MEDIA[view];
  return (
    <div className={`overflow-hidden rounded-2xl ring-1 ring-white/10 ${className}`}>
      {mode === "compare" ? (
        <CompareSlider key={view} before={m.sanctioned} after={m.built} beforeLabel="Sanctioned" afterLabel="As built" aspect="16 / 9" />
      ) : (
        <motion.img key={view} initial={{ opacity: 0.4, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.45 }} src={m.sanctioned} alt={`AI illustration, ${m.label.toLowerCase()} view of the sanctioned design`} className="aspect-video w-full object-cover" />
      )}
      <div className="flex items-center justify-between gap-2 bg-black/30 px-2 py-1.5">
        <div className="flex gap-1">
          {VIEW_KEYS.map((k) => (
            <button key={k} onClick={() => setView(k)} className={`relative h-7 rounded-full px-2.5 text-[11.5px] font-medium ${view === k ? "text-ink" : "text-muted hover:text-ink"}`}>
              {view === k && <motion.span layoutId={`vc-${mode}`} className="absolute inset-0 rounded-full bg-white/15" />}
              <span className="relative">{VIEWS_MEDIA[k].label}</span>
            </button>
          ))}
        </div>
        <span className="pr-1 text-[10.5px] text-faint">AI illustration · Google Flow</span>
      </div>
    </div>
  );
}
