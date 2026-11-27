"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Brain, CheckCircle2, Cpu, Eye, Fingerprint, Loader2, Scale, TriangleAlert } from "lucide-react";
import { Glass, StatusPill } from "@/components/ui";
import { DEMO_VERDICTS } from "@/lib/demo";
import { buildObservation, type FieldMeasurements } from "@/lib/observe";
import { evaluate, summarize } from "@/lib/rules/engine";
import { sha256, toJpegDataUrl } from "@/lib/evidence";
import { saveInspection } from "@/lib/store";
import type { Check, Inspection, ModelVerdict } from "@/lib/types";
import { PROPOSER_MODEL, VERIFIER_MODEL } from "@/lib/models";

type Phase = "seal" | "models" | "compare" | "rules" | "done";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function abstain(model: string, reason: string): ModelVerdict {
  return {
    model,
    storeys: null,
    stilt: "unclear",
    groundFloorUse: "unclear",
    rooftop: "unclear",
    basement: "unclear",
    confidence: { storeys: 0, stilt: 0, use: 0, rooftop: 0, basement: 0 },
    evidence: [],
    abstain: reason,
  };
}

const FIELDS: { key: keyof Pick<ModelVerdict, "storeys" | "stilt" | "groundFloorUse" | "rooftop" | "basement">; label: string }[] = [
  { key: "storeys", label: "Floors" },
  { key: "groundFloorUse", label: "Ground-floor use" },
  { key: "stilt", label: "Stilt" },
  { key: "rooftop", label: "Terrace" },
  { key: "basement", label: "Basement" },
];

function Lane({ title, model, icon: Icon, state, verdict, tint }: { title: string; model: string; icon: typeof Brain; state: "idle" | "run" | "done"; verdict?: ModelVerdict; tint: string }) {
  return (
    <Glass className="p-4">
      <div className="flex items-center gap-3">
        <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl" style={{ background: `linear-gradient(150deg, ${tint}55, ${tint}14)`, boxShadow: `inset 0 1px 0 rgba(255,255,255,.3), 0 8px 24px -10px ${tint}` }}>
          <Icon size={18} />
          {state === "run" && <span className="absolute inset-0 rounded-2xl" style={{ boxShadow: `0 0 0 2px ${tint}`, animation: "pulse-ring 1.4s ease-out infinite" }} />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold">{title}</p>
          <p className="truncate font-mono text-[11px] text-faint">{model}</p>
        </div>
        {state === "run" && <Loader2 size={17} className="animate-spin text-muted" />}
        {state === "done" && <CheckCircle2 size={18} className="text-mint" />}
      </div>
      <div className="mt-3 space-y-1.5">
        {FIELDS.map((f, i) => (
          <div key={f.key} className="flex items-center justify-between rounded-xl bg-white/[0.03] px-3 py-2 text-[12.5px]">
            <span className="text-muted">{f.label}</span>
            {state === "done" && verdict ? (
              <motion.span initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.08 }} className="num font-medium">
                {String(verdict[f.key] ?? "—").replace("_", " ")}
              </motion.span>
            ) : (
              <span className="shimmer h-3 w-16 rounded-full bg-white/5" />
            )}
          </div>
        ))}
      </div>
      {state === "done" && verdict?.abstain && <p className="mt-2 text-[11.5px] text-amber">Abstained: {verdict.abstain}</p>}
      {state === "done" && verdict?.latencyMs ? <p className="mt-2 font-mono text-[10.5px] text-faint">{(verdict.latencyMs / 1000).toFixed(1)} s</p> : null}
    </Glass>
  );
}

