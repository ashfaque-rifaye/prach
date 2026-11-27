import { describe, expect, it } from "vitest";
import { DEFAULT_PROPOSAL, evaluateProposal, fixProposal, proposalHeight, proposalToPermit } from "./feasibility";
import { parseOverpass, readSite, roadWidth, buildingHeight } from "./osm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { distanceToPolylineKm, haversineKm, local, nearestAerodrome } from "./geo";

const VELACHERY = { lat: 12.9791, lng: 80.2209 };

describe("feasibility", () => {
  it("the default G+1 home is approvable on the self-certified route", () => {
    const f = evaluateProposal(DEFAULT_PROPOSAL);
    expect(f.band).toBe("35(1)(a)");
    expect(f.checks.filter((c) => c.status === "fail")).toEqual([]);
    expect(f.route).toBe("self-certified");
    expect(f.verdict).toBe("approvable");
    expect(f.score).toBe(100);
  });

  it("a fourth floor breaks height and floor count", () => {
    const f = evaluateProposal({ ...DEFAULT_PROPOSAL, storeys: 4 });
    const fails = f.checks.filter((c) => c.status === "fail").map((c) => c.id);
    expect(fails).toContain("height");
    expect(fails).toContain("floors");
    expect(f.route).toBe("not-permissible");
  });

  it("a roofed terrace room counts as a floor (r.35(16))", () => {
    const f = evaluateProposal({ ...DEFAULT_PROPOSAL, storeys: 3, rooftop: "room" });
    expect(f.floorsCounted).toBe(4);
    expect(f.checks.find((c) => c.id === "floors")?.status).toBe("fail");
  });

  it("front setback follows road width", () => {
    const f = evaluateProposal({ ...DEFAULT_PROPOSAL, roadWidthM: 12, setbacks: { ...DEFAULT_PROPOSAL.setbacks, front: 1.5 } });
    expect(f.envelope.front).toBe(3);
    expect(f.checks.find((c) => c.id === "front")?.status).toBe("fail");
  });

  it("a 20-flat block moves to 35(1)(b) and needs a 9 m road", () => {
    const f = evaluateProposal({ ...DEFAULT_PROPOSAL, units: 20, storeys: 4, stilt: true, plotWidthM: 20, plotDepthM: 30, roadWidthM: 7.2 });
    expect(f.band).toBe("35(1)(b)");
    expect(f.checks.find((c) => c.id === "road")?.status).toBe("fail");
  });

  it("fixProposal clears every failing rule", () => {
    const bad = { ...DEFAULT_PROPOSAL, storeys: 4, rooftop: "room" as const, roadWidthM: 12, setbacks: { front: 0.5, rear: 0, side1: 0, side2: 0 } };
    const { proposal, changes } = fixProposal(bad, VELACHERY);
    expect(changes.length).toBeGreaterThan(0);
    expect(evaluateProposal(proposal, VELACHERY).checks.filter((c) => c.status === "fail")).toEqual([]);
  });

  it("flags airport clearance near MAA and stays neutral far away", () => {
    const near = evaluateProposal(DEFAULT_PROPOSAL, VELACHERY).checks.find((c) => c.id === "aai");
    expect(near?.status).toBe("review");
    const far = evaluateProposal(DEFAULT_PROPOSAL, { lat: 11.4, lng: 79.7 }).checks.find((c) => c.id === "aai");
    expect(far?.status).toBe("pass");
  });

  it("turns a proposal into a sanctioned permit", () => {
    const f = evaluateProposal(DEFAULT_PROPOSAL);
    const p = proposalToPermit(DEFAULT_PROPOSAL, f, { at: VELACHERY, address: "Sample plot", bearing: 0, groundM: 10 });
    expect(p.sanctionedHeightM).toBe(proposalHeight(DEFAULT_PROPOSAL));
    expect(p.route).toBe("self-certified");
    expect(p.permitNo).toMatch(/^SC\/PRACH\//);
  });
});

describe("geo", () => {
  it("local offsets round-trip distance", () => {
    const p = local(VELACHERY, 37, 0, 100);
    expect(haversineKm(VELACHERY, p) * 1000).toBeCloseTo(100, 0);
  });
  it("Velachery is ~8 km from MAA and inland", () => {
    const a = nearestAerodrome(VELACHERY);
    expect(a.code).toBe("MAA");
    expect(a.km).toBeGreaterThan(5);
    expect(a.km).toBeLessThan(10);
    expect(distanceToPolylineKm(VELACHERY, [{ lat: 13, lng: 80.2735 }, { lat: 12.96, lng: 80.2605 }])).toBeGreaterThan(3);
  });
});

describe("osm site read", () => {
  const sq = (lat: number, lng: number, h: number, id: number, tags: Record<string, string>) => ({
    type: "way",
    id,
    tags,
    geometry: [
      [lat - h, lng - h],
      [lat - h, lng + h],
      [lat + h, lng + h],
      [lat + h, lng - h],
      [lat - h, lng - h],
    ].map(([a, b]) => ({ lat: a, lon: b })),
  });
  const o = VELACHERY;
  // A house on the tapped point, a road running east–west 12 m to the north, a G+3 to the east.
  const data = parseOverpass({
    elements: [
      sq(o.lat, o.lng, 0.00004, 1, { building: "yes" }),
      sq(o.lat, o.lng + 0.00012, 0.00004, 2, { building: "apartments", "building:levels": "4" }),
      { type: "way", id: 9, tags: { highway: "residential", name: "2nd Street" }, geometry: [{ lat: o.lat + 0.000108, lon: o.lng - 0.001 }, { lat: o.lat + 0.000108, lon: o.lng + 0.001 }] },
    ],
  });

  it("finds the plot footprint, the street it fronts and its width", () => {
    const s = readSite(o, data, { widthM: 9, depthM: 24 });
    expect(s.onPlot?.id).toBe(1);
    expect(s.road?.name).toBe("2nd Street");
    expect(s.road?.bearing).toBeCloseTo(0, 0);
    expect(s.road?.distM).toBeCloseTo(12, 0);
    expect(s.road?.widthM).toBe(7.2);
    expect(s.plot.fromFootprint).toBe(true);
    expect(s.plot.widthM).toBeGreaterThan(9);
  });

  it("uses OSM levels when present and labels estimates", () => {
    const s = readSite(o, data, { widthM: 9, depthM: 24 });
    const apt = s.neighbours.find((n) => n.id === 2)!;
    expect(apt.source).toBe("osm levels");
    expect(apt.heightM).toBeCloseTo(4 * 3.2 + 0.5, 1);
    expect(s.onPlot?.source).toBe("estimate");
  });

  it("road width falls back from width to lanes to class default", () => {
    expect(roadWidth({ id: 1, line: [], kind: "residential", widthM: 9 }).source).toBe("osm width");
    expect(roadWidth({ id: 1, line: [], kind: "primary", lanes: 4 }).m).toBe(15.5);
    expect(roadWidth({ id: 1, line: [], kind: "service" }).m).toBe(4.5);
    expect(buildingHeight({ id: 3, ring: [], kind: "yes" }, 100).levels).toBe(1);
  });

  it("reads the cached Velachery hero site", () => {
    const j = JSON.parse(readFileSync(join(__dirname, "../../../public/osm/velachery.json"), "utf8"));
    const d = parseOverpass(j);
    expect(d.buildings.length).toBeGreaterThan(50);
    const s = readSite({ lat: j.center[0], lng: j.center[1] }, d, { widthM: 9, depthM: 24 });
    expect(s.onPlot).not.toBeNull();
    expect(s.road?.kind).toBe("residential");
    expect(s.plot.depthM).toBeGreaterThan(8);
  });
});
