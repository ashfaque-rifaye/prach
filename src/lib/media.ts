"use client";

import { useEffect, useState } from "react";
import { MEDIA_FILES } from "./mediaManifest";

/**
 * Optional AI-illustration assets generated with Google Flow (Nano Banana 2.1
 * + Veo 3.1) or Higgsfield (see docs/higgsfield-shots.md). Drop files into public/media/ with these names and
 * the app picks them up; without them it falls back to the live 3D twin.
 */
export const MEDIA = {
  flyin: "/media/prach-flyin.mp4",
  streetPlan: "/media/prach-street-plan.jpg",
  streetPlanBoxes: "/media/prach-street-plan-boxes.json",
  houseBuilt: "/media/prach-house-built.jpg",
  houseSanctioned: "/media/prach-house-sanctioned.jpg",
  reveal: "/media/prach-reveal.mp4",
  orbit: "/media/prach-orbit.mp4",
  timelapse: "/media/prach-timelapse.mp4",
} as const;

/** Four matched camera views of the sample house, as sanctioned and as built (AI illustrations). */
export const VIEW_KEYS = ["aerial", "front", "side", "rear"] as const;
export type ViewKey = (typeof VIEW_KEYS)[number];
export const VIEWS_MEDIA: Record<ViewKey, { sanctioned: string; built: string; label: string }> = {
  aerial: { sanctioned: "/media/views/sanctioned-aerial.jpg", built: "/media/views/built-aerial.jpg", label: "Aerial" },
  front: { sanctioned: "/media/views/sanctioned-front.jpg", built: "/media/views/built-front.jpg", label: "Front" },
  side: { sanctioned: "/media/views/sanctioned-side.jpg", built: "/media/views/built-side.jpg", label: "Side" },
  rear: { sanctioned: "/media/views/sanctioned-rear.jpg", built: "/media/views/built-rear.jpg", label: "Rear" },
};

const known = new Set(MEDIA_FILES);

/** Whether an optional picture was shipped (from the build's file list; no network probe). */
function exists(url: string) {
  return Promise.resolve(known.has(url.split("?")[0]));
}

/** True once every listed asset is confirmed present. */
export function useMedia(...urls: string[]) {
  const [ok, setOk] = useState(false);
  const key = urls.join("|");
  useEffect(() => {
    let live = true;
    if (!key) return;
    Promise.all(key.split("|").map(exists)).then((r) => live && setOk(r.every(Boolean)));
    return () => {
      live = false;
    };
  }, [key]);
  return ok;
}