export function AnalyzeStep({ inspection, measurements, onDone }: { inspection: Inspection; measurements: FieldMeasurements; onDone: (i: Inspection) => void }) {
  const [phase, setPhase] = useState<Phase>("seal");
  const [verdicts, setVerdicts] = useState<{ proposer: ModelVerdict; verifier: ModelVerdict }>();
  const [checks, setChecks] = useState<Check[]>([]);
  const [shown, setShown] = useState(0);
  const [warning, setWarning] = useState<string>();
  const [saved, setSaved] = useState<Inspection>();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      await wait(1100);
      setPhase("models");
      let v: { proposer: ModelVerdict; verifier: ModelVerdict };
      if (inspection.mode === "demo") {
        await wait(2600);
        v = DEMO_VERDICTS;
      } else {
        try {
          const status = await fetch("/api/analyze").then((r) => r.json());
          if (!status.live) {
            setWarning("Live models are not configured on this server (no API key). Vision checks go to a person; tape measurements are still checked.");
            await wait(900);
            v = { proposer: abstain(PROPOSER_MODEL, "Not configured"), verifier: abstain(VERIFIER_MODEL, "Not configured") };
          } else {
            const photos = await Promise.all(
              inspection.photos.map(async (p) => {
                const jpg = await toJpegDataUrl(p.dataUrl);
                return { slot: p.slot, mediaType: "image/jpeg" as const, base64: jpg.split(",")[1] };
              }),
            );
            const res = await fetch("/api/analyze", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ photos }) });
            if (res.status === 429) {
              const { error } = (await res.json().catch(() => ({}))) as { error?: string };
              setWarning(`${error ?? "Too many analyses"}. Vision checks go to a person; tape measurements are still checked.`);
              v = { proposer: abstain(PROPOSER_MODEL, "Rate limited"), verifier: abstain(VERIFIER_MODEL, "Rate limited") };
            } else {
              if (!res.ok) throw new Error(String(res.status));
              v = await res.json();
            }
          }
        } catch {
          setWarning("Could not reach the models. Vision checks go to a person.");
          v = { proposer: abstain(PROPOSER_MODEL, "Network error"), verifier: abstain(VERIFIER_MODEL, "Network error") };
        }
      }
      setVerdicts(v);
      await wait(700);
      setPhase("compare");
      await wait(1500);
      const obs = buildObservation(v.proposer, v.verifier, measurements, inspection.photos.map((p) => p.id));
      const cs = evaluate(inspection.permit, obs);
      setChecks(cs);
      setPhase("rules");
      for (let i = 1; i <= cs.length; i++) {
        await wait(260);
        setShown(i);
      }
      const final: Inspection = { ...inspection, verdicts: v, observation: obs, checks: cs };
      final.memoHash = await sha256(JSON.stringify({ permit: final.permit, photos: final.photos.map((p) => p.sha256), checks: cs.map((c) => [c.id, c.status, c.observed]) }));
      await saveInspection(final);
      setSaved(final);
      setPhase("done");
    })();
  }, [inspection, measurements]);

  const sum = summarize(checks.slice(0, shown));
  const phases: { key: Phase; label: string; icon: typeof Brain }[] = [
    { key: "seal", label: "Seal evidence", icon: Fingerprint },
    { key: "models", label: "Two models look", icon: Eye },
    { key: "compare", label: "Compare answers", icon: Cpu },
    { key: "rules", label: "Apply rule table", icon: Scale },
  ];
  const idx = ["seal", "models", "compare", "rules", "done"].indexOf(phase);

  return (
    <div className="space-y-4">
      <Glass className="p-5 sm:p-7">
        <p className="eyebrow">Step 4</p>
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">Checking against the sanction</h2>
        <div className="mt-5 grid grid-cols-4 gap-2">
          {phases.map((p, i) => {
            const done = i < idx;
            const on = i === idx;
            return (
              <div key={p.key} className="text-center">
                <div className="relative mx-auto h-1.5 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="absolute inset-y-0 left-0 rounded-full bg-brand" initial={{ width: 0 }} animate={{ width: done ? "100%" : on ? "60%" : "0%" }} transition={{ duration: on ? 1.2 : 0.4 }} />
                </div>
                <p className={`mt-2 flex items-center justify-center gap-1 text-[11.5px] ${on ? "text-ink" : done ? "text-muted" : "text-faint"}`}>
                  <p.icon size={12} className="hidden sm:inline" /> {p.label}
                </p>
              </div>
            );
          })}
        </div>

        {/* photo strip with scanline */}
        <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {inspection.photos.map((p, i) => (
            <motion.div key={p.id} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.08 }} className="relative aspect-square overflow-hidden rounded-2xl ring-1 ring-white/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.dataUrl} alt={p.slot} className="h-full w-full object-cover" />
              {(phase === "seal" || phase === "models") && <div className="scanline" style={{ animationDelay: `${i * 0.2}s` }} />}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-4">
                <p className="truncate font-mono text-[9.5px] text-white/80">{p.sha256.slice(0, 10)}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </Glass>

      {warning && (
        <Glass className="flex items-start gap-3 p-4">
          <TriangleAlert size={18} className="mt-0.5 shrink-0 text-amber" />
          <p className="text-[13px] text-muted">{warning}</p>
        </Glass>
      )}

      {idx >= 1 && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="grid gap-4 md:grid-cols-2">
          <Lane title="Model A proposes" model={verdicts?.proposer.model ?? PROPOSER_MODEL} icon={Brain} tint="#8c6cff" state={verdicts ? "done" : "run"} verdict={verdicts?.proposer} />
          <Lane title="Model B re-checks blind" model={verdicts?.verifier.model ?? VERIFIER_MODEL} icon={Eye} tint="#45e0ea" state={verdicts ? "done" : "run"} verdict={verdicts?.verifier} />
        </motion.div>
      )}

      {idx >= 2 && verdicts && (
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <Glass className="p-5">
            <p className="text-sm font-semibold">Agreement</p>
            <p className="text-[12.5px] text-muted">Only answers both models give count. Anything else goes to a person.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {FIELDS.map((f, i) => {
                const a = verdicts.proposer[f.key];
                const b = verdicts.verifier[f.key];
                const ok = a !== null && a === b && a !== "unclear";
                return (
                  <motion.span
                    key={f.key}
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.2 + i * 0.15, type: "spring" }}
                    className="rounded-full px-3 py-1.5 text-[12px] font-medium"
                    style={{ background: ok ? "rgba(61,240,178,.12)" : "rgba(255,199,107,.13)", color: ok ? "var(--mint)" : "var(--amber)", boxShadow: `inset 0 0 0 1px ${ok ? "rgba(61,240,178,.3)" : "rgba(255,199,107,.3)"}` }}
                  >
                    {ok ? "✓" : "≠"} {f.label}
                  </motion.span>
                );
              })}
            </div>
          </Glass>
        </motion.div>
      )}

      {idx >= 3 && (
        <Glass className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Rule engine</p>
            <div className="flex gap-3 font-mono text-[12px]">
              <span className="text-rose">{sum.deviations} dev</span>
              <span className="text-amber">{sum.review} review</span>
              <span className="text-mint">{sum.passed} ok</span>
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            <AnimatePresence>
              {checks.slice(0, shown).map((c) => (
                <motion.div key={c.id} layout initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.035] px-3 py-2.5">
                  <span className="text-[13px]">{c.title}</span>
                  <StatusPill status={c.status} small />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </Glass>
      )}

      {phase === "done" && saved && (
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end">
          <button className="btn-primary" onClick={() => onDone(saved)}>
            Open the memo <ArrowRight size={18} />
          </button>
        </motion.div>
      )}
    </div>
  );
}
