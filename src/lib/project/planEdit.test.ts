import { describe, expect, it } from "vitest";
import { suggestPlans } from "./plan";
import { applyRoomEdit, parseRoomEdit, type RoomEdit } from "./planEdit";

const plan = suggestPlans(9.4, 14, { bhk: 2, unitsPerFloor: 1, storeys: 2, stilt: false, stairHead: true } as never)[0];
const ground = plan.floors.find((f) => f.use === "home")!;
const area = (fl: typeof ground) => fl.rooms.reduce((s, r) => s + r.w * r.d, 0);
const run = (e: Partial<RoomEdit>) => applyRoomEdit(plan, { type: "room", op: "grow", room: "", ...e } as RoomEdit, ground.level);

describe("plan edits by room name", () => {
  it("knows the rooms", () => {
    expect(ground.rooms.map((r) => r.name).join(", ")).toMatch(/Bedroom 1/);
  });
  it("grows a room and keeps the floor area", () => {
    const b = ground.rooms.find((r) => r.name === "Bedroom 1")!;
    const r = run({ op: "grow", room: "bedroom 1", by: 0.4 });
    expect("floor" in r).toBe(true);
    if (!("floor" in r)) return;
    const nb = r.floor.rooms.find((x) => x.id === b.id)!;
    expect(nb.w * nb.d).toBeGreaterThan(b.w * b.d + 0.5);
    expect(area(r.floor)).toBeCloseTo(area(ground), 1);
  });
  it("resizes to exact numbers", () => {
    const r = run({ op: "resize", room: "kitchen", width: 3.6 });
    expect("floor" in r && r.floor.rooms.find((x) => x.name === "Kitchen")!.w).toBeCloseTo(3.6, 2);
  });
  it("swaps two rooms", () => {
    const r = run({ op: "swap", room: "kitchen", with: "dining" });
    expect("floor" in r).toBe(true);
    if (!("floor" in r)) return;
    const k = ground.rooms.find((x) => x.name === "Kitchen")!;
    expect(r.floor.rooms.find((x) => x.id === k.id)!.name).toBe("Dining");
  });
  it("renames and retypes", () => {
    const r = run({ op: "rename", room: "bedroom 2", name: "Pooja", kind: "pooja" });
    expect("floor" in r && r.floor.rooms.some((x) => x.kind === "pooja")).toBe(true);
  });
  it("explains what it cannot find", () => {
    expect(run({ op: "grow", room: "swimming pool" })).toHaveProperty("error");
  });
});

describe("plain words", () => {
  it.each([
    ["swap the kitchen and dining", { op: "swap", room: "kitchen", with: "dining" }],
    ["make bedroom 1 bigger", { op: "grow", room: "bedroom 1" }],
    ["make the living wider by 1 m", { op: "grow", room: "living", by: 1 }],
    ["bedroom 2 to 4.2 x 4.6", { op: "resize", room: "bedroom 2", width: 4.2, depth: 4.6 }],
    ["rename bedroom 2 to Study", { op: "rename", room: "bedroom 2", name: "Study" }],
    ["split the living", { op: "split", room: "living" }],
  ])("%s", (text, want) => {
    expect(parseRoomEdit(text)).toMatchObject(want);
  });
  it("leaves the brief alone", () => {
    expect(parseRoomEdit("3 bhk with stilt parking")).toBeNull();
  });
});

describe("add room", () => {
  it("parses 'add a pooja room in the living'", () => {
    expect(parseRoomEdit("add a pooja room in the living")).toMatchObject({ op: "add", room: "living", kind: "pooja" });
    expect(parseRoomEdit("put a study next to bedroom 2")).toMatchObject({ op: "add", room: "bedroom 2", name: "Study" });
  });
  it("carves the new room out of its host", () => {
    const r = applyRoomEdit(plan, { type: "room", op: "add", room: "living", kind: "pooja" }, ground.level);
    expect("floor" in r).toBe(true);
    if (!("floor" in r)) return;
    const before = plan.floors.find((f) => f.level === r.level)!;
    expect(r.floor.rooms.length).toBe(before.rooms.length + 1);
    const pooja = r.floor.rooms.find((x) => x.kind === "pooja")!;
    expect(pooja.name).toBe("Pooja");
    const area = (f: typeof before) => f.rooms.reduce((n, x) => n + x.w * x.d, 0);
    expect(area(r.floor)).toBeCloseTo(area(before), 1);
  });
  it("refuses unknown kinds", () => {
    expect(applyRoomEdit(plan, { type: "room", op: "add", room: "living", kind: "spaceship" })).toHaveProperty("error");
  });
});

describe("add room sizing", () => {
  it("a pooja takes a slim slice, not half the room", () => {
    const r = applyRoomEdit(plan, { type: "room", op: "add", room: "living", kind: "pooja" }, ground.level);
    if (!("floor" in r)) throw new Error("not added");
    const p = r.floor.rooms.find((x) => x.kind === "pooja")!;
    expect(Math.min(p.w, p.d)).toBeCloseTo(1.4, 2);
  });
});
