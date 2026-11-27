"use client";

import { Glass } from "./ui";
import { CompareSlider } from "./CompareSlider";
import { MEDIA, useMedia } from "@/lib/media";

/** As-sanctioned vs as-built illustration for the demo memo (Higgsfield assets). */
export function IllustrationCard() {
  const hasPair = useMedia(MEDIA.houseBuilt, MEDIA.houseSanctioned);
  const hasReveal = useMedia(MEDIA.reveal);
  if (!hasPair && !hasReveal) return null;
  return (
    <Glass className="no-print p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">What the permit allowed vs what stands</p>
        <span className="font-mono text-[10.5px] text-faint">drag</span>
      </div>
      <p className="mt-0.5 text-[12px] text-muted">Illustrations for buyers and lenders. Evidence is the sealed photos below, not these.</p>
      {hasPair && (
        <div className="mt-3">
          <CompareSlider before={MEDIA.houseSanctioned} after={MEDIA.houseBuilt} beforeLabel="As sanctioned · G+1" afterLabel="As built · G+2" />
        </div>
      )}
      {hasReveal && <video src={MEDIA.reveal} className="mt-3 w-full rounded-2xl ring-1 ring-white/15" autoPlay muted loop playsInline />}
    </Glass>
  );
}
