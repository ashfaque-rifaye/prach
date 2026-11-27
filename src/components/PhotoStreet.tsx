"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { MEDIA } from "@/lib/media";
import { STREET, floorsLabel, plotIssues } from "@/lib/twin/street";

interface Boxes {
  width: number;
  height: number;
  boxes: { plot: string; demo: boolean; issues: string[]; box: { x: number; y: number; w: number; h: number } }[];
}

/**
 * The photoreal street plate (AI illustration of the 3D twin's plan view).
 * Hotspots come from the screen boxes exported with the plate, so each house in
 * the photo maps back to its plot, exactly like the 3D twin.
 */
export function PhotoStreet({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [data, setData] = useState<Boxes | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    fetch(MEDIA.streetPlanBoxes)
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData(null));
  }, []);

  return (
    <div className={`relative overflow-hidden rounded-[26px] bg-black ${className}`}>
      <div className="relative w-full" style={{ aspectRatio: data ? `${data.width} / ${data.height}` : "16 / 9" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MEDIA.streetPlan} alt="AI illustration of the street, roofs off" className="absolute inset-0 h-full w-full object-cover" />
        {data?.boxes.map((b) => {
          const p = STREET.find((s) => s.id === b.plot);
          if (!p) return null;
          const bad = b.issues.length > 0;
          const style = {
            left: `${(b.box.x / data.width) * 100}%`,
            top: `${(b.box.y / data.height) * 100}%`,
            width: `${(b.box.w / data.width) * 100}%`,
            height: `${(b.box.h / data.height) * 100}%`,
          };
          const on = hover === b.plot;
          return (
            <div
              key={b.plot}
              className="absolute cursor-pointer rounded-md transition-all duration-200"
              style={{ ...style, boxShadow: on ? `0 0 0 2px ${bad ? "var(--rose)" : "var(--mint)"}, 0 0 30px ${bad ? "var(--rose)" : "var(--mint)"}` : "none", background: on ? (bad ? "rgba(255,92,132,.18)" : "rgba(61,240,178,.12)") : "transparent" }}
              onMouseEnter={() => setHover(b.plot)}
              onMouseLeave={() => setHover(null)}
              onClick={() => b.demo && router.push("/inspect?demo=1")}
            >
              <AnimatePresence>
                {on && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6 }}
                    className={`glass glass-strong pointer-events-none absolute left-1/2 z-10 w-[240px] -translate-x-1/2 p-3.5 ${b.box.y / data.height < 0.45 ? "top-[calc(100%+10px)]" : "bottom-[calc(100%+10px)]"}`}
                    style={{ background: "linear-gradient(160deg, rgba(40,36,70,.94), rgba(14,15,30,.92))" }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{p.route} · plot {p.id}</p>
                        <p className="mt-0.5 text-[17px] font-semibold tracking-tight">{floorsLabel(p.sanctionedFloors)} sanctioned</p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">built</p>
                        <p className="num text-[20px] font-semibold" style={{ color: bad ? "var(--rose)" : "var(--mint)" }}>
                          {floorsLabel(p.builtFloors)}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 space-y-1">
                      {(bad ? plotIssues(p) : ["Matches sanction"]).map((s) => (
                        <p key={s} className="flex items-center gap-1.5 text-[12px]" style={{ color: bad ? "var(--rose)" : "var(--mint)" }}>
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: bad ? "var(--rose)" : "var(--mint)" }} /> {s}
                        </p>
                      ))}
                    </div>
                    {b.demo && (
                      <p className="mt-2.5 flex items-center gap-1 text-[12px] font-medium text-brand">
                        Click to inspect <ArrowRight size={13} className="text-violet" />
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[10px] text-white/80 backdrop-blur">AI illustration · synthetic street</span>
    </div>
  );
}
