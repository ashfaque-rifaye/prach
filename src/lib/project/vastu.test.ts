import { describe, expect, it } from "vitest";
import { suggestPlans } from "./plan";
import { vastuPlan, vastuScore, zoneOf } from "./vastu";

const prog = { bhk: 2 as const, storeys: 2, stilt: false, unitsPerFloor: 1 as const, stairHead: true };

describe("vastu", () => {
  it("knows directions from the road bearing", () => {
    // Road to the north (bearing 0): plan x runs west→... rear is south.
    const rearLeft = { id: "a", name: "A", kind: "bedroom" as const, x: 0, y: 8, w: 3, d: 3 };
    expect(zoneOf(rearLeft, 9, 11, 0)).toBe("SE");
    expect(zoneOf(rearLeft, 9, 11, 180)).toBe("NW");
  });
  for (const bearing of [0, 18, 90, 200, 290])
    it(`improves or keeps the score, keeps every room (road at ${bearing}°)`, () => {
      for (const plan of suggestPlans(7.6, 9.1, prog).concat(suggestPlans(9, 12, { ...prog, bhk: 3 }))) {
        const r = vastuPlan(plan, bearing);
        expect(r.after).toBeGreaterThanOrEqual(r.before);
        expect(r.after).toBe(vastuScore(r.plan, bearing));
        for (const f of r.plan.floors) {
          const was = plan.floors.find((g) => g.level === f.level)!;
          expect(f.rooms.map((x) => x.name).sort()).toEqual(was.rooms.map((x) => x.name).sort());
        }
      }
    });
  it("moves something on the Indore sample shape", () => {
    const res = suggestPlans(7.6, 9.1, prog).map((p) => vastuPlan(p, 18));
    console.log(res.map((r) => `${r.before}→${r.after}: ${r.moves.join("; ")}`).join("\n"));
    expect(res.some((r) => r.moves.length > 0)).toBe(true);
  });
});
