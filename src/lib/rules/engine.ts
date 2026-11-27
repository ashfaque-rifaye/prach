import type { Check, CheckStatus, Observation, Observed, Permit, RuleRef, Source } from "../types";
import { PACKS, RULES } from "./packs";

/**
 * Deterministic rule engine. The AI never decides a verdict: it only proposes
 * observations. This file compares those observations with the sanction and the
 * statute, with explicit measurement tolerances, and abstains ("needs_human")
 * whenever the evidence is not strong enough.
 */

export const TOLERANCE_M: Record<Source, number> = {
  tape: 0.1,
  inspector: 0.1,
  estimate: 0.6,
  vision: 0.75,
};

export const MIN_CONFIDENCE = 0.7;
export const FLOOR_HEIGHT_M = 3.0;
export const PLINTH_M = 0.45;
export const STILT_HEIGHT_M = 2.4;

const fmt = (n: number) => (Number.isFinite(n) ? `${+n.toFixed(2)} m` : "no limit");

function weak<T>(o: Observed<T>): string | null {
  if (o.value === null || o.value === undefined) return "Not observed";
  if (o.agreement === "disagree") return "The two models disagree";
  if (o.source === "vision" && o.confidence < MIN_CONFIDENCE)
    return `Low confidence (${Math.round(o.confidence * 100)}%)`;
  return null;
}

/** Observed must not exceed limit. */
export function compareMax(observed: number, limit: number, tol: number): CheckStatus {
  if (observed - tol > limit) return "deviation";
  if (observed + tol <= limit) return "pass";
  return "needs_human";
}

/** Observed must be at least limit. */
export function compareMin(observed: number, limit: number, tol: number): CheckStatus {
  if (observed + tol < limit) return "deviation";
  if (observed - tol >= limit) return "pass";
  return "needs_human";
}

export function estimateHeight(storeys: number, stilt: boolean): number {
  return +(PLINTH_M + (stilt ? STILT_HEIGHT_M : 0) + storeys * FLOOR_HEIGHT_M).toFixed(2);
}

const storeyLabel = (n: number, stilt = false) =>
  `${stilt ? "Stilt + " : ""}${n <= 1 ? "G" : `G+${n - 1}`} (${n} ${n === 1 ? "floor" : "floors"})`;

