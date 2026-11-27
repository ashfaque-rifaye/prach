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
  owner: string;
  surveyNo: string;
  pattaNo: string;
  route: string;
  photo: string;
}

export const PLACES: Place[] = [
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
    photo: "/media/views/sanctioned-aerial.jpg",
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
    photo: "/media/views/built-aerial.jpg",
  },
  {
    id: "indore",
    title: "Two-family row house, G+1",
    area: "Vijay Nagar, Indore",
    address: "Sample plot, Scheme 54 residential lane, Vijay Nagar, Indore 452010",
    region: "indore",
    at: { lat: 22.752396, lng: 75.894775 },
    osm: "/osm/indore.json",
    brief: "A 1,500 sq ft row-house plot. Parents on the ground floor, the son's family above: a 2BHK on each.",
    program: { bhk: 2, storeys: 2, stilt: false, unitsPerFloor: 1, stairHead: true },
    units: 2,
    form: "row",
    plot: { widthM: 7.6, depthM: 18.3 },
    owner: "Sample owner (Indore)",
    surveyNo: "Khasra 000/0 (sample)",
    pattaNo: "Plot 00, Scheme 54 (sample)",
    route: "IMC ABPAS fast-track · 48 h target",
    photo: "/media/views/sanctioned-front.jpg",
  },
];
