import type { CaptureSlot, Inspection, ModelVerdict, Permit, Photo } from "./types";
import { PROPOSER_MODEL, VERIFIER_MODEL } from "./models";

/**
 * Demo data. Everything here is SYNTHETIC and labelled as such in the UI: an
 * illustrative permit, drawn (not photographed) facades, and model verdicts
 * recorded in the same JSON shape the live models return.
 */

export const DEMO_PERMIT: Permit = {
  id: "demo-permit",
  jurisdiction: "TN-CDBR-2019",
  route: "self-certified",
  areaClass: "other",
  permitNo: "SC/DEMO/2025/0142",
  ownerLabel: "Sample owner",
  address: "Plot 14, Sample Nagar 2nd Street, Velachery, Chennai (illustrative)",
  issuedOn: "2025-03-11",
  plotAreaSqft: 2400,
  plotWidthM: 9.1,
  roadWidthM: 7.2,
  builtUpSqft: 3300,
  dwellingUnits: 2,
  use: "residential",
  sanctionedStoreys: 2,
  sanctionedStilt: false,
  sanctionedHeightM: 7,
  sanctionedBasement: false,
  setbacks: { front: 1.5, rear: 0, side1: 1.5, side2: 0 },
};

export const BLANK_PERMIT: Permit = {
  ...DEMO_PERMIT,
  id: "",
  permitNo: "",
  ownerLabel: "",
  address: "",
  issuedOn: new Date().toISOString().slice(0, 10),
};

export const SLOTS: { slot: CaptureSlot; label: string; hint: string }[] = [
  { slot: "front", label: "Front facade", hint: "Stand across the road. Get the full height in frame, top of parapet to ground." },
  { slot: "left", label: "Left side", hint: "Show the gap to the neighbour and every floor slab." },
  { slot: "right", label: "Right side", hint: "Same as left. Include any staircase or terrace room." },
  { slot: "rear", label: "Rear", hint: "From the back lane or a neighbour's terrace if allowed." },
  { slot: "road", label: "Road frontage", hint: "Wide shot of road, compound wall and front open space." },
  { slot: "entrance", label: "Entrance & stilt", hint: "Ground floor up close: shutters, signage, stilt, ramps." },
];

