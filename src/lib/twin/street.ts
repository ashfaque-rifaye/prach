/**
 * A SYNTHETIC street for the hero twin. Eight of sixteen plots deviate, echoing
 * the 51% the CAG found in Madhya Pradesh. Plot 14 is the demo inspection.
 */

export interface StreetPlot {
  id: string;
  side: 1 | -1; // 1 = north of the road
  slot: number; // position along the road
  plotWidth: number;
  plotDepth: number;
  sanctionedFloors: number;
  builtFloors: number;
  reqFront: number;
  builtFront: number;
  side1: number;
  side2: number;
  rear: number;
  shop: boolean;
  terrace: "none" | "room" | "partial";
  route: "Self-certified" | "Regular";
  demo?: boolean;
}

export const ROAD_W = 7.2;
export const FOOTPATH = 1.2;

export const STREET: StreetPlot[] = [
  { id: "11", side: 1, slot: 0, plotWidth: 9.4, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.8, side1: 1.5, side2: 0.2, rear: 0.6, shop: false, terrace: "room", route: "Self-certified" },
  { id: "12", side: 1, slot: 1, plotWidth: 9.1, plotDepth: 19, sanctionedFloors: 2, builtFloors: 3, reqFront: 1.5, builtFront: 1.6, side1: 1.5, side2: 0.1, rear: 0.3, shop: false, terrace: "none", route: "Self-certified" },
  { id: "13", side: 1, slot: 2, plotWidth: 9.6, plotDepth: 19, sanctionedFloors: 3, builtFloors: 3, reqFront: 1.5, builtFront: 1.7, side1: 1.6, side2: 0.2, rear: 1.6, shop: false, terrace: "room", route: "Regular" },
  { id: "14", side: 1, slot: 3, plotWidth: 9.1, plotDepth: 19, sanctionedFloors: 2, builtFloors: 3, reqFront: 1.5, builtFront: 0.9, side1: 1.05, side2: 0, rear: 0.4, shop: true, terrace: "room", route: "Self-certified", demo: true },
  { id: "15", side: 1, slot: 4, plotWidth: 9.2, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.5, side1: 1.5, side2: 0.2, rear: 0.2, shop: false, terrace: "none", route: "Self-certified" },
  { id: "16", side: 1, slot: 5, plotWidth: 9.3, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 0.4, side1: 1.5, side2: 0.1, rear: 0.3, shop: true, terrace: "none", route: "Self-certified" },
  { id: "17", side: 1, slot: 6, plotWidth: 9.0, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.9, side1: 1.5, side2: 0.2, rear: 0.5, shop: false, terrace: "partial", route: "Self-certified" },
  { id: "18", side: 1, slot: 7, plotWidth: 9.5, plotDepth: 19, sanctionedFloors: 3, builtFloors: 3, reqFront: 1.5, builtFront: 1.6, side1: 1.6, side2: 0.3, rear: 1.5, shop: false, terrace: "room", route: "Regular" },
  { id: "27", side: -1, slot: 0, plotWidth: 9.4, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.6, side1: 1.5, side2: 0.2, rear: 0.4, shop: false, terrace: "room", route: "Self-certified" },
  { id: "26", side: -1, slot: 1, plotWidth: 9.2, plotDepth: 19, sanctionedFloors: 2, builtFloors: 4, reqFront: 1.5, builtFront: 1.5, side1: 1.5, side2: 0.2, rear: 0.4, shop: false, terrace: "none", route: "Self-certified" },
  { id: "25", side: -1, slot: 2, plotWidth: 9.3, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.7, side1: 1.5, side2: 0.2, rear: 0.3, shop: false, terrace: "none", route: "Self-certified" },
  { id: "24", side: -1, slot: 3, plotWidth: 9.0, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.6, side1: 1.5, side2: 0.2, rear: 0.3, shop: true, terrace: "none", route: "Self-certified" },
  { id: "23", side: -1, slot: 4, plotWidth: 9.6, plotDepth: 19, sanctionedFloors: 3, builtFloors: 3, reqFront: 1.5, builtFront: 1.7, side1: 1.6, side2: 0.2, rear: 1.6, shop: false, terrace: "room", route: "Regular" },
  { id: "22", side: -1, slot: 5, plotWidth: 9.1, plotDepth: 19, sanctionedFloors: 2, builtFloors: 3, reqFront: 1.5, builtFront: 0.8, side1: 1.2, side2: 0.1, rear: 0.2, shop: false, terrace: "room", route: "Self-certified" },
  { id: "21", side: -1, slot: 6, plotWidth: 9.2, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.8, side1: 1.5, side2: 0.2, rear: 0.4, shop: false, terrace: "room", route: "Self-certified" },
  { id: "20", side: -1, slot: 7, plotWidth: 9.4, plotDepth: 19, sanctionedFloors: 2, builtFloors: 2, reqFront: 1.5, builtFront: 1.7, side1: 1.5, side2: 0.2, rear: 0.5, shop: false, terrace: "partial", route: "Self-certified" },
];

/** Quick tally used only for hover cards on the synthetic street. */
export function plotIssues(p: StreetPlot): string[] {
  const out: string[] = [];
  if (p.builtFloors > p.sanctionedFloors) out.push(`${p.builtFloors - p.sanctionedFloors} extra floor${p.builtFloors - p.sanctionedFloors > 1 ? "s" : ""}`);
  if (p.builtFront < p.reqFront - 0.1) out.push(`front setback ${p.builtFront} m of ${p.reqFront} m`);
  if (p.shop) out.push("shop on residential sanction");
  if (p.terrace === "partial") out.push("roofed terrace");
  return out;
}

export const floorsLabel = (n: number) => (n <= 1 ? "G" : `G+${n - 1}`);
