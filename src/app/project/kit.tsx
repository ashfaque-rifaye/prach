"use client";

import { useState, type ReactNode } from "react";
import { Check, ChevronDown, CircleAlert, TriangleAlert } from "lucide-react";

/** Small light-theme UI atoms for the project flow. */

export function Section({ title, kicker, children, right }: { title: ReactNode; kicker?: ReactNode; children?: ReactNode; right?: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          {kicker && <p className="p-kicker">{kicker}</p>}
          <h3 className="text-[15px] font-semibold tracking-tight text-[var(--p-ink)]">{title}</h3>
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/**
 * Detail on demand: a one-line summary that opens to the full section. Keeps each step to its
 * answer and next action, with the depth one tap away for anyone who asks.
 */
export function More({ title, summary, children, open: start = false, icon }: { title: ReactNode; summary?: ReactNode; children?: ReactNode; open?: boolean; icon?: ReactNode }) {
  const [open, setOpen] = useState(start);
  return (
    <section className="p-card overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/60">
        {icon && <span className="shrink-0 text-[var(--p-accent)]">{icon}</span>}
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold tracking-tight text-[var(--p-ink)]">{title}</span>
          {summary && <span className="block truncate text-[11.5px] text-[var(--p-muted)]">{summary}</span>}
        </span>
        <ChevronDown size={16} className={`shrink-0 text-[var(--p-muted)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="space-y-3 border-t border-[var(--p-line)] px-4 py-4">{children}</div>}
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "fail" | "review" | "pass" }) {
  return (
    <div className="p-card px-3.5 py-3">
      <p className="text-[11px] font-medium uppercase tracking-[.08em] text-[var(--p-muted)]">{label}</p>
      <p className={`mt-0.5 font-mono text-[19px] font-semibold tracking-tight ${tone ? `text-[var(--p-${tone})]` : "text-[var(--p-ink)]"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--p-muted)]">{sub}</p>}
    </div>
  );
}

export function Seg<T extends string | number>({ value, options, onChange, small }: { value: T; options: [T, string][]; onChange: (v: T) => void; small?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-full bg-[var(--p-sunk)] p-1">
      {options.map(([v, l]) => (
        <button key={String(v)} onClick={() => onChange(v)} className={`rounded-full px-3 ${small ? "h-7 text-[11.5px]" : "h-8 text-[12.5px]"} font-medium transition ${value === v ? "bg-[var(--p-card)] text-[var(--p-ink)] shadow-sm" : "text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Slider({ label, value, min, max, step, onChange, unit = "m", mark, markLabel }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string; mark?: number; markLabel?: string }) {
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  return (
    <label className="block">
      <span className="flex items-baseline justify-between text-[12.5px]">
        <span className="text-[var(--p-muted)]">{label}</span>
        <span className="font-mono font-semibold text-[var(--p-ink)]">
          {+value.toFixed(2)} {unit}
        </span>
      </span>
      <span className="relative mt-1.5 block">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} className="p-range w-full" />
        {mark !== undefined && mark >= min && mark <= max && (
          <span className="pointer-events-none absolute -top-1 h-4 w-0.5 rounded bg-[var(--p-accent)]" style={{ left: `calc(${pct(mark)}% - 1px)` }} title={markLabel} />
        )}
      </span>
      {markLabel && mark !== undefined && <span className="mt-1 block text-[11px] text-[var(--p-muted)]">{markLabel}</span>}
    </label>
  );
}

export function StatusDot({ s }: { s: "pass" | "fail" | "review" }) {
  if (s === "pass") return <Check size={15} className="shrink-0 text-[var(--p-pass)]" />;
  if (s === "fail") return <CircleAlert size={15} className="shrink-0 text-[var(--p-fail)]" />;
  return <TriangleAlert size={15} className="shrink-0 text-[var(--p-review)]" />;
}

export function Pill({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "pass" | "fail" | "review" | "accent" }) {
  return <span className={`p-pill p-pill-${tone}`}>{children}</span>;
}

export const sqft = (m2: number) => `${Math.round(m2 * 10.7639).toLocaleString("en-IN")} sq ft`;
export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
