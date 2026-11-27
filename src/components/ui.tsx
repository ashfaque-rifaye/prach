"use client";

import { animate, motion, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import type { CheckStatus } from "@/lib/types";

export function Glass({ className = "", children, strong, ...rest }: { className?: string; children: ReactNode; strong?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`glass ${strong ? "glass-strong" : ""} ${className}`} {...rest}>
      {children}
    </div>
  );
}

export const fadeUp = {
  hidden: { opacity: 0, y: 18, filter: "blur(6px)" },
  show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { type: "spring" as const, stiffness: 140, damping: 20 } },
};

export const stagger = (delay = 0.06) => ({
  hidden: {},
  show: { transition: { staggerChildren: delay, delayChildren: 0.05 } },
});

export function CountUp({ to, duration = 1.4, decimals = 0, className = "" }: { to: number; duration?: number; decimals?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => v.toLocaleString("en-IN", { maximumFractionDigits: decimals, minimumFractionDigits: decimals }));
  useEffect(() => {
    if (!inView) return;
    const c = animate(mv, to, { duration, ease: [0.16, 1, 0.3, 1] });
    return () => c.stop();
  }, [inView, to, duration, mv]);
  return <motion.span ref={ref} className={`num ${className}`}>{text}</motion.span>;
}

export function Ring({ value, size = 132, stroke = 11, label, sub, tone = "brand" }: { value: number; size?: number; stroke?: number; label?: ReactNode; sub?: ReactNode; tone?: "brand" | "rose" | "mint" | "amber" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const id = `ring-${tone}-${size}`;
  const stops: Record<string, string[]> = {
    brand: ["#ffb46b", "#ff6a8c", "#8c6cff", "#45e0ea"],
    rose: ["#ffb46b", "#ff5c84", "#ff5c84"],
    mint: ["#45e0ea", "#3df0b2"],
    amber: ["#ffc76b", "#ffa24a"],
  };
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            {stops[tone].map((s, i, a) => (
              <stop key={i} offset={i / (a.length - 1)} stopColor={s} />
            ))}
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          whileInView={{ strokeDashoffset: c * (1 - Math.max(0.002, Math.min(1, value))) }}
          viewport={{ once: true }}
          transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
          style={{ filter: `drop-shadow(0 0 10px ${stops[tone][1]}88)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {label}
        {sub}
      </div>
    </div>
  );
}

const STATUS: Record<CheckStatus, { label: string; color: string; bg: string }> = {
  pass: { label: "Matches", color: "var(--mint)", bg: "rgba(61,240,178,.12)" },
  deviation: { label: "Deviation", color: "var(--rose)", bg: "rgba(255,92,132,.14)" },
  needs_human: { label: "Needs a person", color: "var(--amber)", bg: "rgba(255,199,107,.13)" },
};

export function StatusPill({ status, small }: { status: CheckStatus; small?: boolean }) {
  const s = STATUS[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium ${small ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"}`}
      style={{ color: s.color, background: s.bg, boxShadow: `inset 0 0 0 1px ${s.color}33` }}
    >
      <span className="relative flex h-1.5 w-1.5">
        {status !== "pass" && <span className="absolute inline-flex h-full w-full rounded-full" style={{ background: s.color, animation: "pulse-ring 1.6s ease-out infinite" }} />}
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
      </span>
      {s.label}
    </span>
  );
}

export function statusColor(s: CheckStatus) {
  return STATUS[s].color;
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffb46b" />
            <stop offset=".45" stopColor="#ff6a8c" />
            <stop offset="1" stopColor="#8c6cff" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#lg)" />
        {/* A building outline with a check mark: proof + check */}
        <path d="M9 24V12l7-4 7 4v12" fill="none" stroke="#140a22" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M12.5 17.5l2.6 2.6 4.6-5" fill="none" stroke="#140a22" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[19px] font-semibold tracking-tight">
        Prach<span className="text-brand">.</span>
      </span>
    </div>
  );
}
