import type { Feasibility, Proposal } from "../site/feasibility";
import { SQFT_PER_M2 } from "../site/geo";
import type { Region } from "./rules";

/**
 * How a building permit is actually obtained, per authority. Researched from
 * the authorities' pages and secondary guides (Nov 2026); every number that is
 * not from an official notification is marked as an estimate in `basis`.
 *
 * Prach cannot file on a government portal: the submission here is a faithful
 * rehearsal that produces the same form, documents and fee sheet, then links
 * out to the real portal.
 */

export type AuthorityId = "gcc" | "cmda" | "dtcp" | "imc";

export interface Authority {
  id: AuthorityId;
  name: string;
  short: string;
  state: string;
  portal: { name: string; url: string };
  law: string;
}

export const AUTHORITIES: Record<AuthorityId, Authority> = {
  gcc: {
    id: "gcc",
    name: "Greater Chennai Corporation",
    short: "GCC",
    state: "Tamil Nadu",
    portal: { name: "TN Single Window — Online Planning Permission", url: "https://onlineppa.tn.gov.in/" },
    law: "TN Combined Development and Building Rules 2019 (powers delegated by CMDA)",
  },
  cmda: {
    id: "cmda",
    name: "Chennai Metropolitan Development Authority",
    short: "CMDA",
    state: "Tamil Nadu",
    portal: { name: "TN Single Window — Online Planning Permission", url: "https://onlineppa.tn.gov.in/" },
    law: "TN Town and Country Planning Act 1971 s.49; TN CDBR 2019",
  },
  dtcp: {
    id: "dtcp",
    name: "Directorate of Town and Country Planning (via the local body)",
    short: "DTCP",
    state: "Tamil Nadu",
    portal: { name: "TN Single Window — Online Planning Permission", url: "https://onlineppa.tn.gov.in/" },
    law: "TN CDBR 2019",
  },
  imc: {
    id: "imc",
    name: "Indore Municipal Corporation",
    short: "IMC",
    state: "Madhya Pradesh",
    portal: { name: "ABPAS 3.0 — Automated Building Plan Approval System", url: "https://abpas.mpurban.gov.in/" },
    law: "MP Bhumi Vikas Rules 2012 (amended to 2025); MP Municipal Corporation Act 1956",
  },
};

export type RouteId = "tn-self" | "tn-local" | "tn-cmda" | "imc-fast" | "imc-standard";

export interface Stage {
  id: string;
  title: string;
  who: string;
  detail: string;
  /** Typical time for this stage, in working days (0 = same session). */
  days: number;
}

export interface DocItem {
  id: string;
  title: string;
  detail: string;
  /** Prach produces it from the project. */
  generated?: boolean;
  required: boolean;
}

export interface FormField {
  id: string;
  label: string;
  value: string;
  from: "map" | "plan" | "rules" | "you";
  group: string;
}

export interface FeeLine {
  title: string;
  amount: number | null;
  basis: string;
}

export interface RouteInfo {
  id: RouteId;
  authority: Authority;
  title: string;
  why: string;
  sla: string;
  slaDays: number;
  stages: Stage[];
  documents: DocItem[];
  fees: FeeLine[];
  sources: { label: string; url: string }[];
}

/** Assumed construction cost used only for the 1% labour welfare cess estimate. */
export const COST_PER_SQFT = 2200;

