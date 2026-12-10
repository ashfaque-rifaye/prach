import type { LatLng } from "../site/geo";
import type { Program } from "./plan";
import type { BuildingForm, Region } from "./rules";

/**
 * The prototype's three real places. Streets and neighbouring buildings are
 * real (OpenStreetMap); the plot, owner, survey numbers and the house are
 * samples, never a real household's records.
 */
export interface Place {
  id: string;
  title: string;
  area: string;
  address: string;
  region: Region;
  at: LatLng;
  osm: string;
  brief: string;
  program: Program;
  units: number;
  form: BuildingForm;
  /** Plot as surveyed (overrides the footprint guess). */
  plot: { widthM: number; depthM: number };
  /** Bearing of the plot's depth axis (rear to road), traced from the satellite photo. */
  bearing?: number;
  /** "pattern": OSM footprints are too coarse here, so the 3D street follows the plot pattern. */
  street?: "osm" | "pattern";
  owner: string;
  surveyNo: string;
  pattaNo: string;
  route: string;
  photo: string;
  /** Second photo shown on hover (defaults to the roof-off view). */
  hover?: string;
}

export const PLACES: Place[] = [
  {
    id: "indore",
    title: "Two-family row house, G+1",
    area: "Vijay Nagar, Indore",
    address: "Sample plot, Scheme 54 residential lane, Vijay Nagar, Indore 452010",
    region: "indore",
    // Centre of a 7.6 x 18.3 m row plot traced on Google's satellite photo (party walls at 18°).
    at: { lat: 22.7524324, lng: 75.8948168 },
    bearing: 18,
    street: "pattern",
    osm: "/osm/indore.json",
    brief: "A 1,500 sq ft row-house plot. Parents on the ground floor, the son's family above: a 2BHK on each.",
    program: { bhk: 2, storeys: 2, stilt: false, unitsPerFloor: 1, stairHead: true },
    units: 2,
    form: "row",
    plot: { widthM: 7.6, depthM: 18.3 },
    owner: "R. Sharma (sample)",
    surveyNo: "Khasra 000/0 (sample)",
    pattaNo: "Plot 00, Scheme 54 (sample)",
    route: "IMC ABPAS fast-track · 48 h target",
    photo: "/media/project/indore-34.jpg",
  },
  {
    id: "indore-joint",
    title: "Joint-family home, G+2",
    area: "Scheme 54, Indore",
    address: "Sample plot, Scheme 54 inner lane, Vijay Nagar, Indore 452010",
    region: "indore",
    // Same street pattern, four plots up the lane: a wider 9.1 x 18.3 m row plot.
    at: { lat: 22.7529451, lng: 75.8950105 },
    bearing: 18,
    street: "pattern",
    osm: "/osm/indore.json",
    brief: "A 1,800 sq ft plot. Three generations, a 3BHK on each floor, and the height cap to check.",
    program: { bhk: 3, storeys: 3, stilt: false, unitsPerFloor: 1, stairHead: true },
    units: 3,
    form: "row",
    plot: { widthM: 9.1, depthM: 18.3 },
    owner: "M. Verma (sample)",
    surveyNo: "Khasra 000/2 (sample)",
    pattaNo: "Plot 04, Scheme 54 (sample)",
    route: "IMC ABPAS · regular scrutiny · 30 days",
    photo: "/media/project/indore-joint-34.jpg",
    hover: "/media/project/indore-joint-front.jpg",
  },
  {
    id: "velachery",
    title: "Family home, two floors",
    area: "Velachery, Chennai",
    address: "Sample plot, residential lane off Taramani Link Road, Velachery, Chennai 600042",
    region: "chennai",
    at: { lat: 12.979398, lng: 80.217452 },
    osm: "/osm/velachery.json",
    brief: "A 2,400 sq ft plot. The owners want a 2BHK on each floor: one for them, one to rent.",
    program: { bhk: 2, storeys: 2, stilt: false, unitsPerFloor: 1, stairHead: true },
    units: 2,
    form: "detached",
    plot: { widthM: 9.1, depthM: 24.5 },
    owner: "Sample owner (Velachery)",
    surveyNo: "S.No. 000/1A (sample)",
    pattaNo: "Patta 0000 (sample)",
    route: "TN self-certified · instant",
    photo: "/media/project/velachery-34.jpg",
  },
  {
    id: "annanagar",
    title: "Six flats over stilt parking",
    area: "Anna Nagar, Chennai",
    address: "Sample plot, 4th Avenue side street, Anna Nagar, Chennai 600040",
    region: "chennai",
    at: { lat: 13.087, lng: 80.209079 },
    osm: "/osm/annanagar.json",
    brief: "A builder wants six 2BHK flats, two per floor, on stilt parking — right up to the 12 m cap.",
    program: { bhk: 2, storeys: 3, stilt: true, unitsPerFloor: 2, stairHead: true },
    units: 6,
    form: "detached",
    plot: { widthM: 18.3, depthM: 24.4 },
    owner: "Sample builder (Anna Nagar)",
    surveyNo: "T.S. No. 00/0 (sample)",
    pattaNo: "Patta 0000 (sample)",
    route: "CMDA special building · 60–90 days",
    photo: "/media/project/annanagar-34.jpg",
  },
];
