"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Ruler, ScrollText, ScanLine, Sparkles } from "lucide-react";
import { Glass, Logo } from "@/components/ui";
import { decodePermit } from "@/lib/site/handoff";
import { BLANK_PERMIT, DEMO_MEASUREMENTS, DEMO_PERMIT, demoPhotos } from "@/lib/demo";
import { sha256 } from "@/lib/evidence";
import { newId } from "@/lib/store";
import type { FieldMeasurements } from "@/lib/observe";
import type { Inspection, Permit, Photo } from "@/lib/types";
import { PermitStep } from "./PermitStep";
import { CaptureStep } from "./CaptureStep";
import { MeasureStep } from "./MeasureStep";
import { AnalyzeStep } from "./AnalyzeStep";

const STEPS = [
  { key: "permit", label: "Permit", icon: ScrollText },
  { key: "walk", label: "Walk", icon: ScanLine },
  { key: "measure", label: "Measure", icon: Ruler },
  { key: "analyze", label: "Check", icon: Sparkles },
] as const;

export function Wizard() {
  const params = useSearchParams();
  const router = useRouter();
  const demo = params.get("demo") === "1";
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  // A permit handed over from the studio (QR link) wins over the demo permit.
  const handed = useMemo(() => decodePermit(params.get("permit")), [params]);
  const [permit, setPermit] = useState<Permit>(handed ?? (demo ? DEMO_PERMIT : BLANK_PERMIT));
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [measure, setMeasure] = useState<FieldMeasurements>(
    demo ? DEMO_MEASUREMENTS : { front: null, rear: null, side1: null, side2: null, heightM: null },
  );
  const id = useMemo(() => (demo ? `demo-${newId()}` : newId()), [demo]);

  useEffect(() => {
    if (!demo) return;
    Promise.all(demoPhotos().map(async (p) => ({ ...p, sha256: await sha256(p.dataUrl) }))).then(setPhotos);
  }, [demo]);

  const inspection: Inspection = {
    id,
    createdAt: new Date().toISOString(),
    mode: demo ? "demo" : "live",
    permit: { ...permit, id: permit.id || id },
    photos,
  };

  const canNext = [
    permit.sanctionedStoreys > 0 && permit.sanctionedHeightM > 0 && permit.plotWidthM > 0 && permit.roadWidthM > 0,
    photos.length >= 2,
    true,
    false,
  ][step];

  const go = (d: number) => {
    setDir(d);
    setStep((s) => Math.max(0, Math.min(STEPS.length - 1, s + d)));
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between pt-2">
        <button onClick={() => (step === 0 ? router.push("/") : go(-1))} className="btn-ghost h-11 w-11 !px-0" aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <Logo size={26} />
        <span className={`glass glass-pill px-3 py-1.5 font-mono text-[11px] ${demo ? "text-amber" : "text-muted"}`}>{demo ? "DEMO · synthetic" : "LIVE"}</span>
      </header>

      {/* Stepper */}
      <Glass className="glass-pill flex items-center justify-between gap-1 p-1.5">
        {STEPS.map((s, i) => {
          const done = i < step;
          const on = i === step;
          return (
            <div key={s.key} className="relative flex flex-1 items-center justify-center gap-2 rounded-full py-2.5">
              {on && (
                <motion.span
                  layoutId="step-pill"
                  className="absolute inset-0 rounded-full"
                  style={{ background: "linear-gradient(160deg, rgba(255,255,255,.2), rgba(255,255,255,.06))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.3)" }}
                  transition={{ type: "spring", stiffness: 400, damping: 34 }}
                />
              )}
              <span
                className="relative flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold"
                style={{ background: done ? "var(--mint)" : on ? "var(--brand)" : "rgba(255,255,255,.08)", color: done || on ? "#120a1e" : "var(--faint)" }}
              >
                {done ? <Check size={13} strokeWidth={3} /> : i + 1}
              </span>
              <span className={`relative hidden text-[13px] font-medium sm:inline ${on ? "text-ink" : "text-faint"}`}>{s.label}</span>
            </div>
          );
        })}
      </Glass>

      <AnimatePresence mode="wait" custom={dir}>
        <motion.div
          key={step}
          custom={dir}
          initial={{ opacity: 0, x: dir * 40, filter: "blur(8px)" }}
          animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, x: dir * -40, filter: "blur(8px)" }}
          transition={{ type: "spring", stiffness: 220, damping: 28 }}
        >
          {step === 0 && <PermitStep permit={permit} onChange={setPermit} demo={demo} />}
          {step === 1 && <CaptureStep photos={photos} onChange={setPhotos} demo={demo} />}
          {step === 2 && <MeasureStep permit={permit} value={measure} onChange={setMeasure} />}
          {step === 3 && <AnalyzeStep inspection={inspection} measurements={measure} onDone={(saved) => router.push(`/memo/${saved.id}`)} />}
        </motion.div>
      </AnimatePresence>

      {step < 3 && (
        <div className="no-print sticky bottom-[104px] z-40 flex justify-end">
          <button className="btn-primary" disabled={!canNext} onClick={() => go(1)}>
            {step === 2 ? "Run the check" : "Continue"} <ArrowRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