export function pickRoute(region: Region, f: Feasibility, p: Proposal): RouteInfo {
  const builtSqft = f.builtUpM2 * SQFT_PER_M2;
  const plotSqft = f.plotM2 * SQFT_PER_M2;
  const cess = Math.round(builtSqft * COST_PER_SQFT * 0.01);
  const cessLine: FeeLine = { title: "Labour welfare cess (1% of construction cost)", amount: cess, basis: `Building & Other Construction Workers Cess Act 1996 · estimate at ₹${COST_PER_SQFT.toLocaleString("en-IN")}/sq ft` };

  if (region === "indore") {
    const fast = plotSqft <= 3000 && p.use === "residential" && f.route !== "not-permissible";
    const auth = AUTHORITIES.imc;
    const stages: Stage[] = [
      { id: "login", title: "Architect logs in to ABPAS", who: "COA-registered architect", detail: "Applications are filed by a licensed professional, not the owner.", days: 0 },
      { id: "form", title: "Online form + drawings (DWG)", who: "Architect", detail: "Site plan, floor plans, elevation and section in the ABPAS drawing format, with the owner's documents.", days: 0 },
      { id: "dcr", title: "Automatic drawing scrutiny", who: "ABPAS (Auto-DCR)", detail: "The drawing is checked against the Bhumi Vikas Rules: setbacks, FAR, coverage, height, road width.", days: fast ? 0 : 3 },
      { id: "docs", title: "Document check", who: "Building Officer, IMC zone", detail: "Ownership, Khasra extract, diversion order (if the land was agricultural), e-affidavit.", days: fast ? 1 : 7 },
      ...(fast ? [] : [{ id: "site", title: "Site inspection", who: "Building Inspector, IMC", detail: "Plot boundaries, road width and existing structures are verified on site.", days: 10 }]),
      { id: "fee", title: "Fee assessment + online payment", who: "ABPAS", detail: "Permission fee, use fee, rainwater harvesting, plantation, solid-waste and labour cess.", days: fast ? 0 : 5 },
      { id: "permit", title: "Digitally signed permission", who: "Building Officer, IMC", detail: "Downloadable permission letter with sanctioned drawings. Start work only after this.", days: fast ? 1 : 10 },
    ];
    return {
      id: fast ? "imc-fast" : "imc-standard",
      authority: auth,
      title: fast ? "IMC fast-track (small residential plot)" : "IMC standard scrutiny",
      why: fast
        ? `Residential plot of ${Math.round(plotSqft).toLocaleString("en-IN")} sq ft. IMC's stated targets are 24 h up to 1,100 sq ft and 48 h up to 3,000 sq ft.`
        : `Plot of ${Math.round(plotSqft).toLocaleString("en-IN")} sq ft or non-residential use goes through standard scrutiny with a site inspection.`,
      sla: fast ? (plotSqft <= 1100 ? "Target 24 hours" : "Target 48 hours") : "30–75 days (guide figure)",
      slaDays: fast ? (plotSqft <= 1100 ? 1 : 2) : 45,
      stages,
      documents: [
        { id: "own", title: "Sale deed / registry", detail: "Name must match the applicant.", required: true },
        { id: "khasra", title: "Khasra / Khatauni extract", detail: "From MP Bhulekh or the tehsil.", required: true },
        { id: "tax", title: "Latest property tax receipt", detail: "IMC property tax.", required: true },
        { id: "div", title: "Land diversion order", detail: "Only if the land was agricultural.", required: false },
        { id: "key", title: "Key plan + site plan", detail: "Location, abutting roads, plot dimensions.", generated: true, required: true },
        { id: "dwg", title: "Floor plans, elevation, section", detail: "Signed by the architect.", generated: true, required: true },
        { id: "struct", title: "Structural stability certificate", detail: "Needed for G+1 and above.", required: f.floorsCounted >= 2 },
        { id: "supv", title: "Supervision form (Appendix B)", detail: "The professional who will supervise construction.", required: true },
        { id: "aff", title: "Consolidated e-affidavit", detail: "Owner's undertaking, e-signed.", required: true },
        { id: "id", title: "Owner ID", detail: "Aadhaar or PAN, verified on the portal (Prach never stores it).", required: true },
      ],
      fees: [
        { title: "Application fee (₹1 per sq m of built-up)", amount: Math.round(f.builtUpM2), basis: "Older IMC notice · estimate" },
        { title: "Building permission + residential use fee", amount: null, basis: "Set by ABPAS on the built-up area" },
        { title: "Rainwater harvesting, plantation, solid-waste fees", amount: null, basis: "Set by ABPAS" },
        cessLine,
      ],
      sources: [
        { label: "ABPAS 3.0 instructions (MP Invest)", url: "https://invest.mp.gov.in/" },
        { label: "IMC 24/48-hour approvals (Free Press Journal)", url: "https://www.freepressjournal.in/indore/indore-now-building-map-approval-on-plots-up-to-1100-sqft-within-24-hours" },
        { label: "MP Bhumi Vikas Rules 2012, updated to Mar 2025", url: "https://mptownplan.gov.in/otherfiles/bvn06032025E.pdf" },
      ],
    };
  }

  // ── Tamil Nadu ──
  const inChennai = region === "chennai";
  const special = p.stilt ? p.storeys >= 3 : p.storeys >= 4;
  const local = inChennai ? AUTHORITIES.gcc : AUTHORITIES.dtcp;
  const commonDocs: DocItem[] = [
    { id: "deed", title: "Registered sale deed", detail: "Self-attested.", required: true },
    { id: "patta", title: "Patta / Town Survey Land Register extract", detail: "In the owner's name.", required: true },
    { id: "ec", title: "Encumbrance certificate", detail: "Last 13 years, from TNREGINET.", required: true },
    { id: "fmb", title: "FMB sketch / approved layout copy", detail: "Shows the plot within the survey number or layout.", required: true },
    { id: "site", title: "Site plan with setbacks", detail: "Plot, building, setbacks and abutting road.", generated: true, required: true },
    { id: "dwg", title: "Floor plans, elevation, section", detail: "Every floor with room dimensions.", generated: true, required: true },
    { id: "tax", title: "Property tax receipt", detail: "Latest receipt from the local body.", required: true },
    { id: "photo", title: "Site photographs", detail: "Front and road view of the vacant plot.", required: true },
  ];
  if (f.route === "self-certified") {
    const rate = inChennai ? 100 : 27;
    return {
      id: "tn-self",
      authority: local,
      title: "Self-certified instant permit",
      why: `Residential, plot ${Math.round(plotSqft).toLocaleString("en-IN")} sq ft (≤ 2,500), built-up ${Math.round(builtSqft).toLocaleString("en-IN")} sq ft (≤ 3,500), G+1 under 7 m. The owner self-declares compliance under the July 2024 amendment.`,
      sla: "Permit online on payment",
      slaDays: 0,
      stages: [
        { id: "login", title: "Register on the single window", who: "Owner (mobile OTP)", detail: "No engineer or architect licence needed for this route.", days: 0 },
        { id: "form", title: "Application + drawings", who: "Owner", detail: "Plot and building details, with the site plan and floor plans.", days: 0 },
        { id: "decl", title: "Self-declarations + e-sign", who: "Owner (Aadhaar e-sign)", detail: "Declare that the building follows TN CDBR 2019. False declarations void the permit.", days: 0 },
        { id: "fee", title: "Single combined fee", who: "Online payment", detail: "One per-sq-ft fee replaces scrutiny and permit fees.", days: 0 },
        { id: "permit", title: "Permit generated online", who: "Single window", detail: "Planning permission and building permit together, with a QR code. Valid 5 years.", days: 0 },
        { id: "board", title: "Display permit at site", who: "Owner", detail: "Put the permit board up before work starts; random checks may follow.", days: 1 },
      ],
      documents: commonDocs.filter((d) => d.id !== "fmb" || true),
      fees: [{ title: `Combined self-certification fee (₹${rate}/sq ft of built-up)`, amount: Math.round(builtSqft * rate), basis: "Uniform fee, 2025 · secondary sources, confirm on portal" }, cessLine],
      sources: [
        { label: "TN single window portal", url: "https://onlineppa.tn.gov.in/" },
        { label: "Uniform self-certification fee (PropNewsTime)", url: "https://propnewstime.com/latestnewsstories/MTM3ODk=/tamil-nadu-introduces-uniform-fee-structure-for-self-certification-of-residential-buildings" },
        { label: "Self-certification regulations (Cibi + Simeon)", url: "https://cibiandsimeon.com/regulations-for-self-certification-of-buildings/" },
      ],
    };
  }
  const auth = inChennai && special ? AUTHORITIES.cmda : local;
  const stages: Stage[] = [
    { id: "login", title: "Licensed engineer files on the single window", who: "Registered engineer / architect", detail: "The application carries the professional's licence number.", days: 0 },
    { id: "form", title: "Application + drawings + documents", who: "Engineer", detail: "All drawings in the prescribed format, with ownership documents.", days: 0 },
    { id: "docs", title: "Document scrutiny", who: auth.id === "cmda" ? "CMDA Area Plans Unit" : "Assistant Engineer, local body", detail: "Ownership, patta, EC and layout are checked; shortfalls are raised online.", days: 5 },
    { id: "tech", title: "Technical scrutiny", who: auth.id === "cmda" ? "CMDA Planning" : "Executive Engineer / Town Planning", detail: "Drawings are checked against TN CDBR 2019: setbacks, FSI, height, parking.", days: 10 },
    { id: "site", title: "Site inspection", who: auth.id === "cmda" ? "CMDA officer" : "Building Inspector", detail: "Plot dimensions, road width and existing structures verified on site.", days: 7 },
    ...(auth.id === "cmda" ? [{ id: "noc", title: "NOCs", who: "Fire / AAI / others as needed", detail: "Fire NOC above 15 m; AAI height NOC near the airport; CRZ near the coast.", days: 15 }] : []),
    { id: "demand", title: "Demand notice", who: auth.short, detail: "Scrutiny fee, development charge, infrastructure and amenities charge, building licence fee, labour cess.", days: 3 },
    { id: "pay", title: "Fee payment", who: "Owner (online)", detail: "Pay within the notice period.", days: 2 },
    { id: "permit", title: auth.id === "cmda" ? "Planning permission (CMDA) + building permit (GCC)" : "Planning permission + building permit", who: auth.short, detail: "Issued online with stamped drawings.", days: 5 },
  ];
  return {
    id: auth.id === "cmda" ? "tn-cmda" : "tn-local",
    authority: auth,
    title: auth.id === "cmda" ? "Special building — CMDA" : `Regular permit — ${auth.short}`,
    why:
      auth.id === "cmda"
        ? `${p.stilt ? "Stilt + " : "G + "}${p.stilt ? p.storeys : p.storeys - 1} floors counts as a special building in the Chennai Metropolitan Area, which CMDA decides itself.`
        : f.route === "not-permissible"
          ? "The design fails at least one rule, so no route can be applied for until it is fixed."
          : `Too large for self-certification (plot ${Math.round(plotSqft).toLocaleString("en-IN")} sq ft, built-up ${Math.round(builtSqft).toLocaleString("en-IN")} sq ft, ${p.units} units), so it goes through regular scrutiny.`,
    sla: auth.id === "cmda" ? "60–90 working days (guide figure)" : "30–60 working days (guide figure)",
    slaDays: stages.reduce((s, x) => s + x.days, 0),
    stages,
    documents: [
      ...commonDocs,
      { id: "struct", title: "Structural stability certificate", detail: "From a registered structural engineer.", required: true },
      { id: "lic", title: "Licensed engineer's undertaking", detail: "Registration number and supervision undertaking.", required: true },
      ...(auth.id === "cmda" ? [{ id: "fire", title: "Fire NOC (if above 15 m)", detail: "From TN Fire and Rescue Services.", required: f.heightM > 15 }] : []),
    ],
    fees: [
      { title: "Scrutiny fee", amount: null, basis: "Per sq m of built-up · in the demand notice" },
      { title: "Development charge + infrastructure & amenities charge", amount: null, basis: "Per sq m · in the demand notice" },
      { title: "Building licence fee", amount: null, basis: "Local body · in the demand notice" },
      cessLine,
    ],
    sources: [
      { label: "CMDA planning permission", url: "https://www.cmdachennai.gov.in/planningpermission.html" },
      { label: "How plan approval works in Chennai (Citizen Matters)", url: "https://citizenmatters.in/explainer-how-do-you-get-building-plan-approval-in-chennai/" },
      { label: "TN single window portal", url: "https://onlineppa.tn.gov.in/" },
    ],
  };
}

