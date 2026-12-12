import { describe, expect, it } from "vitest";
import { suggestPlans } from "./plan";
import { checkRooms } from "./rules";

// Every footprint at least 9.5 m deep must get at least one suggested layout that passes every room rule
// (sizes, widths, light and air, one large room), in both states, for 1–3 BHK and one or two homes per floor.
describe("plan generator", () => {
  const widths = [3.6, 4.2, 4.5, 5, 5.5, 6, 6.5, 7, 7.6, 8.5, 9.5, 10.5, 12];
  const depths = [9.5, 10.5, 12, 13, 15, 17, 20];
  it("passes every room rule across footprints", () => {
    const bad: string[] = [];
    for (const W of widths)
      for (const D of depths)
        for (const bhk of [1, 2, 3])
          for (const units of [1, 2])
            for (const region of ["chennai", "indore"] as const) {
              const plans = suggestPlans(W, D, { bhk, unitsPerFloor: units, storeys: 2, stilt: false, stairHead: true } as never);
              const best = Math.min(...plans.map((p) => checkRooms(p, region, 3).filter((r) => r.status === "fail").length));
              if (best > 0) bad.push(`${region} ${W}×${D} ${bhk}BHK ×${units}`);
            }
    expect(bad).toEqual([]);
  });
  it("narrow plots get the row-house layout and say when fewer bedrooms fit", () => {
    const [a] = suggestPlans(4.5, 10.5, { bhk: 2, unitsPerFloor: 1, storeys: 2, stilt: false, stairHead: true } as never);
    expect(a.id).toMatch(/rail/);
    expect(a.notes?.join(" ")).toMatch(/fits 1 bedroom/);
    const [deep] = suggestPlans(4.5, 15, { bhk: 2, unitsPerFloor: 1, storeys: 2, stilt: false, stairHead: true } as never);
    expect(deep.floors[0].rooms.filter((r) => r.kind === "bedroom").length).toBe(2);
  });
});
