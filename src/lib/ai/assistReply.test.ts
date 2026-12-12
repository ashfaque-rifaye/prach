import { describe, expect, it } from "vitest";
import { readReply } from "./assistReply";

describe("readReply", () => {
  it("reads a clean JSON reply", () => {
    const r = readReply('{"answer":"Done.","actions":[{"type":"fixAll"}]}');
    expect(r).toEqual({ answer: "Done.", actions: [{ type: "fixAll" }] });
  });
  it("salvages the answer and complete actions from a cut-off reply", () => {
    const r = readReply('{"answer":"I picked option B and \\"grew\\" the bedroom.","actions":[{"type":"plan","option":"B"},{"type":"room","op":"resize","room":"Living","width":4.5},{"type":"room","op":"res');
    expect(r?.answer).toBe('I picked option B and "grew" the bedroom.');
    expect(r?.actions).toEqual([{ type: "plan", option: "B" }, { type: "room", op: "resize", room: "Living", width: 4.5 }]);
  });
  it("keeps plain prose", () => {
    expect(readReply("The fee is about 12,000 rupees.")).toEqual({ answer: "The fee is about 12,000 rupees.", actions: [] });
  });
  it("never returns raw JSON as the answer", () => {
    expect(readReply('{"type":"room","op":"resize","room":"Living"},{"type":"room"')).toBeNull();
  });
});
