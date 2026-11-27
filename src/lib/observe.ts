import type { Agreement, ModelVerdict, Observation, Observed } from "./types";
import { estimateHeight } from "./rules/engine";

/**
 * Merges two independent model verdicts into one observation. A field counts as
 * observed only when both models give the same answer; otherwise it is marked
 * "disagree" and the rule engine routes it to a person.
 */
function merge<T>(
  a: T | null | undefined,
  b: T | null | undefined,
  ca: number,
  cb: number,
  evidence: string[],
): Observed<T> {
  const av = a ?? null;
  const bv = b ?? null;
  let agreement: Agreement;
  if (av === null && bv === null) agreement = "n/a";
  else if (av === null || bv === null) agreement = "single";
  else agreement = av === bv ? "agree" : "disagree";
  return {
    value: agreement === "agree" ? av : agreement === "single" ? (av ?? bv) : agreement === "disagree" ? av : null,
    source: "vision",
    confidence: agreement === "agree" ? Math.min(ca, cb) : agreement === "single" ? Math.min(ca, cb) * 0.6 : Math.min(ca, cb),
    agreement,
    note: agreement === "disagree" ? `Model A: ${String(av)} · Model B: ${String(bv)}` : undefined,
    evidence,
  };
}

export interface FieldMeasurements {
  front: number | null;
  rear: number | null;
  side1: number | null;
  side2: number | null;
  heightM: number | null;
}

const tape = (v: number | null, evidence: string[] = []): Observed<number> => ({
  value: v,
  source: "tape",
  confidence: v === null ? 0 : 1,
  agreement: v === null ? "n/a" : "single",
  evidence,
});

export function buildObservation(
  p: ModelVerdict,
  v: ModelVerdict,
  m: FieldMeasurements,
  photoIds: string[],
): Observation {
  const ev = (field: string) => {
    const idx = new Set<number>();
    for (const e of [...p.evidence, ...v.evidence]) if (e.field === field) idx.add(e.photo);
    return [...idx].map((i) => photoIds[i]).filter(Boolean);
  };

  const storeys = merge(p.storeys, v.storeys, p.confidence.storeys, v.confidence.storeys, ev("storeys"));
  const stilt = merge(p.stilt, v.stilt, p.confidence.stilt, v.confidence.stilt, ev("stilt"));

  let heightM: Observed<number>;
  if (m.heightM !== null) heightM = tape(m.heightM);
  else if (storeys.agreement === "agree" && storeys.value !== null)
    heightM = {
      value: estimateHeight(storeys.value, stilt.value === "open" || stilt.value === "enclosed"),
      source: "estimate",
      confidence: storeys.confidence,
      agreement: "agree",
      note: "Estimated from agreed floor count × 3.0 m + plinth (+ stilt).",
      evidence: storeys.evidence,
    };
  else heightM = { value: null, source: "estimate", confidence: 0, agreement: "n/a" };

  return {
    storeys,
    stilt,
    groundFloorUse: merge(p.groundFloorUse, v.groundFloorUse, p.confidence.use, v.confidence.use, ev("groundFloorUse")),
    rooftop: merge(p.rooftop, v.rooftop, p.confidence.rooftop, v.confidence.rooftop, ev("rooftop")),
    basement: merge(p.basement, v.basement, p.confidence.basement, v.confidence.basement, ev("basement")),
    heightM,
    setbacks: {
      front: tape(m.front),
      rear: tape(m.rear),
      side1: tape(m.side1),
      side2: tape(m.side2),
    },
  };
}