/** A drawn G+2 house with a ground-floor shop and a terrace room. */
export function facadeSvg(slot: CaptureSlot): string {
  const sky = slot === "rear" ? ["#1b2240", "#3b2a55"] : ["#ffb36b", "#6c5bd6"];
  const side = slot === "left" || slot === "right";
  const w = side ? 150 : 220;
  const x = side ? 125 : 90;
  const floors = [0, 1, 2];
  const win = (fx: number, fy: number) =>
    `<rect x="${fx}" y="${fy}" width="34" height="30" rx="3" fill="#ffe2a8" opacity=".85"/><rect x="${fx}" y="${fy}" width="34" height="30" rx="3" fill="none" stroke="#2a2340" stroke-width="2"/>`;
  const rows = floors
    .map((f) => {
      const y = 300 - (f + 1) * 70;
      if (f === 0 && (slot === "front" || slot === "entrance" || slot === "road"))
        return `<rect x="${x + 14}" y="${y + 12}" width="${w - 28}" height="56" fill="#5d6b8a"/>${Array.from({ length: 9 }, (_, i) => `<line x1="${x + 14}" x2="${x + w - 14}" y1="${y + 16 + i * 6}" y2="${y + 16 + i * 6}" stroke="#3d4866" stroke-width="2"/>`).join("")}<rect x="${x + 24}" y="${y + 2}" width="${w - 48}" height="14" rx="2" fill="#e2463f"/><text x="${x + w / 2}" y="${y + 13}" font-size="10" font-family="sans-serif" font-weight="700" text-anchor="middle" fill="#fff">SRI GANESH STORES</text>`;
      return [0, 1, 2]
        .slice(0, side ? 2 : 3)
        .map((i) => win(x + 22 + i * (side ? 66 : 64), y + 20))
        .join("");
    })
    .join("");
  const slabs = floors.map((f) => `<rect x="${x - 6}" y="${300 - (f + 1) * 70 - 4}" width="${w + 12}" height="6" fill="#d9cfc4"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 320">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[1]}"/><stop offset="1" stop-color="${sky[0]}"/></linearGradient>
<linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#efe6da"/><stop offset="1" stop-color="#c9b9a8"/></linearGradient></defs>
<rect width="400" height="320" fill="url(#s)"/>
<circle cx="330" cy="60" r="26" fill="#fff1c9" opacity=".7"/>
<rect x="0" y="296" width="400" height="24" fill="#2c2f3f"/>
<rect x="${x}" y="90" width="${w}" height="210" fill="url(#b)"/>
<rect x="${x + w - 70}" y="50" width="60" height="40" fill="#cbbdad"/><rect x="${x + w - 56}" y="62" width="22" height="28" fill="#6b5b4b"/>
${slabs}${rows}
<rect x="${x - 6}" y="82" width="${w + 12}" height="10" fill="#bfb1a2"/>
<rect x="0" y="300" width="${x - 20}" height="8" fill="#555"/>
<text x="392" y="314" text-anchor="end" font-size="9" font-family="monospace" fill="#fff" opacity=".75">SYNTHETIC DEMO · ${slot.toUpperCase()}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function demoPhotos(): Photo[] {
  const t = Date.parse("2026-11-27T10:12:00+05:30");
  return SLOTS.map((s, i) => ({
    id: `demo-${s.slot}`,
    slot: s.slot,
    dataUrl: facadeSvg(s.slot),
    sha256: "",
    capturedAt: new Date(t + i * 41_000).toISOString(),
    lat: 12.9791 + i * 0.00002,
    lng: 80.2209 + i * 0.00002,
    accuracyM: 6,
    synthetic: true,
  }));
}

export const DEMO_VERDICTS: { proposer: ModelVerdict; verifier: ModelVerdict } = {
  proposer: {
    model: PROPOSER_MODEL,
    storeys: 3,
    stilt: "none",
    groundFloorUse: "commercial",
    rooftop: "partial_floor",
    basement: "none",
    confidence: { storeys: 0.93, stilt: 0.88, use: 0.95, rooftop: 0.74, basement: 0.8 },
    evidence: [
      { photo: 0, field: "storeys", note: "Three slab lines and three rows of openings above ground.", box: { x: 0.2, y: 0.25, w: 0.58, h: 0.68 } },
      { photo: 1, field: "storeys", note: "Side wall shows three floor bands.", box: { x: 0.3, y: 0.25, w: 0.4, h: 0.68 } },
      { photo: 5, field: "groundFloorUse", note: "Rolling shutter and shop signage at ground level.", box: { x: 0.24, y: 0.7, w: 0.52, h: 0.24 } },
      { photo: 0, field: "rooftop", note: "Roofed structure on terrace, larger than a stair-head room.", box: { x: 0.6, y: 0.14, w: 0.18, h: 0.14 } },
    ],
    latencyMs: 6120,
  },
  verifier: {
    model: VERIFIER_MODEL,
    storeys: 3,
    stilt: "none",
    groundFloorUse: "commercial",
    rooftop: "room",
    basement: "none",
    confidence: { storeys: 0.9, stilt: 0.85, use: 0.92, rooftop: 0.66, basement: 0.78 },
    evidence: [
      { photo: 2, field: "storeys", note: "Counted 3 window rows from the right side.", box: { x: 0.3, y: 0.25, w: 0.4, h: 0.68 } },
      { photo: 4, field: "groundFloorUse", note: "Signboard reads as a store name.", box: { x: 0.24, y: 0.7, w: 0.52, h: 0.1 } },
      { photo: 0, field: "rooftop", note: "Small room on terrace, possibly stair-head.", box: { x: 0.6, y: 0.14, w: 0.18, h: 0.14 } },
    ],
    latencyMs: 3480,
  },
};

export const DEMO_MEASUREMENTS = { front: 0.9, rear: 0.4, side1: 1.05, side2: 0, heightM: null };

export function demoInspection(): Inspection {
  return {
    id: "demo",
    createdAt: new Date().toISOString(),
    mode: "demo",
    permit: DEMO_PERMIT,
    photos: demoPhotos(),
  };
}