export interface FormInput {
  owner: string;
  address: string;
  surveyNo: string;
  pattaNo: string;
  plotSqft: number;
  plotW: number;
  plotD: number;
  roadW: number;
  roadName?: string;
}

export function formFields(route: RouteInfo, f: Feasibility, p: Proposal, i: FormInput): FormField[] {
  const tn = route.authority.state === "Tamil Nadu";
  const b = (n: number) => `${+n.toFixed(2)} m`;
  return [
    { id: "owner", label: "Owner / applicant", value: i.owner, from: "you", group: "Applicant" },
    { id: "pro", label: route.id === "tn-self" ? "Professional" : tn ? "Licensed engineer (reg. no.)" : "COA architect (reg. no.)", value: route.id === "tn-self" ? "Not required (self-certified)" : "Sample Architect · CA/2026/00000", from: "you", group: "Applicant" },
    { id: "addr", label: "Site address", value: i.address, from: "map", group: "Property" },
    { id: "survey", label: tn ? "Survey / T.S. no." : "Khasra no.", value: i.surveyNo || "—", from: "you", group: "Property" },
    { id: "patta", label: tn ? "Patta no." : "Plot / scheme no.", value: i.pattaNo || "—", from: "you", group: "Property" },
    { id: "plot", label: "Plot area", value: `${Math.round(i.plotSqft).toLocaleString("en-IN")} sq ft (${(i.plotSqft / SQFT_PER_M2).toFixed(1)} sq m)`, from: "map", group: "Property" },
    { id: "dims", label: "Plot dimensions", value: `${b(i.plotW)} frontage × ${b(i.plotD)} depth`, from: "map", group: "Property" },
    { id: "road", label: "Abutting road", value: `${b(i.roadW)}${i.roadName ? ` · ${i.roadName}` : ""}`, from: "map", group: "Property" },
    { id: "use", label: "Proposed use", value: p.use === "residential" ? "Residential" : p.use === "commercial" ? "Commercial" : "Mixed", from: "plan", group: "Building" },
    { id: "floors", label: "Floors", value: `${p.stilt ? "Stilt + " : "G"}${p.stilt ? p.storeys : p.storeys > 1 ? ` + ${p.storeys - 1}` : ""}${p.rooftop === "stair_head" ? " + stair head" : ""}`, from: "plan", group: "Building" },
    { id: "units", label: "Dwelling units", value: String(p.units), from: "plan", group: "Building" },
    { id: "bua", label: "Built-up area", value: `${Math.round(f.builtUpM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft (${f.builtUpM2.toFixed(1)} sq m)`, from: "plan", group: "Building" },
    { id: "height", label: "Building height", value: b(f.heightM), from: "plan", group: "Building" },
    { id: "fsi", label: tn ? "FSI" : "FAR", value: f.fsi.toFixed(2), from: "rules", group: "Building" },
    { id: "cov", label: "Ground coverage", value: `${Math.round(f.coverage * 100)}%`, from: "rules", group: "Building" },
    { id: "sb", label: "Setbacks F / R / L / R", value: `${b(p.setbacks.front)} / ${b(p.setbacks.rear)} / ${b(p.setbacks.side1)} / ${b(p.setbacks.side2)}`, from: "plan", group: "Building" },
  ];
}