export function evaluate(permit: Permit, obs: Observation): Check[] {
  const pack = PACKS[permit.jurisdiction];
  const selfCert = permit.route === "self-certified" ? pack.selfCert : undefined;
  const checks: Check[] = [];
  const stat = (r: RuleRef[]) => r;

  // ---- 1. Floors ---------------------------------------------------------
  {
    const statMax = pack.maxStoreys(permit.areaClass, permit.sanctionedStilt);
    const scMax = selfCert?.maxStoreys ?? Infinity;
    const limit = Math.min(permit.sanctionedStoreys, statMax, scMax);
    const reason = weak(obs.storeys);
    const v = obs.storeys.value ?? 0;
    const status: CheckStatus = reason ? "needs_human" : v > limit ? "deviation" : "pass";
    const rules = [RULES.sanction, ...(pack.status === "ready" ? [RULES.tn_r35_height] : []), ...(selfCert ? [RULES.tn_selfcert] : [])];
    checks.push({
      id: "floors",
      title: "Number of floors",
      category: "floors",
      status,
      severity: "critical",
      sanctioned: storeyLabel(permit.sanctionedStoreys, permit.sanctionedStilt),
      statutory: Number.isFinite(Math.min(statMax, scMax))
        ? `Up to ${Math.min(statMax, scMax)} floors${selfCert ? " (self-certified route)" : ""}`
        : "Rule table pending",
      observed: obs.storeys.value === null ? "—" : storeyLabel(v),
      explanation: reason
        ? `${reason}. A person must count the floors before this goes in the memo.`
        : v > limit
          ? `${v - limit} more ${v - limit === 1 ? "floor" : "floors"} than allowed. Both models counted ${v}.`
          : `Floor count matches what is allowed. Both models counted ${v}.`,
      rules: stat(rules),
      evidence: obs.storeys.evidence ?? [],
      source: obs.storeys.source,
      agreement: obs.storeys.agreement,
    });
  }

  // ---- 2. Height ---------------------------------------------------------
  {
    const statMax = pack.maxHeightM(permit.areaClass);
    const scMax = selfCert?.maxHeightM ?? Infinity;
    const limit = Math.min(permit.sanctionedHeightM, statMax, scMax);
    const h = obs.heightM;
    const tol = TOLERANCE_M[h.source];
    const status: CheckStatus = h.value === null ? "needs_human" : compareMax(h.value, limit, tol);
    checks.push({
      id: "height",
      title: "Building height",
      category: "height",
      status,
      severity: "critical",
      sanctioned: fmt(permit.sanctionedHeightM),
      statutory: `Max ${fmt(Math.min(statMax, scMax))}`,
      observed: h.value === null ? "—" : `${h.source === "tape" ? "" : "≈ "}${fmt(h.value)} (±${tol} m, ${h.source})`,
      explanation:
        h.value === null
          ? "Height not measured."
          : status === "deviation"
            ? `Exceeds the limit of ${fmt(limit)} even after allowing ±${tol} m for ${h.source === "estimate" ? "estimating from floor count" : "measurement error"}.`
            : status === "pass"
              ? `Within ${fmt(limit)} including the ±${tol} m margin.`
              : `Too close to the ${fmt(limit)} limit to call with ±${tol} m accuracy. Measure with a laser or tape.`,
      rules: [RULES.sanction, ...(pack.status === "ready" ? [RULES.tn_r35_height, RULES.tn_r2_height] : []), ...(selfCert ? [RULES.tn_selfcert] : [])],
      evidence: h.evidence ?? [],
      source: h.source,
      agreement: h.agreement,
    });
  }

  // ---- 3. Setbacks -------------------------------------------------------
  const heightForRules = obs.heightM.value ?? permit.sanctionedHeightM;
  const sides = pack.sideSetbacksM(permit.plotWidthM, heightForRules);
  const setbackSpecs: {
    key: "front" | "rear" | "side1" | "side2";
    title: string;
    statMin: number | null;
    rule?: RuleRef;
    severity: Check["severity"];
  }[] = [
    {
      key: "front",
      title: "Front setback",
      statMin: pack.status === "ready" ? pack.frontSetbackM(permit.areaClass, permit.roadWidthM) : null,
      rule: RULES.tn_r35_front,
      severity: "major",
    },
    {
      key: "rear",
      title: "Rear setback",
      statMin: pack.status === "ready" ? pack.rearSetbackM(heightForRules) : null,
      rule: RULES.tn_r35_rear,
      severity: "major",
    },
    { key: "side1", title: "Side setback (left)", statMin: sides ? sides[0] : null, rule: RULES.tn_r35_side, severity: "minor" },
    { key: "side2", title: "Side setback (right)", statMin: sides ? sides[1] : null, rule: RULES.tn_r35_side, severity: "minor" },
  ];
  for (const s of setbackSpecs) {
    const o = obs.setbacks[s.key];
    const sanctioned = permit.setbacks[s.key];
    const limit = Math.max(sanctioned, s.statMin ?? 0);
    const tol = TOLERANCE_M[o.source];
    const status: CheckStatus = o.value === null ? "needs_human" : compareMin(o.value, limit, tol);
    checks.push({
      id: `setback_${s.key}`,
      title: s.title,
      category: "setback",
      status,
      severity: s.severity,
      sanctioned: fmt(sanctioned),
      statutory: s.statMin === null ? "Table pending" : `Min ${fmt(s.statMin)}`,
      observed: o.value === null ? "—" : `${fmt(o.value)} (${o.source})`,
      explanation:
        o.value === null
          ? "Not measured on site."
          : status === "deviation"
            ? `Short by ${fmt(limit - o.value)} against the required ${fmt(limit)}.${s.key === "front" ? " Front open space is what fire tenders and the road need." : ""}`
            : status === "pass"
              ? `Meets the required ${fmt(limit)}.`
              : `Within ±${tol} m of the ${fmt(limit)} requirement. Re-measure.`,
      rules: [RULES.sanction, ...(s.statMin !== null && s.rule ? [s.rule] : [])],
      evidence: o.evidence ?? [],
      source: o.source,
      agreement: o.agreement,
    });
  }

  // ---- 4. Ground-floor use ----------------------------------------------
  {
    const o = obs.groundFloorUse;
    const reason = weak(o) ?? (o.value === "unclear" ? "Use could not be determined from photos" : null);
    const mismatch = permit.use === "residential" && (o.value === "commercial" || o.value === "mixed");
    checks.push({
      id: "use",
      title: "Ground-floor use",
      category: "use",
      status: reason ? "needs_human" : mismatch ? "deviation" : "pass",
      severity: "major",
      sanctioned: permit.use,
      statutory: "As sanctioned",
      observed: o.value ?? "—",
      explanation: reason
        ? `${reason}.`
        : mismatch
          ? `Shop or commercial frontage seen on a ${permit.use} sanction. ${o.note ?? ""}`.trim()
          : "Use matches the sanction.",
      rules: [RULES.sanction],
      evidence: o.evidence ?? [],
      source: o.source,
      agreement: o.agreement,
    });
  }

  // ---- 5. Stilt ----------------------------------------------------------
  {
    const o = obs.stilt;
    const reason = weak(o) ?? (o.value === "unclear" ? "Stilt floor not clearly visible" : null);
    let status: CheckStatus = "pass";
    let explanation = "Stilt floor matches the sanction.";
    if (reason) {
      status = "needs_human";
      explanation = `${reason}.`;
    } else if (o.value === "enclosed") {
      status = "deviation";
      explanation = "Stilt parking floor has been enclosed. An enclosed stilt counts towards FSI and is usually a converted habitable floor or shop.";
    } else if (o.value === "open" && !permit.sanctionedStilt) {
      status = "needs_human";
      explanation = "A stilt floor exists but the sanction shows none. Check the approved section drawing.";
    }
    checks.push({
      id: "stilt",
      title: "Stilt floor",
      category: "stilt",
      status,
      severity: "major",
      sanctioned: permit.sanctionedStilt ? "Open stilt parking" : "No stilt",
      statutory: "Stilt must stay open",
      observed: o.value ?? "—",
      explanation,
      rules: [RULES.sanction, ...(pack.status === "ready" ? [RULES.tn_r35_stilt] : [])],
      evidence: o.evidence ?? [],
      source: o.source,
      agreement: o.agreement,
    });
  }

  // ---- 6. Rooftop structures --------------------------------------------
  {
    const o = obs.rooftop;
    const reason = weak(o) ?? (o.value === "unclear" ? "Roof not visible" : null);
    let status: CheckStatus = "pass";
    let explanation = "No structure on the terrace beyond what the rules exclude.";
    if (reason) {
      status = "needs_human";
      explanation = `${reason}.`;
    } else if (o.value === "partial_floor") {
      status = "deviation";
      explanation = "A roofed structure on the terrace beyond a stair or lift room. A roof over the terrace counts as a floor.";
    } else if (o.value === "room") {
      status = "needs_human";
      explanation = "A room on the terrace. A stair-head or lift room is excluded from height; anything larger is a floor. A person should confirm.";
    }
    checks.push({
      id: "rooftop",
      title: "Terrace structures",
      category: "rooftop",
      status,
      severity: "major",
      sanctioned: "Open terrace",
      statutory: "Roofed terrace = floor",
      observed: o.value?.replace("_", " ") ?? "—",
      explanation,
      rules: [RULES.sanction, ...(pack.status === "ready" ? [RULES.tn_r35_terrace, RULES.tn_r2_height] : [])],
      evidence: o.evidence ?? [],
      source: o.source,
      agreement: o.agreement,
    });
  }

  // ---- 7. Basement -------------------------------------------------------
  {
    const o = obs.basement;
    const reason = weak(o) ?? (o.value === "unclear" ? "Basement entrance not visible" : null);
    const extra = o.value === "visible" && !permit.sanctionedBasement;
    checks.push({
      id: "basement",
      title: "Basement",
      category: "basement",
      status: reason ? "needs_human" : extra ? "deviation" : "pass",
      severity: "major",
      sanctioned: permit.sanctionedBasement ? "Basement sanctioned" : "No basement",
      statutory: "As sanctioned",
      observed: o.value ?? "—",
      explanation: reason ? `${reason}.` : extra ? "A basement or basement ramp is visible but none was sanctioned." : "Matches the sanction.",
      rules: [RULES.sanction],
      evidence: o.evidence ?? [],
      source: o.source,
      agreement: o.agreement,
    });
  }

  return checks;
}

export interface Verdict {
  status: "compliant" | "deviations" | "review";
  deviations: number;
  review: number;
  passed: number;
  score: number; // 0..100, share of checks that passed
}

export function summarize(checks: Check[]): Verdict {
  const deviations = checks.filter((c) => c.status === "deviation").length;
  const review = checks.filter((c) => c.status === "needs_human").length;
  const passed = checks.length - deviations - review;
  return {
    status: deviations > 0 ? "deviations" : review > 0 ? "review" : "compliant",
    deviations,
    review,
    passed,
    score: checks.length ? Math.round((passed / checks.length) * 100) : 0,
  };
}
