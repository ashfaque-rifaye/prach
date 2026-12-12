/**
 * Checks that come from where the plot is, not from the drawing.
 *
 * The AI (Gemini, on the satellite photo) only reports what it sees around
 * the plot. Each finding is mapped here, deterministically, to the rule or
 * clearance it triggers. Findings below MIN_CONFIDENCE are shown as "worth a
 * look", never as a check, so a doubtful sighting cannot block anyone.
 *
 * Comfort tips are computed from the plot's orientation and the city's
 * climate: they help build a cooler, brighter, cheaper-to-run home.
 */
import type { Region } from "../project/rules";

export const SPOT_KINDS = ["powerline", "drain", "water", "rail", "metro", "highway", "heritage", "school", "hospital", "fuel", "tall", "tree", "lowland"] as const;
export type SpotKind = (typeof SPOT_KINDS)[number];
export const MIN_CONFIDENCE = 0.6;

export interface SpotFeature {
  kind: SpotKind;
  direction: string;
  distance_m: number;
  what: string;
  confidence: number;
}

export interface SpotCheck {
  key: string;
  kind: SpotKind;
  status: "review" | "watch";
  title: string;
  seen: string;
  rule: string;
  doThis: string;
  source: string;
  confidence: number;
}

const near = (f: SpotFeature) => (f.direction === "on plot" ? "on the plot" : `${f.distance_m} m ${f.direction}`);

