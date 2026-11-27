import type { AreaClass, Permit, RuleRef } from "../types";
import { RULES, TN_PACK } from "../rules/packs";
import { FLOOR_HEIGHT_M, PLINTH_M, STILT_HEIGHT_M } from "../rules/engine";
import { COAST_CHENNAI, SQFT_PER_M2, distanceToPolylineKm, nearestAerodrome, type LatLng } from "./geo";

/**
 * Pre-approval feasibility. Given a plot and a proposed building, apply the same
 * TN CDBR 2019 tables the inspection engine uses and say, rule by rule, whether
 * the design can be sanctioned as drawn. Deterministic: no model involved.
 */

export type Use = "residential" | "commercial" | "mixed";
export type Rooftop = "none" | "stair_head" | "room";

export interface Proposal {
  areaClass: AreaClass;
  use: Use;
  plotWidthM: number; // frontage
  plotDepthM: number;
  roadWidthM: number;
  storeys: number; // floors above ground (or above the stilt)
  stilt: boolean;
  units: number;
  rooftop: Rooftop;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  floorHeightM: number;
}

export type FeasStatus = "pass" | "fail" | "review";

export interface FeasCheck {
  id: string;
  title: string;
  status: FeasStatus;
  proposed: string;
  required: string;
  note: string;
  rule: RuleRef;
  /** Which part of the 3D model to highlight. */
  target?: "height" | "front" | "rear" | "side1" | "side2" | "floors" | "fsi" | "road" | "site";
  weight: number;
}

export type Band = "35(1)(a)" | "35(1)(b)" | "high-rise";

export interface Feasibility {
  band: Band;
  heightM: number;
  floorsCounted: number;
  footprintM2: number;
  builtUpM2: number;
  plotM2: number;
  fsi: number;
  coverage: number;
  route: "self-certified" | "regular" | "not-permissible";
  score: number; // 0..100
  verdict: "approvable" | "conditional" | "not-approvable";
  checks: FeasCheck[];
  /** Minimum setbacks and the height cap the rules allow for this plot. */
  envelope: { front: number; rear: number; side1: number; side2: number; maxHeightM: number; maxFloors: number };
}

export const FSI_MAX = 2.0;
export const AAI_RADIUS_KM = 20;
export const CRZ_M = 500;

const m = (n: number) => `${+n.toFixed(2)} m`;

export function proposalHeight(p: Pick<Proposal, "storeys" | "stilt" | "floorHeightM">): number {
  return +(PLINTH_M + (p.stilt ? STILT_HEIGHT_M : 0) + p.storeys * p.floorHeightM).toFixed(2);
}

function footprint(p: Proposal) {
  const w = Math.max(0, p.plotWidthM - p.setbacks.side1 - p.setbacks.side2);
  const d = Math.max(0, p.plotDepthM - p.setbacks.front - p.setbacks.rear);
  return { w, d, area: w * d };
}

/** Side and rear setback for 35(1)(b) by building height. */
export function bandBSideRear(h: number): number {
  if (h <= 7) return 1.0;
  if (h <= 12) return 1.5;
  if (h <= 16) return 2.5;
  return 3.0;
}

function bandOf(p: Proposal, h: number): Band {
  const commercialM2 = p.use === "residential" ? 0 : footprint(p).area * (p.use === "commercial" ? p.storeys : 1);
  const small = p.units <= 16 && commercialM2 <= 300;
  if (h > 18.3) return "high-rise";
  return small ? "35(1)(a)" : "35(1)(b)";
}

