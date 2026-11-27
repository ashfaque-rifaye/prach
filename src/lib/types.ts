// Core domain types for Prach: a sanctioned permit, what was observed on site,
// and the rule-cited checks the engine produces.

export type Jurisdiction = "TN-CDBR-2019" | "MP-BVN-2012";
export type PermitRoute = "self-certified" | "regular";
export type AreaClass = "other" | "continuous" | "ews";

export interface Permit {
  id: string;
  jurisdiction: Jurisdiction;
  route: PermitRoute;
  areaClass: AreaClass;
  permitNo: string;
  ownerLabel: string; // never a real name in demo data
  address: string;
  issuedOn: string; // ISO date
  plotAreaSqft: number;
  plotWidthM: number;
  roadWidthM: number;
  builtUpSqft: number;
  dwellingUnits: number;
  use: "residential" | "commercial" | "mixed";
  /** Floors above ground including ground floor. G+1 = 2. */
  sanctionedStoreys: number;
  sanctionedStilt: boolean;
  sanctionedHeightM: number;
  sanctionedBasement: boolean;
  setbacks: { front: number; rear: number; side1: number; side2: number };
}

export type Source = "vision" | "tape" | "estimate" | "inspector";
export type Agreement = "agree" | "disagree" | "single" | "n/a";

export interface Observed<T> {
  value: T | null;
  source: Source;
  confidence: number; // 0..1
  agreement: Agreement;
  note?: string;
  evidence?: string[]; // photo ids
}

export interface Observation {
  storeys: Observed<number>;
  stilt: Observed<"none" | "open" | "enclosed" | "unclear">;
  groundFloorUse: Observed<"residential" | "commercial" | "mixed" | "unclear">;
  rooftop: Observed<"none" | "parapet_only" | "room" | "partial_floor" | "unclear">;
  basement: Observed<"none" | "visible" | "unclear">;
  heightM: Observed<number>;
  setbacks: {
    front: Observed<number>;
    rear: Observed<number>;
    side1: Observed<number>;
    side2: Observed<number>;
  };
}

export type CheckStatus = "pass" | "deviation" | "needs_human";

export interface RuleRef {
  id: string;
  code: string; // e.g. "TNCDBR 2019 r.35(1)(a)"
  title: string;
  text: string; // short paraphrase or quote of the clause
  source: string; // URL
  verification: "gazette" | "secondary-copy" | "secondary-summary";
}

export interface Check {
  id: string;
  title: string;
  category: "floors" | "height" | "setback" | "use" | "stilt" | "rooftop" | "basement";
  status: CheckStatus;
  severity: "critical" | "major" | "minor";
  sanctioned: string;
  statutory: string;
  observed: string;
  explanation: string;
  rules: RuleRef[];
  evidence: string[];
  source: Source | "mixed";
  agreement: Agreement;
}

export interface Photo {
  id: string;
  slot: CaptureSlot;
  dataUrl: string;
  sha256: string;
  capturedAt: string;
  lat?: number;
  lng?: number;
  accuracyM?: number;
  synthetic?: boolean;
}

export type CaptureSlot = "front" | "left" | "right" | "rear" | "road" | "entrance";

export interface ModelVerdict {
  model: string;
  storeys: number | null;
  stilt: Observation["stilt"]["value"];
  groundFloorUse: Observation["groundFloorUse"]["value"];
  rooftop: Observation["rooftop"]["value"];
  basement: Observation["basement"]["value"];
  confidence: { storeys: number; stilt: number; use: number; rooftop: number; basement: number };
  evidence: { photo: number; field: string; note: string; box?: { x: number; y: number; w: number; h: number } }[];
  abstain?: string;
  latencyMs?: number;
}

export interface Inspection {
  id: string;
  createdAt: string;
  mode: "demo" | "live";
  permit: Permit;
  photos: Photo[];
  observation?: Observation;
  verdicts?: { proposer: ModelVerdict; verifier: ModelVerdict };
  checks?: Check[];
  approvedBy?: string;
  approvedAt?: string;
  memoHash?: string;
}