export interface Application {
  id: string;
  routeId: RouteId;
  authority: AuthorityId;
  submittedAt: number;
  /** Simulated working days elapsed since submission. */
  day: number;
  signedBy: string;
  paid: boolean;
  query?: { answered: boolean; text: string };
  /** Documents the owner attached (names only; files stay on the device). */
  docs: Record<string, string>;
  log: { day: number; text: string }[];
}

export function newApplicationNo(route: RouteInfo) {
  const n = String(Math.floor(Date.now() / 1000) % 1_000_000).padStart(6, "0");
  const y = new Date().getFullYear();
  if (route.authority.id === "imc") return `ABPAS/IMC/${y}/${n}`;
  return `TNSW/${route.authority.short}/${y}/${n}`;
}

/** Where the application stands after `day` simulated working days. */
export function stageAt(route: RouteInfo, day: number, paid: boolean, queryOpen: boolean) {
  let t = 0;
  for (let i = 0; i < route.stages.length; i++) {
    const s = route.stages[i];
    const waitsForPay = s.id === "pay" || s.id === "fee";
    if (day >= t && queryOpen && (s.id === "docs" || s.id === "tech" || s.id === "dcr")) return { index: i, blocked: "query" as const };
    if (waitsForPay && !paid && day >= t) return { index: i, blocked: "payment" as const };
    t += s.days;
    if (day < t) return { index: i, blocked: null };
  }
  return { index: route.stages.length, blocked: null };
}