type Spec = { title: string; within: number; status: SpotCheck["status"]; rule: (f: SpotFeature, r: Region) => string; doThis: (f: SpotFeature, r: Region) => string; source: (r: Region) => string };
const SPECS: Record<SpotKind, Spec> = {
  powerline: {
    title: "Overhead power line",
    within: 30,
    status: "review",
    rule: () => "Keep clear of live conductors: 1.2 m sideways for lines up to 11 kV, 2 m up to 33 kV, and 2.5 m above any roof or balcony",
    doThis: () => "Ask the electricity company for the line voltage; keep balconies and the terrace parapet out of the clearance, or apply to shift the line before building.",
    source: () => "CEA Safety Regulations 2010, Reg. 60–61 (as summarised)",
  },
  drain: {
    title: "Open drain (nala) next to the plot",
    within: 25,
    status: "review",
    rule: (_f, r) => (r === "indore" ? "Nala edges carry a green buffer in the Indore development plan; no construction inside it" : "Drain margins are kept open; the local body fixes the width"),
    doThis: () => "Confirm the drain buffer with the town planning office before fixing the rear or side line. Raise the plinth by 300 mm and screen windows on that side against mosquitoes.",
    source: (r) => (r === "indore" ? "Indore Development Plan 2021 (as summarised)" : "TN CDBR 2019 (as summarised)"),
  },
  water: {
    title: "Water body nearby",
    within: 60,
    status: "review",
    rule: () => "Lakes, ponds and rivers have no-build buffers and flood lines set by the development plan",
    doThis: () => "Check the flood line and buffer on the master plan; keep the plinth above the highest recorded flood level and use a sump with a non-return valve.",
    source: () => "Development plan / flood map (as summarised)",
  },
  rail: {
    title: "Railway line nearby",
    within: 40,
    status: "review",
    rule: () => "Building within 30 m of railway land needs the Railways' NOC",
    doThis: () => "Request the NOC from the divisional railway office early; it can take weeks. Use double-glazed windows on the track side.",
    source: () => "Ministry of Railways guidelines (as summarised)",
  },
  metro: {
    title: "Metro line nearby",
    within: 500,
    status: "review",
    rule: (_f, r) => (r === "indore" ? "Work near the metro viaduct needs the metro company's NOC; within walking distance of a station, MP's transit-oriented development policy allows extra FAR" : "Work near the metro needs CMRL's NOC; station areas allow extra FSI"),
    doThis: (_f, r) => `Ask ${r === "indore" ? "MP Metro Rail Corporation" : "CMRL"} for the NOC with your foundation depth, and check whether the plot is inside the station's influence zone: it may let you build more.`,
    source: (r) => (r === "indore" ? "Metro Railways (Construction of Works) Act 1978; MP TOD Policy 2022 (as summarised)" : "Metro Railways Act; TN TOD policy (as summarised)"),
  },
  highway: {
    title: "Arterial road or highway",
    within: 40,
    status: "review",
    rule: () => "Highways carry a building line and access control set back from the road edge",
    doThis: () => "Confirm the building line with PWD / NHAI; keep the gate on the side street if there is one.",
    source: () => "Highway building line (as summarised)",
  },
  heritage: {
    title: "Possible protected monument",
    within: 300,
    status: "review",
    rule: () => "Within 100 m of a protected monument nothing new may be built; 100–300 m needs the National Monuments Authority's permission",
    doThis: () => "Check whether the structure is ASI- or state-protected on the NMA portal; if it is, apply for NMA permission with the height of your building.",
    source: () => "AMASR Act 1958, amended 2010 (as summarised)",
  },
  school: {
    title: "School nearby",
    within: 100,
    status: "watch",
    rule: () => "Within 100 m of a school is a silence zone: no loud construction work during school hours",
    doThis: () => "Plan noisy work (piling, cutting) outside school hours. Expect pick-up traffic at the gate twice a day.",
    source: () => "Noise Pollution (Regulation and Control) Rules 2000",
  },
  hospital: {
    title: "Hospital nearby",
    within: 100,
    status: "watch",
    rule: () => "Within 100 m of a hospital is a silence zone: limit noise and night-time work",
    doThis: () => "Keep construction to daytime and use low-noise equipment.",
    source: () => "Noise Pollution (Regulation and Control) Rules 2000",
  },
  fuel: {
    title: "Petrol pump nearby",
    within: 50,
    status: "review",
    rule: () => "Fuel stations keep safety distances from openings and kitchens with open flame",
    doThis: () => "Avoid a kitchen window facing the pump; ask the fire department whether a fire NOC note is needed.",
    source: () => "Petroleum Rules 2002 / fire department (as summarised)",
  },
  tall: {
    title: "Tall building beside the plot",
    within: 40,
    status: "watch",
    rule: () => "No rule is broken, but it shades and overlooks your home",
    doThis: (f) => `It stands ${f.direction}: keep bedroom windows off that side, put the solar panels where it cannot shade them, and use frosted glass where it looks in.`,
    source: () => "Comfort, not a rule",
  },
  tree: {
    title: "Big tree on or at the plot",
    within: 5,
    status: "watch",
    rule: (_f, r) => (r === "indore" ? "Felling a tree needs the municipal corporation's permission" : "Felling a tree needs the local body's permission"),
    doThis: () => "Keep it if you can: it cools the house by several degrees in May. Place the gate and parking around it, and keep foundations 2 m from the trunk.",
    source: () => "Municipal tree rules (as summarised)",
  },
  lowland: {
    title: "Low-lying or open land around",
    within: 80,
    status: "watch",
    rule: () => "Monsoon water may collect here",
    doThis: () => "Raise the plinth 450 mm above the road, slope the setback away from the house, and keep electrical points 1 m above the floor on the ground storey.",
    source: () => "Good practice",
  },
};

export function spotChecks(features: SpotFeature[], region: Region): { checks: SpotCheck[]; maybe: SpotFeature[] } {
  const checks: SpotCheck[] = [];
  const maybe: SpotFeature[] = [];
  for (const f of features) {
    const s = SPECS[f.kind];
    if (!s) continue;
    if (f.confidence < MIN_CONFIDENCE || (f.direction !== "on plot" && f.distance_m > s.within)) {
      maybe.push(f);
      continue;
    }
    if (checks.some((c) => c.kind === f.kind)) continue;
    checks.push({ key: `spot-${f.kind}`, kind: f.kind, status: s.status, title: s.title, seen: `${f.what} · ${near(f)}`, rule: s.rule(f, region), doThis: s.doThis(f, region), source: s.source(region), confidence: f.confidence });
  }
  checks.sort((a, b) => (a.status === b.status ? b.confidence - a.confidence : a.status === "review" ? -1 : 1));
  return { checks, maybe };
}

