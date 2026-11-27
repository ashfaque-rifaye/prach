"use client";

import { useEffect, useState } from "react";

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
} as const;

const cache = new Map<string, Promise<boolean>>();

function exists(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url, { method: "HEAD" })
      .then((r) => r.ok)
      .catch(() => false);
    cache.set(url, p);
  }
  return p;
}

/** True once every listed asset is confirmed present. */
export function useMedia(...urls: string[]) {
  const [ok, setOk] = useState(false);
  const key = urls.join("|");
  useEffect(() => {
    let live = true;
    Promise.all(key.split("|").map(exists)).then((r) => live && setOk(r.every(Boolean)));
    return () => {
      live = false;
    };
  }, [key]);
  return ok;
}
