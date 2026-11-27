import type { AreaClass, Jurisdiction, RuleRef } from "../types";

/**
 * Machine-readable rule tables. Every value carries the clause it came from and
 * how well that clause has been verified. Nothing here is invented: values that
 * could not be read from a source are left out and the pack is marked partial.
 */

const IK_R35 = "https://indiankanoon.org/doc/185853057/";
const IK_ACT = "https://indiankanoon.org/doc/174645875/";
const TN_SELFCERT = "https://www.lexology.com/library/detail.aspx?g=7a53657d-94f0-478a-95e2-bdc5a38e71f5";
const CAG_MP =
  "https://cag.gov.in/webroot/uploads/download_audit_report/2025/Report-No-05-MP-Town-Planning-English_15-11-2025-signed-(1)-069985b0813fdf7.38091434.pdf";

export const RULES: Record<string, RuleRef> = {
  tn_r35_height: {
    id: "tn_r35_height",
    code: "TNCDBR 2019 r.35(1)(a)(B)",
    title: "Maximum height, non-high-rise",
    text: "Other areas: GF + 2F or Stilt + 3F, subject to a maximum of 12 m. EWS areas: GF + 1F or Stilt + 2F, max 9 m.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r35_front: {
    id: "tn_r35_front",
    code: "TNCDBR 2019 r.35(1)(a)(E)(i)",
    title: "Front setback by abutting road width",
    text: "Other areas: road up to 9 m → 1.5 m; 9–18 m → 3.0 m; 18–30.5 m → 4.5 m; above 30.5 m → 6.0 m. Continuous building areas 1.5 m; EWS 1.0 m.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r35_rear: {
    id: "tn_r35_rear",
    code: "TNCDBR 2019 r.35(1)(a)(E)(ii)",
    title: "Rear setback by building height",
    text: "Building height up to 7 m → Nil; above 7 m up to 12 m → 1.5 m.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r35_side: {
    id: "tn_r35_side",
    code: "TNCDBR 2019 r.35(1)(a)(E)(ii)",
    title: "Side setback by plot width and height",
    text: "Plot width up to 7 m: height ≤ 9 m → 1 m one side; > 9 m → 1 m both sides. Width 7–12 m: height ≤ 6 m → 1 m one side; 6–9 m → 1.5 m one side; > 9 m → 1.5 m both sides. Column alignment in the published copy is unverified.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r35_stilt: {
    id: "tn_r35_stilt",
    code: "TNCDBR 2019 r.35(10)",
    title: "Enclosed stilt floor",
    text: "A stilt floor meant for parking shall not be enclosed; if enclosed it is counted for FSI.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r2_height: {
    id: "tn_r2_height",
    code: "TNCDBR 2019 r.2(57)",
    title: "How building height is measured",
    text: "Measured from formed ground level to the roof of the topmost livable floor; stair-head rooms, lift rooms, tanks and parapets up to 1.5 m are excluded.",
    source: IK_ACT,
    verification: "secondary-copy",
  },
  tn_r35_terrace: {
    id: "tn_r35_terrace",
    code: "TNCDBR 2019 r.35(16)",
    title: "Roofed terrace structures",
    text: "A roof over the terrace floor for plant or other structures shall be counted as a floor.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_selfcert: {
    id: "tn_selfcert",
    code: "TN self-certification scheme (Jul 2024)",
    title: "Instant self-certified permit limits",
    text: "Residential, plot up to 2,500 sq ft, built-up up to 3,500 sq ft, up to two dwelling units, ground or ground + 1 floor, height not exceeding 7 m. Issued without a completion certificate.",
    source: TN_SELFCERT,
    verification: "secondary-summary",
  },
  tn_r35_fsi: {
    id: "tn_r35_fsi",
    code: "TNCDBR 2019 r.35(1)(a)(D)",
    title: "Normally permissible FSI",
    text: "Normally permissible FSI 2.0 for non-high-rise buildings up to 16 dwellings / 300 sq m commercial. Plot coverage is not stated in the published copy.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  tn_r35b: {
    id: "tn_r35b",
    code: "TNCDBR 2019 r.35(1)(b)",
    title: "Non-high-rise above 16 dwellings / 300 sq m commercial",
    text: "Minimum road width 9.0 m; maximum height 18.30 m. Side and rear setbacks by height: up to 7 m → 1.0 m; 7–12 m → 1.5 m; 12–16 m → 2.5 m; 16–18.30 m → 3.0 m. Front by road width: 9–18 m → 3.0 m; 18–30.5 m → 4.5 m; above 30.5 m → 6.0 m.",
    source: IK_R35,
    verification: "secondary-copy",
  },
  aai_height: {
    id: "aai_height",
    code: "MoCA GSR 751(E), 2015",
    title: "Height restrictions near aerodromes",
    text: "Near a civil aerodrome the permissible top elevation comes from AAI's colour-coded zoning map; above it, an AAI height NOC (NOCAS) is needed before a permit.",
    source: "https://nocas2.aai.aero/nocas/",
    verification: "secondary-summary",
  },
  crz_2019: {
    id: "crz_2019",
    code: "CRZ Notification 2019 (MoEFCC)",
    title: "Coastal Regulation Zone",
    text: "Land within 500 m of the High Tide Line is in the CRZ; construction there depends on the CRZ category in the approved Coastal Zone Management Plan.",
    source: "https://moef.gov.in/",
    verification: "secondary-summary",
  },
  sanction: {
    id: "sanction",
    code: "Sanctioned permit",
    title: "Conditions of this specific permit",
    text: "Construction must match the sanctioned plan: floors, height, setbacks, use and dwelling units as approved.",
    source: "",
    verification: "gazette",
  },
  cag_mp: {
    id: "cag_mp",
    code: "CAG Report No. 5 of 2025 (MP)",
    title: "Why this matters",
    text: "33,018 permissions in 2018–21; none inspected except two cases in Ujjain. 95 of 185 jointly verified buildings (51%) deviated.",
    source: CAG_MP,
    verification: "gazette",
  },
};

