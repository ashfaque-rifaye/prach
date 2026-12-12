import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseOverpass, readSite } from "../site/osm";
import { measureFrame, frameFromRect } from "./frame";
import { PLACES } from "./places";
import { suggestPlans, growRoom } from "./plan";
import { derive, initialProject, refreshPlans } from "./project";
import { evaluateIndore, fixSite, indoreLimits } from "./rules";
import { stageAt } from "./approval";

const load = (id: string) => parseOverpass(JSON.parse(readFileSync(`public/osm/${id}.json`, "utf8")));

describe("plot frame", () => {
  it("measures a rectangle", () => {
    const c = frameFromRect({ lat: 13, lng: 80.2 }, 30, 9.1, 24.5);
    const m = measureFrame(c);
    expect(m.areaM2).toBeCloseTo(9.1 * 24.5, 0);
    expect(m.widthM).toBeCloseTo(9.1, 1);
    expect(m.depthM).toBeCloseTo(24.5, 1);
    expect(m.bearing).toBeCloseTo(30, 0);
    expect(m.uv[0].u).toBeCloseTo(0, 1);
    expect(m.uv[2].v).toBeCloseTo(24.5, 1);
    expect(m.skewM).toBeLessThan(0.05);
  });
});

describe("planner", () => {
  it("fills the footprint without overlaps", () => {
    for (const unitsPerFloor of [1, 2] as const)
      for (const p of suggestPlans(unitsPerFloor === 2 ? 15.3 : 7.6, 21, { bhk: 2, storeys: 2, stilt: unitsPerFloor === 2, unitsPerFloor, stairHead: true })) {
        for (const f of p.floors.filter((x) => x.use === "home")) {
          const area = f.rooms.reduce((s, r) => s + r.w * r.d, 0);
          expect(area).toBeLessThanOrEqual(p.w * p.d + 0.5);
          expect(area).toBeGreaterThan(p.w * p.d * 0.9);
          for (const a of f.rooms)
            for (const b of f.rooms) {
              if (a === b) continue;
              const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
              const oy = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
              expect(ox > 0.02 && oy > 0.02, `${a.name} overlaps ${b.name}`).toBe(false);
            }
          expect(f.doors.length).toBeGreaterThan(4);
        }
      }
  });
  it("grows a narrow room into its neighbour", () => {
    const [p] = suggestPlans(7.6, 21, { bhk: 2, storeys: 1, stilt: false, unitsPerFloor: 1, stairHead: false });
    const f = p.floors[0];
    const toilet = f.rooms.find((r) => r.kind === "toilet")!;
    const q = growRoom(p, 0, toilet.id, 1.8, 3);
    expect(q).not.toBeNull();
    expect(q!.floors[0].rooms.find((r) => r.id === toilet.id)!.w).toBeGreaterThanOrEqual(1.8);
  });
});

describe("hero projects", () => {
  for (const place of PLACES) {
    it(`${place.id}: site, rules, plans and route`, () => {
      const site = readSite(place.at, load(place.osm.replace(/^\/osm\/|\.json$/g, "")), place.plot);
      const s = initialProject({ place, address: place.address, pin: place.at, site });
      const d = derive(s);
      expect(d.measure.areaM2).toBeGreaterThan(100);
      expect(d.plan.floors.length).toBeGreaterThan(1);
      expect(d.feas.checks.length).toBeGreaterThan(3);
      // After "Make it compliant" every site rule passes or needs only a confirmation.
      const fixed = fixSite(s.region, s.proposal, s.form, s.pin);
      const after = derive({ ...s, proposal: fixed.proposal });
      expect(after.feas.checks.filter((c) => c.status === "fail")).toEqual([]);
      // and the regenerated layout has no failing room rule
      const re = derive(refreshPlans({ ...s, proposal: fixed.proposal }));
      expect(re.rooms.filter((r) => r.status === "fail").map((r) => r.title)).toEqual([]);
    });
  }
});

describe("indore rules", () => {
  it("looks up the development plan table", () => {
    expect(indoreLimits(139).coverage).toBe(0.5);
    expect(indoreLimits(500).far).toBe(1.3);
  });
  it("flags coverage above the limit", () => {
    const f = evaluateIndore({ areaClass: "other", use: "residential", plotWidthM: 7.6, plotDepthM: 18.3, roadWidthM: 7.2, storeys: 2, stilt: false, units: 2, rooftop: "stair_head", setbacks: { front: 3, rear: 1.5, side1: 0, side2: 0 }, floorHeightM: 3 }, "row");
    expect(f.checks.find((c) => c.id === "coverage")!.status).toBe("fail");
  });
});

