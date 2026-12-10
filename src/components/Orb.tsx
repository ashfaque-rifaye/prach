"use client";

import { useEffect, useRef } from "react";

/**
 * The Prach guide orb (after Bolq's): a wobbling liquid blob of drifting golden,
 * terracotta, rose and teal light with a pearl highlight. It breathes when idle,
 * swells with your voice when listening, swirls when thinking, pulses when speaking.
 */
export type OrbState = "idle" | "listening" | "thinking" | "speaking";

/** Live loudness 0..1, written by the mic meter or the speaker. */
export const orbLevel = { current: 0 };

const BLOBS = [
  { c: [255, 194, 122], s: 0.55, p: 0.0, r: 0.8 }, // gold
  { c: [224, 115, 74], s: -0.42, p: 1.7, r: 0.72 }, // terracotta
  { c: [255, 143, 163], s: 0.36, p: 3.4, r: 0.66 }, // rose
  { c: [79, 209, 197], s: -0.6, p: 4.6, r: 0.58 }, // teal
  { c: [255, 226, 170], s: 0.75, p: 2.4, r: 0.5 }, // light gold
];

export function Orb({ state, size = 120, className = "" }: { state: OrbState; size?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cx = size / 2,
      cy = size / 2,
      R = size * 0.34;
    let t = Math.random() * 10,
      amp = 0.15,
      spin = 0,
      raf = 0,
      last = performance.now();
    const path = (w: number, time: number, scale = 1) => {
      ctx.beginPath();
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = R * scale * (1 + w * (0.05 * Math.sin(3 * a + time * 0.9) + 0.035 * Math.sin(5 * a - time * 1.3) + 0.022 * Math.sin(7 * a + time * 2.1)));
        const x = cx + Math.cos(a) * r,
          y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    const frame = (now: number) => {
      // Resting, the orb only breathes: ~20 fps is plenty, and its blur filter is costly per frame.
      if (stateRef.current === "idle" && now - last < 48) {
        raf = requestAnimationFrame(frame);
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const lv = orbLevel.current;
      orbLevel.current *= 0.92;
      const target = st === "listening" ? 0.35 + lv * 1.6 : st === "speaking" ? 0.35 + 0.3 * Math.abs(Math.sin(t * 5.5)) + lv * 0.6 : st === "thinking" ? 0.4 : 0.16 + 0.06 * Math.sin(t * 1.4);
      amp += (target - amp) * Math.min(1, dt * 6);
      t += dt * (reduce ? 0.15 : st === "thinking" ? 2.6 : st === "listening" ? 1.4 : st === "speaking" ? 1.2 : 0.6);
      spin += dt * (st === "thinking" ? 2.2 : 0.25);
      ctx.clearRect(0, 0, size, size);
      const w = 1 + amp * 2.4,
        breathe = 1 + amp * 0.05;
      // halo
      ctx.save();
      ctx.filter = `blur(${Math.round(size * 0.07)}px)`;
      path(w, t, 1.04 * breathe);
      const halo = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      halo.addColorStop(0, `rgba(255,194,122,${0.4 + amp * 0.3})`);
      halo.addColorStop(0.5, `rgba(224,115,74,${0.32 + amp * 0.3})`);
      halo.addColorStop(1, `rgba(79,209,197,${0.3 + amp * 0.3})`);
      ctx.fillStyle = halo;
      ctx.fill();
      ctx.restore();
      // body
      ctx.save();
      path(w, t, breathe);
      ctx.clip();
      ctx.fillStyle = "#fff3e2";
      ctx.fillRect(0, 0, size, size);
      for (const b of BLOBS) {
        const ang = spin + t * b.s + b.p;
        const bx = cx + Math.cos(ang) * R * 0.48,
          by = cy + Math.sin(ang * 1.1) * R * 0.48;
        const br = R * b.r * (1 + amp * 0.15);
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.95)`);
        g.addColorStop(0.55, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.45)`);
        g.addColorStop(1, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
      const hx = cx - R * 0.12 + Math.sin(t * 0.7) * R * 0.08,
        hy = cy - R * 0.1 + Math.cos(t * 0.6) * R * 0.08;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, R * 0.62);
      hg.addColorStop(0, "rgba(255,255,255,0.98)");
      hg.addColorStop(0.35, "rgba(255,255,255,0.7)");
      hg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, size, size);
      ctx.lineWidth = size * 0.012;
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      path(w, t, breathe * 0.985);
      ctx.stroke();
      ctx.restore();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return <canvas ref={ref} className={className} style={{ width: size, height: size }} aria-hidden />;
}
