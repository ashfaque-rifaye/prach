import type { LatLng } from "@/lib/site/geo";
import { DEFAULT_PROPOSAL, type Proposal } from "@/lib/site/feasibility";

/**
 * Hero plots for the demo. Real neighbourhoods on the live 3D city; the plot,
 * owner and permit are samples, never a real household's records.
 */
export interface HeroSite {
  id: string;
  name: string;
  area: string;
  story: string;
  at: LatLng;
  proposal: Proposal;
  tag: string;
  /** Cached OpenStreetMap read for this plot (falls back to the live API). */
  osm: string;
  /** Street level, ellipsoid metres (fallback if the live sample is slow). */
  groundM: number;
}

export const HEROES: HeroSite[] = [
  {
    id: "velachery",
    name: "Sample plot · residential lane",
    area: "Velachery, Chennai",
    story: "A G+1 family home on a 2,400 sq ft plot. The as-built check later finds a shop, a third floor and a terrace room.",
    at: { lat: 12.979398, lng: 80.217452 },
    osm: "/osm/velachery.json",
    groundM: -71.5,
    proposal: DEFAULT_PROPOSAL,
    tag: "Full lifecycle",
  },
  {
    id: "annanagar",
    name: "Sample plot · stilt flats",
    area: "Anna Nagar, Chennai",
    story: "Four flats over stilt parking, pushed right up to the 12 m height cap. Watch the setbacks react.",
    at: { lat: 13.087, lng: 80.209079 },
    osm: "/osm/annanagar.json",
    groundM: -73,
    proposal: {
      ...DEFAULT_PROPOSAL,
      plotWidthM: 12.2,
      plotDepthM: 18.3,
      storeys: 3,
      stilt: true,
      units: 4,
      setbacks: { front: 3, rear: 1.5, side1: 1.5, side2: 1.5 },
    },
    tag: "Stilt + 3",
  },
  {
    id: "santhome",
    name: "Sample plot · near the beach",
    area: "Santhome, Chennai",
    story: "A shop with a home above, a few hundred metres from the sea. The coastal zone needs a second look.",
    at: { lat: 13.03331, lng: 80.276251 },
    osm: "/osm/santhome.json",
    groundM: -80,
    proposal: {
      ...DEFAULT_PROPOSAL,
      use: "mixed",
      plotWidthM: 7.5,
      plotDepthM: 15,
      roadWidthM: 6,
      storeys: 2,
      units: 1,
      setbacks: { front: 1.5, rear: 0, side1: 1, side2: 0 },
    },
    tag: "CRZ check",
  },
];