export interface RulePack {
  jurisdiction: Jurisdiction;
  name: string;
  short: string;
  status: "ready" | "partial";
  statusNote: string;
  maxHeightM: (area: AreaClass) => number;
  maxStoreys: (area: AreaClass, stilt: boolean) => number;
  frontSetbackM: (area: AreaClass, roadWidthM: number) => number;
  rearSetbackM: (heightM: number) => number;
  /** Returns [one side, other side]. */
  sideSetbacksM: (plotWidthM: number, heightM: number) => [number, number] | null;
  selfCert?: { maxPlotSqft: number; maxBuiltUpSqft: number; maxStoreys: number; maxHeightM: number; maxUnits: number };
}

export const TN_PACK: RulePack = {
  jurisdiction: "TN-CDBR-2019",
  name: "Tamil Nadu Combined Development and Building Rules, 2019",
  short: "TN CDBR 2019",
  status: "ready",
  statusNote:
    "Transcribed from the Indian Kanoon copy of Rule 35 (last updated 5 Mar 2020). Check against the current gazette before any enforcement use.",
  maxHeightM: (area) => (area === "ews" ? 9 : 12),
  // Floors above an open stilt are counted; the open stilt itself is not.
  maxStoreys: (area) => (area === "ews" ? 2 : 3),
  frontSetbackM: (area, road) => {
    if (area === "continuous") return 1.5;
    if (area === "ews") return 1.0;
    if (road <= 9) return 1.5;
    if (road <= 18) return 3.0;
    if (road <= 30.5) return 4.5;
    return 6.0;
  },
  rearSetbackM: (h) => (h <= 7 ? 0 : 1.5),
  sideSetbacksM: (w, h) => {
    if (w <= 7) return h <= 9 ? [1, 0] : [1, 1];
    if (w <= 12) {
      if (h <= 6) return [1, 0];
      if (h <= 9) return [1.5, 0];
      return [1.5, 1.5];
    }
    return null; // wider plots: band not transcribed yet
  },
  selfCert: { maxPlotSqft: 2500, maxBuiltUpSqft: 3500, maxStoreys: 2, maxHeightM: 7, maxUnits: 2 },
};

export const MP_PACK: RulePack = {
  jurisdiction: "MP-BVN-2012",
  name: "Madhya Pradesh Bhumi Vikas Rules, 2012",
  short: "MP BVN 2012",
  status: "partial",
  statusNote:
    "Rule 42 setback tables are not yet extracted (official PDF unreadable from here). Checks run against the sanctioned permit only.",
  maxHeightM: () => Number.POSITIVE_INFINITY,
  maxStoreys: () => Number.POSITIVE_INFINITY,
  frontSetbackM: () => 0,
  rearSetbackM: () => 0,
  sideSetbacksM: () => null,
};

export const PACKS: Record<Jurisdiction, RulePack> = {
  "TN-CDBR-2019": TN_PACK,
  "MP-BVN-2012": MP_PACK,
};
