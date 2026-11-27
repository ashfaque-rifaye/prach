"use client";

import { motion } from "motion/react";
import { ExternalLink } from "lucide-react";
import { Glass, Logo, fadeUp, stagger } from "@/components/ui";
import { PACKS, RULES } from "@/lib/rules/packs";

const BADGE = {
  gazette: ["Primary", "var(--mint)"],
  "secondary-copy": ["Rule-text copy", "var(--amber)"],
  "secondary-summary": ["Summary", "var(--amber)"],
} as const;

export default function RulesPage() {
  return (
    <motion.div variants={stagger(0.05)} initial="hidden" animate="show" className="space-y-5">
      <motion.header variants={fadeUp} className="pt-2">
        <Logo />
      </motion.header>
      <motion.div variants={fadeUp}>
        <h1 className="text-3xl font-semibold tracking-tight">Rule tables</h1>
        <p className="mt-1 max-w-[60ch] text-sm text-muted">
          The AI never decides a verdict. These tables do. Every value names its clause and how well that clause has been checked, so nobody has to trust a number they can&apos;t trace.
        </p>
      </motion.div>

      <div className="grid gap-3 sm:grid-cols-2">
        {Object.values(PACKS).map((p) => (
          <motion.div key={p.jurisdiction} variants={fadeUp}>
            <Glass className="h-full p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{p.short}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${p.status === "ready" ? "bg-mint/15 text-mint" : "bg-amber/15 text-amber"}`}>{p.status === "ready" ? "Loaded" : "Partial"}</span>
              </div>
              <p className="mt-1 text-[12.5px] text-faint">{p.name}</p>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">{p.statusNote}</p>
            </Glass>
          </motion.div>
        ))}
      </div>

      <motion.div variants={stagger(0.04)} className="grid gap-3 md:grid-cols-2">
        {Object.values(RULES)
          .filter((r) => r.id !== "sanction")
          .map((r) => {
            const [label, color] = BADGE[r.verification];
            return (
              <motion.div key={r.id} variants={fadeUp}>
                <Glass className="h-full p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-[12px] font-semibold text-cyan">{r.code}</p>
                      <p className="mt-1 text-[15px] font-semibold tracking-tight">{r.title}</p>
                    </div>
                    <span className="shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium" style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}>
                      {label}
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted">{r.text}</p>
                  {r.source && (
                    <a href={r.source} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-faint hover:text-ink">
                      Source <ExternalLink size={12} />
                    </a>
                  )}
                </Glass>
              </motion.div>
            );
          })}
      </motion.div>
    </motion.div>
  );
}
