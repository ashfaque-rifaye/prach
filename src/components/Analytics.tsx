"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { trackLeave, trackView } from "@/lib/analytics/track";

/** Records each page view and how long it stayed visible. Renders nothing. */
export function Analytics() {
  const path = usePathname();
  const search = useSearchParams().toString();
  const view = useRef<{ path: string; start: number; visibleMs: number } | null>(null);

  useEffect(() => {
    const flush = () => {
      const v = view.current;
      if (!v) return;
      trackLeave(v.path, v.visibleMs + (document.visibilityState === "visible" ? performance.now() - v.start : 0));
      view.current = null;
    };
    flush();
    trackView(path, search ? `?${search}` : "");
    view.current = { path, start: performance.now(), visibleMs: 0 };

    const onVis = () => {
      const v = view.current;
      if (!v) return;
      if (document.visibilityState === "hidden") {
        v.visibleMs += performance.now() - v.start;
        // The tab may never come back: report the time so far.
        trackLeave(v.path, v.visibleMs);
        v.visibleMs = 0;
      } else v.start = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [path, search]);

  return null;
}
