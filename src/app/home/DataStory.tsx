"use client";

import { motion } from "motion/react";
import { RULES } from "@/lib/rules/packs";
import { CountUp } from "@/components/ui";

/**
 * Why this matters, as three small data graphics rather than stat cards:
 * a waffle of the 185 buildings the auditors checked, a dot field of 33,018
 * permissions with the two that were inspected, and the time a permit takes.
 */
const view = { once: true, margin: "-80px" } as const;

export function DataStory() {
  return (
    <section className="relative z-10 -mt-[1px] bg-[var(--p-bg)] px-4 py-20 md:px-10">
      <div className="mx-auto max-w-[1100px]">
        <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={view} transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }} className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-end">
          <div>
            <p className="p-kicker">Why this matters</p>
            <h2 className="mt-2 font-serif text-[42px] leading-[1.0] tracking-[-0.01em] sm:text-[60px]">
              Permits take months.
              <br />
              <span className="italic text-[var(--p-accent)]">Nobody checks what gets built.</span>
            </h2>
          </div>
          <p className="max-w-[44ch] text-[15px] leading-relaxed text-[var(--p-muted)]">India approves buildings on paper and rarely looks again. The state auditor went and looked in Madhya Pradesh. This is what it found.</p>
        </motion.div>

        <div className="mt-14 grid gap-12 md:grid-cols-3 md:gap-0 md:divide-x md:divide-[var(--p-line)]">
          <Waffle />
          <DotField />
          <TimeBars />
        </div>

        <p className="mt-12 border-t border-[var(--p-line)] pt-4 text-[11.5px] text-[var(--p-faint)]">
          Sources:{" "}
          <a href={RULES.cag_mp.source} target="_blank" rel="noreferrer" className="underline decoration-black/20 underline-offset-2">
            CAG Report No. 5 of 2025 (Madhya Pradesh)
          </a>
          , joint verification of 185 buildings and 33,018 permissions, 2018–21 · Tamil Nadu self-certified building permits (2024) · authority timelines are guide figures.
        </p>
      </div>
    </section>
  );
}

function Waffle() {
  const cells = Array.from({ length: 185 });
  return (
    <figure className="md:pr-10">
      <p className="font-mono text-[56px] font-semibold leading-none text-[var(--p-fail)]">
        <CountUp to={51} />%
      </p>
      <figcaption className="mt-2 text-[14px] leading-snug text-[#3d2e21]">
        <b>95 of 185</b> buildings the auditors checked had broken their permit.
      </figcaption>
      <div className="mt-5 grid grid-cols-[repeat(19,minmax(0,1fr))] gap-[3px]" aria-hidden>
        {cells.map((_, i) => (
          <motion.span
            key={i}
            initial={{ opacity: 0, scale: 0.4 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={view}
            transition={{ delay: 0.15 + i * 0.006, duration: 0.3 }}
            className={`aspect-square rounded-[3px] ${i < 95 ? "bg-[var(--p-fail)]" : "bg-[rgba(90,55,20,.14)]"}`}
          />
        ))}
      </div>
      <p className="mt-3 flex items-center gap-4 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--p-muted)]">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[var(--p-fail)]" /> deviated
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-[rgba(90,55,20,.14)]" /> as permitted
        </span>
      </p>
    </figure>
  );
}

function DotField() {
  const N = 1100; // each dot = 30 permissions
  return (
    <figure className="md:px-10">
      <p className="font-mono text-[56px] font-semibold leading-none">
        <CountUp to={2} />
        <span className="mx-2 text-[22px] text-[var(--p-muted)]">of</span>
        <CountUp to={33018} duration={2} />
      </p>
      <figcaption className="mt-2 text-[14px] leading-snug text-[#3d2e21]">
        permissions were <b>inspected after approval</b>. Every other building went unchecked.
      </figcaption>
      <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={view} transition={{ duration: 1 }} className="relative mt-5 grid grid-cols-[repeat(44,minmax(0,1fr))] gap-[2px]" aria-hidden>
        {Array.from({ length: N }).map((_, i) => (
          <span key={i} className="aspect-square rounded-full bg-[rgba(90,55,20,.18)]" />
        ))}
        {[
          [0.22, 0.38],
          [0.71, 0.66],
        ].map(([x, y], k) => (
          <motion.span
            key={k}
            initial={{ scale: 0 }}
            whileInView={{ scale: [0, 1.6, 1] }}
            viewport={view}
            transition={{ delay: 1 + k * 0.3, duration: 0.8 }}
            className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--p-accent)] shadow-[0_0_0_6px_rgba(224,115,74,.18),0_0_18px_rgba(224,115,74,.9)]"
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          />
        ))}
      </motion.div>
      <p className="mt-3 font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--p-muted)]">each dot ≈ 30 permissions · glowing = inspected</p>
    </figure>
  );
}

function TimeBars() {
  const rows: { label: string; note: string; from: number; to: number; tone: string }[] = [
    { label: "Regular permit", note: "30 – 75 days, before any building starts", from: 30, to: 75, tone: "bg-[#1f160e]" },
    { label: "Fast-track (IMC ABPAS · TN self-cert)", note: "48 hours to a day, but no completion check", from: 0, to: 2, tone: "bg-[var(--p-review)]" },
    { label: "Prach pre-check", note: "Minutes, and the as-built walk-around after", from: 0, to: 0.6, tone: "bg-[var(--p-pass)]" },
  ];
  return (
    <figure className="md:pl-10">
      <p className="font-mono text-[56px] font-semibold leading-none">
        <CountUp to={75} />
        <span className="ml-1 text-[22px] text-[var(--p-muted)]">days</span>
      </p>
      <figcaption className="mt-2 text-[14px] leading-snug text-[#3d2e21]">
        the slow route can take, and the fast one <b>skips the check</b> that matters.
      </figcaption>
      <div className="mt-5 space-y-4">
        {rows.map((r, i) => (
          <div key={r.label}>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <span className="font-semibold">{r.label}</span>
              <span className="font-mono text-[10.5px] text-[var(--p-muted)]">{r.to >= 30 ? `${r.from}–${r.to} d` : r.to >= 1 ? `≤ ${r.to} d` : "< 1 h"}</span>
            </div>
            <div className="relative mt-1.5 h-2.5 overflow-hidden rounded-full bg-[rgba(90,55,20,.1)]">
              <motion.span
                initial={{ width: 0 }}
                whileInView={{ width: `${Math.max(1.5, ((r.to - r.from) / 80) * 100)}%` }}
                viewport={view}
                transition={{ delay: 0.2 + i * 0.15, duration: 1, ease: [0.16, 1, 0.3, 1] }}
                className={`absolute inset-y-0 rounded-full ${r.tone}`}
                style={{ left: `${(r.from / 80) * 100}%` }}
              />
            </div>
            <p className="mt-1 text-[11.5px] text-[var(--p-muted)]">{r.note}</p>
          </div>
        ))}
      </div>
    </figure>
  );
}
