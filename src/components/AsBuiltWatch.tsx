"use client";

import { useState } from "react";
import { ScanLine } from "lucide-react";
import { CompareSlider } from "./CompareSlider";
import { useMedia } from "@/lib/media";

/**
 * After the permit: what the as-built check exists to catch. A matched
 * before/after of one Chennai house (permitted G+1 → built G+2 with a shop and
 * a roofed terrace room) and the locked-camera film between them. AI
 * illustrations made with Higgsfield (GPT Image + Seedance).
 */
export function AsBuiltWatch({ href, light = true }: { href?: string; light?: boolean }) {
  const ok = useMedia("/media/asbuilt/permitted-frame.jpg", "/media/asbuilt/built-frame.jpg", "/media/asbuilt/morph.mp4");
  const [film, setFilm] = useState(false);
  if (!ok) return null;
  const muted = light ? "text-[var(--p-muted)]" : "text-muted";
  return (
    <div className={light ? "p-card overflow-hidden" : "glass overflow-hidden p-1.5"}>
      <div className="flex items-center gap-2 px-4 pb-2 pt-3.5">
        <ScanLine size={15} className="text-[var(--p-accent,#ffa24a)]" />
        <p className="text-[13.5px] font-semibold">After the permit: what the as-built check catches</p>
        <button onClick={() => setFilm((f) => !f)} className={`ml-auto shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${light ? "bg-[var(--p-sunk)]" : "bg-white/10"}`}>
          {film ? "Compare" : "Play film"}
        </button>
      </div>
      <div className="px-2">
        {film ? (
          <video src="/media/asbuilt/morph.mp4" className="aspect-[4/3] w-full rounded-2xl object-cover" autoPlay muted loop playsInline />
        ) : (
          <CompareSlider before="/media/asbuilt/permitted-frame.jpg" after="/media/asbuilt/built-frame.jpg" beforeLabel="As permitted · G+1" afterLabel="As built · G+2 + shop" aspect="4 / 3" />
        )}
      </div>
      <p className={`px-4 pb-3.5 pt-2 text-[11.5px] leading-snug ${muted}`}>
        Eighteen months on, the same house has a shop shutter, a third floor and a roofed terrace room. The QR on the permit opens a phone walk-around that checks each change against the sanctioned plan and the rule table.
        {href && (
          <a href={href} className="ml-1 font-semibold text-[var(--p-accent-2,#ffa24a)]">
            Start the walk-around →
          </a>
        )}
      </p>
    </div>
  );
}