export function evaluateProposal(p: Proposal, at?: LatLng): Feasibility {
  const h = proposalHeight(p);
  const band = bandOf(p, h);
  const fp = footprint(p);
  const plotM2 = p.plotWidthM * p.plotDepthM;
  const roomFloor = p.rooftop === "room" ? 1 : 0; // r.35(16): a roofed terrace structure counts as a floor
  const floorsCounted = p.storeys + roomFloor;
  const builtUpM2 = fp.area * p.storeys + (roomFloor ? fp.area * 0.35 : 0);
  const fsi = plotM2 > 0 ? builtUpM2 / plotM2 : 0;
  const coverage = plotM2 > 0 ? fp.area / plotM2 : 0;
  const checks: FeasCheck[] = [];

  // Envelope (what the rules require for this plot and this height)
  let env: Feasibility["envelope"];
  if (band === "35(1)(a)") {
    const sides = TN_PACK.sideSetbacksM(p.plotWidthM, h);
    env = {
      front: TN_PACK.frontSetbackM(p.areaClass, p.roadWidthM),
      rear: TN_PACK.rearSetbackM(h),
      side1: sides ? sides[0] : 0,
      side2: sides ? sides[1] : 0,
      maxHeightM: TN_PACK.maxHeightM(p.areaClass),
      maxFloors: TN_PACK.maxStoreys(p.areaClass, p.stilt),
    };
  } else {
    const sr = bandBSideRear(Math.min(h, 18.3));
    const front = p.roadWidthM <= 18 ? 3.0 : p.roadWidthM <= 30.5 ? 4.5 : 6.0;
    env = { front, rear: sr, side1: sr, side2: sr, maxHeightM: 18.3, maxFloors: p.stilt ? 6 : 5 };
  }

  // 1. Band / building class
  if (band === "high-rise") {
    checks.push({
      id: "band",
      title: "Building class",
      status: "fail",
      proposed: `${m(h)} tall`,
      required: "≤ 18.30 m for non-high-rise",
      note: "Above 18.30 m this is a high-rise building under Rule 36, which needs fire NOC, wider roads and a separate approval. Prach does not cover high-rise yet.",
      rule: RULES.tn_r35b,
      target: "height",
      weight: 3,
    });
  }

  // 2. Height
  checks.push({
    id: "height",
    title: "Building height",
    status: h <= env.maxHeightM + 1e-6 ? "pass" : "fail",
    proposed: `${m(h)} (plinth ${PLINTH_M} m${p.stilt ? ` + stilt ${STILT_HEIGHT_M} m` : ""} + ${p.storeys} × ${p.floorHeightM} m)`,
    required: `≤ ${m(env.maxHeightM)}`,
    note: "Measured from formed ground level to the roof of the topmost livable floor; stair-head rooms and parapets up to 1.5 m are excluded.",
    rule: band === "35(1)(a)" ? RULES.tn_r35_height : RULES.tn_r35b,
    target: "height",
    weight: 3,
  });

  // 3. Floors
  if (band === "35(1)(a)") {
    checks.push({
      id: "floors",
      title: "Number of floors",
      status: floorsCounted <= env.maxFloors ? "pass" : "fail",
      proposed: `${p.stilt ? "Stilt + " : ""}${floorsCounted} floor${floorsCounted === 1 ? "" : "s"}${roomFloor ? " (terrace room counts as a floor)" : ""}`,
      required: p.areaClass === "ews" ? "GF + 1F or Stilt + 2F" : "GF + 2F or Stilt + 3F",
      note: roomFloor ? "A roofed structure on the terrace is counted as a floor under r.35(16). Use a stair-head room instead." : "Floors above an open stilt count; the open stilt itself does not.",
      rule: roomFloor ? RULES.tn_r35_terrace : RULES.tn_r35_height,
      target: "floors",
      weight: 3,
    });
  }

  // 4. Road width (35(1)(b) only; the 35(1)(a) column mapping is ambiguous in the copy)
  if (band !== "35(1)(a)") {
    checks.push({
      id: "road",
      title: "Abutting road width",
      status: p.roadWidthM >= 9 ? "pass" : "fail",
      proposed: m(p.roadWidthM),
      required: "≥ 9.0 m",
      note: "Buildings above 16 dwellings or 300 sq m commercial need a 9 m road. Widening the road by surrender of land is one way out.",
      rule: RULES.tn_r35b,
      target: "road",
      weight: 3,
    });
  }

  // 5. Setbacks
  const sb = (id: "front" | "rear" | "side1" | "side2", title: string, note: string, rule: RuleRef, weight: number) => {
    const need = env[id];
    checks.push({
      id,
      title,
      status: p.setbacks[id] + 1e-6 >= need ? "pass" : "fail",
      proposed: m(p.setbacks[id]),
      required: need === 0 ? "Nil" : `≥ ${m(need)}`,
      note,
      rule,
      target: id,
      weight,
    });
  };
  const ruleFront = band === "35(1)(a)" ? RULES.tn_r35_front : RULES.tn_r35b;
  sb("front", "Front setback", `Set by the ${m(p.roadWidthM)} abutting road${p.areaClass !== "other" ? ` and the ${p.areaClass === "ews" ? "EWS" : "continuous building"} area class` : ""}.`, ruleFront, 2);
  sb("rear", "Rear setback", `Set by the building height (${m(h)}).`, band === "35(1)(a)" ? RULES.tn_r35_rear : RULES.tn_r35b, 1.5);
  if (band === "35(1)(a)" && TN_PACK.sideSetbacksM(p.plotWidthM, h) === null) {
    checks.push({
      id: "sides",
      title: "Side setbacks",
      status: "review",
      proposed: `${m(p.setbacks.side1)} / ${m(p.setbacks.side2)}`,
      required: "Band for plots wider than 12 m not transcribed",
      note: "Prach has not transcribed the side-setback band for plots wider than 12 m. A planner must confirm.",
      rule: RULES.tn_r35_side,
      target: "side1",
      weight: 1,
    });
  } else {
    sb("side1", "Side setback (left)", "Plot width and height decide which side must stay open.", band === "35(1)(a)" ? RULES.tn_r35_side : RULES.tn_r35b, 1);
    sb("side2", "Side setback (right)", "Plot width and height decide which side must stay open.", band === "35(1)(a)" ? RULES.tn_r35_side : RULES.tn_r35b, 1);
  }

  // 6. FSI
  checks.push({
    id: "fsi",
    title: "Floor space index",
    status: fsi <= FSI_MAX + 1e-6 ? "pass" : "fail",
    proposed: `${fsi.toFixed(2)} (${Math.round(builtUpM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft on ${Math.round(plotM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft)`,
    required: `≤ ${FSI_MAX.toFixed(1)} normally permissible`,
    note: "Premium FSI above the normal limit is not modelled. Plot coverage is shown for reference only.",
    rule: RULES.tn_r35_fsi,
    target: "fsi",
    weight: 2,
  });

  // 7. Dwelling units in band (a)
  if (band === "35(1)(a)" && p.units > 16) {
    checks.push({ id: "units", title: "Dwelling units", status: "fail", proposed: `${p.units}`, required: "≤ 16", note: "", rule: RULES.tn_r35_height, weight: 1 });
  }

  // 8. Site context (needs a location)
  if (at) {
    const ad = nearestAerodrome(at);
    const near = ad.km <= AAI_RADIUS_KM;
    checks.push({
      id: "aai",
      title: "Airport height clearance",
      status: near ? "review" : "pass",
      proposed: `${ad.km.toFixed(1)} km from ${ad.code} (${ad.name})`,
      required: near ? "Top elevation within AAI's colour-coded zoning map" : `Outside ${AAI_RADIUS_KM} km`,
      note: near
        ? `Within ${AAI_RADIUS_KM} km of ${ad.code}. Check the permissible top elevation for this spot on NOCAS; ${m(h)} plus ground level must stay below it or an AAI NOC is needed.`
        : "Far from civil aerodromes; no height NOC expected.",
      rule: RULES.aai_height,
      target: "site",
      weight: 1,
    });
    const coastM = distanceToPolylineKm(at, COAST_CHENNAI) * 1000;
    const inChennai = at.lat > 12.55 && at.lat < 13.5 && at.lng > 79.9 && at.lng < 80.45;
    if (inChennai) {
      const crz = coastM <= CRZ_M + 300; // + margin for the approximate shoreline
      checks.push({
        id: "crz",
        title: "Coastal Regulation Zone",
        status: crz ? "review" : "pass",
        proposed: `≈ ${coastM < 2000 ? `${Math.round(coastM)} m` : `${(coastM / 1000).toFixed(1)} km`} from the shoreline`,
        required: `Outside ${CRZ_M} m of the High Tide Line`,
        note: crz ? "Close to the 500 m CRZ line on an approximate shoreline. Check the approved CZMP map." : "Well inland of the CRZ line.",
        rule: RULES.crz_2019,
        target: "site",
        weight: 1,
      });
    }
  }

  // Route
  const sc = TN_PACK.selfCert!;
  const plotSqft = plotM2 * SQFT_PER_M2;
  const builtSqft = builtUpM2 * SQFT_PER_M2;
  const anyFail = checks.some((c) => c.status === "fail");
  const selfCert =
    !anyFail && p.use === "residential" && plotSqft <= sc.maxPlotSqft && builtSqft <= sc.maxBuiltUpSqft && p.units <= sc.maxUnits && floorsCounted <= sc.maxStoreys && h <= sc.maxHeightM;
  const route: Feasibility["route"] = anyFail ? "not-permissible" : selfCert ? "self-certified" : "regular";

  const total = checks.reduce((s, c) => s + c.weight, 0);
  const got = checks.reduce((s, c) => s + c.weight * (c.status === "pass" ? 1 : c.status === "review" ? 0.6 : 0), 0);
  const score = Math.round((got / (total || 1)) * 100);
  const verdict: Feasibility["verdict"] = anyFail ? "not-approvable" : checks.some((c) => c.status === "review") ? "conditional" : "approvable";

  return { band, heightM: h, floorsCounted, footprintM2: fp.area, builtUpM2, plotM2, fsi, coverage, route, score, verdict, checks, envelope: env };
}

