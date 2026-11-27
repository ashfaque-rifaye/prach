"use client";

import { useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

/** Drag to compare two aligned images: what the permit allowed vs what was built. */
export function CompareSlider({
  before,
  after,
  beforeLabel,
  afterLabel,
  aspect = "16 / 9",
}: {
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
  /** CSS aspect-ratio of the two images, e.g. "16 / 9". */
  aspect?: string;
}) {
  const [x, setX] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const move = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setX(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={box}
      className="relative w-full cursor-ew-resize touch-none select-none overflow-hidden rounded-2xl ring-1 ring-white/15"
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        move(e.clientX);
      }}
      style={{ aspectRatio: aspect }}
      onPointerMove={(e) => e.buttons && move(e.clientX)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={after} alt={afterLabel} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - x}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={before} alt={beforeLabel} className="absolute inset-0 h-full w-full object-cover" draggable={false} />
      </div>
      <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_20px_rgba(255,255,255,.8)]" style={{ left: `${x}%` }}>
        <span className="absolute left-1/2 top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black shadow-lg">
          <MoveHorizontal size={18} />
        </span>
      </div>
      <span className="absolute left-3 top-3 rounded-full bg-cyan/85 px-2.5 py-1 text-[11px] font-semibold text-black">{beforeLabel}</span>
      <span className="absolute right-3 top-3 rounded-full bg-rose/90 px-2.5 py-1 text-[11px] font-semibold text-black">{afterLabel}</span>
      <span className="absolute bottom-2.5 right-3 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[9.5px] text-white/80">AI illustration</span>
    </div>
  );
}