describe("approval tracker", () => {
  it("waits for payment and then completes", () => {
    const route = { stages: [{ id: "a", days: 2 }, { id: "fee", days: 0 }, { id: "permit", days: 1 }], id: "imc-fast" } as never;
    expect(stageAt(route, 1, false, false).index).toBe(0);
    expect(stageAt(route, 3, false, false)).toEqual({ index: 1, blocked: "payment" });
    expect(stageAt(route, 9, true, false).index).toBe(3);
  });
});

import { sunPosition } from "./sun";
import { dxfToPlan, planToDxf } from "./dxf";

describe("sun and CAD", () => {
  it("puts the winter noon sun in the south at Chennai", () => {
    const s = sunPosition(13.08, 80.27, new Date("2026-12-21T00:00:00Z"), 12.0);
    expect(s.elevation).toBeGreaterThan(48);
    expect(s.elevation).toBeLessThan(58);
    expect(Math.abs(s.azimuth - 180)).toBeLessThan(15);
    const m = sunPosition(13.08, 80.27, new Date("2026-12-21T00:00:00Z"), 8);
    expect(m.azimuth).toBeGreaterThan(100);
    expect(m.azimuth).toBeLessThan(150);
  });
  it("round-trips a plan through DXF", async () => {
    const [p] = suggestPlans(7.6, 21, { bhk: 2, storeys: 2, stilt: false, unitsPerFloor: 1, stairHead: true });
    const q = await dxfToPlan(planToDxf(p));
    expect(q.floors.length).toBe(p.floors.length);
    expect(q.floors[0].rooms.length).toBe(p.floors[0].rooms.length);
    expect(q.w).toBeCloseTo(p.w, 1);
    expect(q.floors[0].rooms.some((r) => r.kind === "kitchen")).toBe(true);
    expect(q.floors[2].use).toBe("terrace");
  });
});

import { moveWall, splitRoom, wallSpan, mergeRoom } from "./plan";
describe("plan editing", () => {
  it("drags a shared wall and keeps rooms tiling the floor", () => {
    const [p] = suggestPlans(7.6, 15, { bhk: 2, storeys: 1, stilt: false, unitsPerFloor: 1, stairHead: false });
    const f = p.floors[0];
    const bed = f.rooms.find((r) => r.name === "Bedroom 1")!;
    const v = bed.x + bed.w;
    const sp = wallSpan(f, "x", v, bed);
    const g = moveWall(f, "x", v, sp.s0, sp.s1, 0.4, p.w, p.d)!;
    expect(g).not.toBeNull();
    const area = g.rooms.reduce((s, r) => s + r.w * r.d, 0);
    expect(area).toBeCloseTo(f.rooms.reduce((s, r) => s + r.w * r.d, 0), 1);
    expect(g.rooms.find((r) => r.id === bed.id)!.w).toBeCloseTo(bed.w + 0.4, 2);
    expect(moveWall(f, "x", 0, 0, p.d, 0.5, p.w, p.d)).toBeNull();
    const sp2 = splitRoom(g, bed.id, p.w);
    expect(sp2.rooms.length).toBe(g.rooms.length + 1);
    const back = mergeRoom(sp2, sp2.rooms.find((r) => r.name === "Bedroom 1 2")!.id, p.w);
    expect(back!.rooms.length).toBe(g.rooms.length);
  });
});

describe("keepOffRoad", () => {
  it("slides a frame that crosses the road edge straight back, without changing its size", async () => {
    const { keepOffRoad } = await import("./project");
    const { frameFromRect, measureFrame } = await import("./frame");
    const { local } = await import("../site/geo");
    const pin = { lat: 22.75, lng: 75.89 };
    const edge = { at: local(pin, 30, 0, 2), bearing: 30 }; // road edge 2 m in front of the pin
    const c = frameFromRect(pin, 30, 9, 15); // front edge 7.5 m in front: 5.5 m onto the road
    const out = keepOffRoad(c, edge);
    const a = measureFrame(c), b = measureFrame(out);
    expect(b.widthM).toBeCloseTo(a.widthM, 2);
    expect(b.depthM).toBeCloseTo(a.depthM, 2);
    // the front edge now sits on the road edge: re-running moves nothing
    expect(keepOffRoad(out, edge)).toEqual(out);
    expect(keepOffRoad(c, null)).toBe(c);
  });
});
