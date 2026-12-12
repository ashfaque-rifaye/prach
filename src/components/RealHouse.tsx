"use client";

/**
 * The Indore sample as photographs: a Blender scene of the real lane, rendered in
 * Cycles and given a local photoreal pass (SD 1.5 + ControlNet), shipped as JPGs.
 * Same props as the old cube house, so the four layers read the same way:
 *
 *   built  how many layers are standing (0–4): site → street → rules → house
 *   focus  a layer to show right now, or null (then `built` decides)
 *
 * With nothing focused and the house standing, it shows the street-level view.
 */
export type HouseLayer = 0 | 1 | 2 | 3;

type Shot = { key: string; src: string; label: string; zoom: number; origin: string };

const SHOTS: Shot[] = [
  { key: "site", src: "site", label: "The empty plot, from above", zoom: 1.28, origin: "46% 58%" },
  { key: "street", src: "site", label: "The plot on its street", zoom: 1.04, origin: "50% 50%" },
  { key: "rules", src: "rules", label: "What the rules allow, drawn in light", zoom: 1.04, origin: "50% 45%" },
  { key: "house", src: "house", label: "The house, built", zoom: 1.04, origin: "50% 45%" },
  { key: "hero", src: "hero", label: "The house from the lane", zoom: 1.04, origin: "60% 50%" },
];

export function pickShot(built: number, focus: HouseLayer | null, street = true) {
  if (focus !== null) return focus;
  if (built >= 4) return street ? 4 : 3;
  return Math.max(0, Math.min(3, built - 1));
}

export function RealHouse({
  built = 4,
  focus = null,
  street = true,
  className = "",
}: {
  built?: number;
  focus?: HouseLayer | null;
  street?: boolean;
  className?: string;
}) {
  const on = pickShot(built, focus, street);
  return (
    <div className={`overflow-hidden bg-[#120c08] ${className}`} aria-label={SHOTS[on].label} role="img">
      {SHOTS.map((s, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={s.key}
          src={`/media/real/${s.src}.jpg`}
          srcSet={`/media/real/${s.src}-sm.jpg 800w, /media/real/${s.src}.jpg 1600w`}
          sizes="(min-width: 768px) 55vw, 100vw"
          alt=""
          loading={i === on ? "eager" : "lazy"}
          decoding="async"
          style={{ transform: `scale(${i === on ? s.zoom : s.zoom * 1.06})`, transformOrigin: s.origin }}
          className={`absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[1400ms] ease-[cubic-bezier(.2,.7,.2,1)] ${i === on ? "opacity-100" : "opacity-0"}`}
        />
      ))}
    </div>
  );
}