/**
 * "Make it compliant": the smallest set of edits that clears every failing
 * rule — raise setbacks to the minimum, drop floors until height, floor count
 * and FSI pass, and swap a terrace room for a stair-head room.
 */
export function fixProposal(p: Proposal, at?: LatLng): { proposal: Proposal; changes: string[] } {
  let q: Proposal = structuredClone(p);
  const changes: string[] = [];
  for (let i = 0; i < 12; i++) {
    const f = evaluateProposal(q, at);
    const fails = f.checks.filter((c) => c.status === "fail");
    if (!fails.length) break;
    const ids = new Set(fails.map((c) => c.id));
    if (ids.has("floors") && q.rooftop === "room") {
      q = { ...q, rooftop: "stair_head" };
      changes.push("Terrace room → stair-head room");
      continue;
    }
    if (ids.has("height") || ids.has("floors") || ids.has("band") || ids.has("fsi") || ids.has("road")) {
      if (q.storeys > 1) {
        q = { ...q, storeys: q.storeys - 1 };
        changes.push(`Floors → ${q.storeys}`);
        continue;
      }
    }
    let moved = false;
    for (const k of ["front", "rear", "side1", "side2"] as const) {
      if (ids.has(k) && q.setbacks[k] < f.envelope[k]) {
        q = { ...q, setbacks: { ...q.setbacks, [k]: f.envelope[k] } };
        changes.push(`${k === "side1" ? "Left side" : k === "side2" ? "Right side" : k[0].toUpperCase() + k.slice(1)} setback → ${f.envelope[k]} m`);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return { proposal: q, changes };
}

export interface SiteRecord {
  at: LatLng;
  address: string;
  bearing: number;
  groundM: number;
}

let seq = 0;
export function proposalToPermit(p: Proposal, f: Feasibility, site: SiteRecord): Permit {
  const n = String(Date.now() % 100000).padStart(5, "0") + String(seq++);
  return {
    id: `permit-${n}`,
    jurisdiction: "TN-CDBR-2019",
    route: f.route === "self-certified" ? "self-certified" : "regular",
    areaClass: p.areaClass,
    permitNo: `${f.route === "self-certified" ? "SC" : "BP"}/PRACH/${new Date().getFullYear()}/${n}`,
    ownerLabel: "Sample owner",
    address: site.address,
    issuedOn: new Date().toISOString().slice(0, 10),
    plotAreaSqft: Math.round(f.plotM2 * SQFT_PER_M2),
    plotWidthM: p.plotWidthM,
    roadWidthM: p.roadWidthM,
    builtUpSqft: Math.round(f.builtUpM2 * SQFT_PER_M2),
    dwellingUnits: p.units,
    use: p.use,
    sanctionedStoreys: p.storeys,
    sanctionedStilt: p.stilt,
    sanctionedHeightM: f.heightM,
    sanctionedBasement: false,
    setbacks: { ...p.setbacks },
  };
}

export const DEFAULT_PROPOSAL: Proposal = {
  areaClass: "other",
  use: "residential",
  plotWidthM: 9.1,
  plotDepthM: 24.5,
  roadWidthM: 7.2,
  storeys: 2,
  stilt: false,
  units: 2,
  rooftop: "stair_head",
  setbacks: { front: 2.0, rear: 1.5, side1: 1.5, side2: 0 },
  floorHeightM: FLOOR_HEIGHT_M,
};
