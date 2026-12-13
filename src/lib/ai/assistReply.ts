import { z } from "zod";

/** What Ask Prach's model may do in the app, and how its reply is read. */
export const Action = z.discriminatedUnion("type", [
  z.object({ type: z.literal("go"), step: z.enum(["pin", "frame", "site", "plan", "twin", "rules", "submit", "build"]) }),
  z.object({
    type: z.literal("brief"),
    bhk: z.number().int().min(1).max(3).optional(),
    unitsPerFloor: z.number().int().min(1).max(2).optional(),
    storeys: z.number().int().min(1).max(4).optional(),
    stilt: z.boolean().optional(),
    stairHead: z.boolean().optional(),
  }),
  z.object({ type: z.literal("plan"), option: z.enum(["A", "B", "C"]) }),
  z.object({ type: z.literal("fixAll") }),
  z.object({ type: z.literal("guide") }),
  z.object({ type: z.literal("vastu") }),
  z.object({
    type: z.literal("room"),
    op: z.enum(["resize", "grow", "shrink", "rename", "swap", "split", "merge", "add"]),
    room: z.string().max(40),
    floor: z.number().int().min(0).max(6).optional(),
    width: z.number().min(0.9).max(20).optional(),
    depth: z.number().min(0.9).max(30).optional(),
    by: z.number().min(0.1).max(3).optional(),
    name: z.string().max(30).optional(),
    kind: z.string().max(20).optional(),
    with: z.string().max(40).optional(),
  }),
  z.object({ type: z.literal("view"), name: z.enum(["top", "aerial", "front", "rear", "street", "context"]) }),
]);
/**
 * A visual the model may attach to an answer. The app draws it with its own components
 * (generative UI): the model only chooses the kind and fills in the numbers from the project facts.
 */
const Item = z.object({ label: z.string().max(40), value: z.number().optional(), limit: z.number().optional(), ok: z.boolean().optional(), note: z.string().max(80).optional() });
export const Visual = z.object({
  kind: z.enum(["bars", "checklist", "split", "steps", "image"]),
  title: z.string().max(70),
  unit: z.string().max(12).optional(),
  items: z.array(Item).max(8).optional(),
  prompt: z.string().max(400).optional(),
});
export type VisualSpec = z.infer<typeof Visual>;
export const Reply = z.object({ answer: z.string(), actions: z.array(Action).max(4).catch([]), visual: Visual.optional().catch(undefined) });

/**
 * The model's reply as {answer, actions}. A reply that is cut off or not quite JSON still gives its answer
 * (and whichever actions are complete); raw JSON is never shown to the user as the answer.
 */
export function readReply(text: string): z.infer<typeof Reply> | null {
  // (the visual is only kept when the whole reply parses)
  const m = text.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const r = Reply.safeParse(JSON.parse(m[0]));
      if (r.success) return r.data;
    } catch {
      /* fall through to salvage */
    }
  }
  const a = text.match(/"answer"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (a) {
    let answer = "";
    try {
      answer = JSON.parse(`"${a[1]}"`) as string;
    } catch {
      answer = a[1];
    }
    const actions = [...text.matchAll(/\{[^{}]*"type"\s*:\s*"[a-zA-Z]+"[^{}]*\}/g)]
      .map((x) => {
        try {
          const r = Action.safeParse(JSON.parse(x[0]));
          return r.success ? r.data : null;
        } catch {
          return null;
        }
      })
      .filter((x): x is z.infer<typeof Action> => !!x)
      .slice(0, 4);
    return { answer, actions };
  }
  // Plain prose is fine; anything that looks like JSON or code is not an answer.
  if (/[{}\[\]]|"type"\s*:/.test(text)) return null;
  return { answer: text.trim(), actions: [] };
}
