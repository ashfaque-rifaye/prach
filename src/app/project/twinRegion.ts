/**
 * What a street looks like where the pin is: who walks on it and what they wear, what the
 * autos and city buses look like, which side traffic keeps to, how shops are named.
 * Broad regional defaults from the coordinates, not a claim about any one street.
 */

export type Style = "man" | "veshti" | "saree" | "salwar" | "woman";

export interface Region {
  id: "south" | "north" | "west" | "east" | "intl";
  label: string;
  keepLeft: boolean;
  /** share of each clothing style among people on the street */
  styles: Partial<Record<Style, number>>;
  skin: number[];
  /** tint of the auto's tub, or null where there are no autos */
  auto: number | null;
  bus: number[];
  /** shop-name set */
  shops: "south" | "north" | "intl";
}

const SOUTH_SKIN = [0x6b4129, 0x5e3a25, 0x7a4b30, 0x8d5a3b, 0x4f3020, 0x87563a];
const NORTH_SKIN = [0xa87553, 0x9c6a48, 0xb98563, 0x8d5a3b, 0xc49573, 0x7a4b30];
const EAST_SKIN = [0x8d5a3b, 0x9c6a48, 0x7a4b30, 0xa87553, 0x6b4129];
const WORLD_SKIN = [0xf0c8a8, 0xe0ac86, 0xc68a62, 0x9c6a48, 0x6b4129, 0x4a2c1c, 0xd8b48e];

const inIndia = (lat: number, lng: number) => lat > 6 && lat < 37 && lng > 68 && lng < 97.5;

// rough boxes for countries that drive on the left (beyond South Asia)
const LEFT: [number, number, number, number][] = [
  [49.8, 60.9, -8.7, 1.8], // UK
  [51.4, 55.4, -10.5, -6], // Ireland
  [24, 46, 123, 146], // Japan
  [-44, -10, 112, 154], // Australia
  [-47.5, -34, 166, 179], // New Zealand
  [-35, -22, 16, 33], // South Africa
  [-11, 6, 95, 141], // Indonesia
  [5.6, 20.5, 97.3, 105.7], // Thailand
  [0.8, 7.4, 99.6, 119.3], // Malaysia
  [5.9, 9.9, 79.6, 81.9], // Sri Lanka
  [-5, 5, 33.9, 41.9], // Kenya
  [26.3, 30.5, 80, 88.2], // Nepal
  [20.6, 26.7, 88, 92.7], // Bangladesh
  [23.6, 37.1, 60.8, 75.4], // Pakistan
];

export function regionOf(lat: number, lng: number): Region {
  if (inIndia(lat, lng)) {
    if (lat < 18)
      return { id: "south", label: "South India", keepLeft: true, styles: { man: 0.42, veshti: 0.12, saree: 0.34, salwar: 0.12 }, skin: SOUTH_SKIN, auto: 0xf2c418, bus: [0x7b1e1e, 0x2e6b3a, 0xd8a531, 0x7b1e1e], shops: "south" };
    if (lng > 85)
      return { id: "east", label: "East India", keepLeft: true, styles: { man: 0.5, saree: 0.38, salwar: 0.12 }, skin: EAST_SKIN, auto: 0x2e7d3a, bus: [0x2d5aa0, 0xe2b531, 0xb3322b], shops: "north" };
    if (lng < 74.5 && lat < 24)
      return { id: "west", label: "West India", keepLeft: true, styles: { man: 0.56, saree: 0.24, salwar: 0.2 }, skin: NORTH_SKIN, auto: 0x2a2a2a, bus: [0xb3322b, 0xb3322b, 0x2d5aa0], shops: "north" };
    return { id: "north", label: "North & Central India", keepLeft: true, styles: { man: 0.56, saree: 0.16, salwar: 0.28 }, skin: NORTH_SKIN, auto: 0x2e7d3a, bus: [0x2d5aa0, 0xd94f2b, 0xe8e2d2], shops: "north" };
  }
  const left = LEFT.some(([la0, la1, ln0, ln1]) => lat >= la0 && lat <= la1 && lng >= ln0 && lng <= ln1);
  const southAsia = left && lng > 60 && lng < 93 && lat > 5 && lat < 37;
  return {
    id: "intl",
    label: "International",
    keepLeft: left,
    styles: southAsia ? { man: 0.55, saree: 0.2, salwar: 0.25 } : { man: 0.52, woman: 0.48 },
    skin: southAsia ? NORTH_SKIN : WORLD_SKIN,
    auto: southAsia ? 0x2e7d3a : null,
    bus: [0xd8a531, 0x2d5aa0, 0xb3322b, 0xe8e2d2],
    shops: southAsia ? "north" : "intl",
  };
}

export function pickStyle(r: Region, x: number): Style {
  let acc = 0;
  for (const [k, v] of Object.entries(r.styles) as [Style, number][]) {
    acc += v;
    if (x < acc) return k;
  }
  return "man";
}