export interface ComfortTip {
  key: string;
  title: string;
  text: string;
  figure?: string;
}

const CLIMATE: Record<"indore" | "chennai", { name: string; rainMm: number; kwhPerKwp: number; hot: string; breeze: number; breezeName: string }> = {
  indore: { name: "Indore", rainMm: 950, kwhPerKwp: 1450, hot: "May afternoons reach 43 °C", breeze: 247, breezeName: "west–south-west (summer and monsoon winds)" },
  chennai: { name: "Chennai", rainMm: 1400, kwhPerKwp: 1400, hot: "summer afternoons stay near 38 °C and humid", breeze: 135, breezeName: "south-east (the evening sea breeze)" },
};

const SIDES = ["front", "right", "rear", "left"] as const;
const DIRS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const dirName = (deg: number) => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Which wall faces a compass bearing. The front faces the road; plan x runs right as seen from the road. */
function sideFacing(roadBearing: number, deg: number): (typeof SIDES)[number] {
  const faces = { front: roadBearing, rear: roadBearing + 180, right: roadBearing - 90, left: roadBearing + 90 };
  let best: (typeof SIDES)[number] = "front",
    bd = 999;
  for (const s of SIDES) {
    const d = Math.abs(((faces[s] - deg + 540) % 360) - 180);
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}

/** Comfort and running-cost tips for this orientation and climate. */
export function comfortTips(region: Region, roadBearing: number, roofM2: number): ComfortTip[] {
  const c = CLIMATE[region === "indore" ? "indore" : "chennai"];
  const west = sideFacing(roadBearing, 270);
  const breezeSide = sideFacing(roadBearing, c.breeze);
  const opposite = SIDES[(SIDES.indexOf(breezeSide) + 2) % 4];
  const litres = Math.round((roofM2 * c.rainMm * 0.8) / 1000) * 1000;
  const kwp = Math.max(1, Math.floor((roofM2 * 0.55) / 10));
  return [
    { key: "heat", title: `The ${west} wall takes the afternoon sun`, text: `In ${c.name}, ${c.hot}. The ${west} wall faces ${dirName(roadBearing + { front: 0, right: -90, rear: 180, left: 90 }[west])}: keep its windows small, add a 600 mm sunshade (chajja) over each, and use it for stairs, toilets or storage.`, figure: "up to 4 °C cooler rooms" },
    { key: "breeze", title: "Let the breeze through", text: `The prevailing wind here is from the ${c.breezeName}, which meets your ${breezeSide} wall. Put windows on the ${breezeSide} and ${opposite} sides of each room so air flows across; fans then run less.`, figure: `${breezeSide} → ${opposite}` },
    { key: "rain", title: "Catch the monsoon", text: `Your roof of about ${Math.round(roofM2)} m² collects roughly ${litres.toLocaleString("en-IN")} litres of rain a year (${c.rainMm} mm). A recharge pit in the setback refills the borewell; a 5,000-litre sump keeps it for use.`, figure: `${litres.toLocaleString("en-IN")} L / year` },
    { key: "solar", title: "Run the house on the roof", text: `About ${kwp} kW of panels fit on the terrace and make some ${(kwp * c.kwhPerKwp).toLocaleString("en-IN")} kWh a year — most of a family's use. Keep the water tanks and stair-head on the north side so they never shade the panels.`, figure: `${kwp} kW · ${(kwp * c.kwhPerKwp).toLocaleString("en-IN")} kWh` },
  ];
}
