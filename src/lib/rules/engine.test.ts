import { describe, expect, it } from "vitest";
import { compareMax, compareMin, estimateHeight, evaluate, summarize } from "./engine";
import { PACKS } from "./packs";
import { buildObservation } from "../observe";
import { DEMO_MEASUREMENTS, DEMO_PERMIT, DEMO_VERDICTS } from "../demo";
import type { ModelVerdict, Permit } from "../types";

const byId = (checks: ReturnType<typeof evaluate>, id: string) => checks.find((c) => c.id === id)!;

const cleanVerdict = (model: string): ModelVerdict => ({
  model,
  storeys: 2,
  stilt: "none",
  groundFloorUse: "residential",
  rooftop: "parapet_only",
  basement: "none",
  confidence: { storeys: 0.95, stilt: 0.9, use: 0.9, rooftop: 0.9, basement: 0.9 },
  evidence: [],
});

describe("tolerance comparisons", () => {
  it("max: clear pass, clear deviation, and abstain inside the band", () => {
    expect(compareMax(6.0, 7, 0.6)).toBe("pass");
    expect(compareMax(9.45, 7, 0.6)).toBe("deviation");
    expect(compareMax(7.3, 7, 0.6)).toBe("needs_human");
  });
  it("min: clear pass, clear deviation, and abstain inside the band", () => {
    expect(compareMin(1.8, 1.5, 0.1)).toBe("pass");
    expect(compareMin(0.9, 1.5, 0.1)).toBe("deviation");
    expect(compareMin(1.45, 1.5, 0.1)).toBe("needs_human");
  });
});

describe("TN CDBR 2019 tables", () => {
  const tn = PACKS["TN-CDBR-2019"];
  it("front setback follows road width bands", () => {
    expect(tn.frontSetbackM("other", 7.2)).toBe(1.5);
    expect(tn.frontSetbackM("other", 12)).toBe(3);
    expect(tn.frontSetbackM("other", 24)).toBe(4.5);
    expect(tn.frontSetbackM("other", 40)).toBe(6);
    expect(tn.frontSetbackM("ews", 40)).toBe(1);
  });
  it("rear setback is nil up to 7 m height", () => {
    expect(tn.rearSetbackM(7)).toBe(0);
    expect(tn.rearSetbackM(9.5)).toBe(1.5);
  });
  it("height estimate from floors", () => {
    expect(estimateHeight(3, false)).toBe(9.45);
    expect(estimateHeight(2, true)).toBe(8.85);
  });
});

describe("demo inspection", () => {
  const obs = buildObservation(DEMO_VERDICTS.proposer, DEMO_VERDICTS.verifier, DEMO_MEASUREMENTS, ["p0", "p1", "p2", "p3", "p4", "p5"]);
  const checks = evaluate(DEMO_PERMIT, obs);

  it("flags the extra floor when both models agree", () => {
    expect(obs.storeys.agreement).toBe("agree");
    expect(byId(checks, "floors").status).toBe("deviation");
  });
  it("flags estimated height over the 7 m self-certification cap", () => {
    expect(byId(checks, "height").status).toBe("deviation");
  });
  it("flags the short front setback measured by tape", () => {
    expect(byId(checks, "setback_front").status).toBe("deviation");
  });
  it("flags commercial use on a residential sanction", () => {
    expect(byId(checks, "use").status).toBe("deviation");
  });
  it("routes the rooftop disagreement to a person instead of guessing", () => {
    expect(obs.rooftop.agreement).toBe("disagree");
    expect(byId(checks, "rooftop").status).toBe("needs_human");
  });
  it("cites a rule on every deviation", () => {
    for (const c of checks.filter((c) => c.status === "deviation")) expect(c.rules.length).toBeGreaterThan(0);
  });
  it("summarises", () => {
    const s = summarize(checks);
    expect(s.status).toBe("deviations");
    expect(s.deviations).toBeGreaterThanOrEqual(4);
  });
});

describe("a compliant G+1 house", () => {
  const permit: Permit = { ...DEMO_PERMIT };
  const obs = buildObservation(cleanVerdict("a"), cleanVerdict("b"), { front: 1.7, rear: 0.2, side1: 1.7, side2: 0.1, heightM: 6.6 }, []);
  const checks = evaluate(permit, obs);
  it("passes every check", () => {
    expect(checks.filter((c) => c.status !== "pass").map((c) => c.id)).toEqual([]);
    expect(summarize(checks).status).toBe("compliant");
  });
  it("a single uncertain model abstains rather than passing", () => {
    const low = { ...cleanVerdict("b"), storeys: null };
    const o = buildObservation({ ...cleanVerdict("a"), confidence: { ...cleanVerdict("a").confidence, storeys: 0.8 } }, low, { front: 1.7, rear: 0.2, side1: 1.7, side2: 0.1, heightM: 6.6 }, []);
    expect(byId(evaluate(permit, o), "floors").status).toBe("needs_human");
  });
});

describe("MP pack (partial)", () => {
  it("checks against the sanction only and never invents statutory limits", () => {
    const permit: Permit = { ...DEMO_PERMIT, jurisdiction: "MP-BVN-2012", route: "regular" };
    const obs = buildObservation(cleanVerdict("a"), cleanVerdict("b"), { front: 1.7, rear: 0.2, side1: 1.7, side2: 0.1, heightM: 6.6 }, []);
    const checks = evaluate(permit, obs);
    expect(byId(checks, "setback_front").statutory).toBe("Table pending");
    expect(byId(checks, "floors").rules.map((r) => r.id)).toEqual(["sanction"]);
  });
});
