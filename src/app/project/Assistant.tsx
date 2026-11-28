"use client";

import { envFor, envText } from "./SiteLife";
import { SQFT_PER_M2 } from "@/lib/site/geo";
import type { Derived, ProjectState } from "@/lib/project/project";
import { indoreLimits } from "@/lib/project/rules";
import { ruleItems } from "./panels/rules";
import { inr } from "./kit";

/** Rule-engine answers and the project context the Prach guide (Guide.tsx) sends to the AI. */

export function contextOf(s: ProjectState, d: Derived) {
  const items = ruleItems(s, d);
  return [
    `Address: ${s.address}. Region: ${s.region}. Authority: ${d.route.authority.name}; route: ${d.route.title} (${d.route.sla}).`,
    `Plot ${d.measure.areaM2.toFixed(1)} sq m (${Math.round(d.measure.areaSqft)} sq ft), ${s.proposal.plotWidthM} x ${s.proposal.plotDepthM} m, road ${s.proposal.roadWidthM} m.`,
    `Design: ${s.proposal.stilt ? "stilt + " : ""}${s.proposal.storeys} floors, ${s.proposal.units} units, height ${d.feas.heightM} m, built-up ${d.feas.builtUpM2.toFixed(1)} sq m, FSI/FAR ${d.feas.fsi.toFixed(2)}, coverage ${Math.round(d.feas.coverage * 100)}%. Setbacks F/R/L/R ${s.proposal.setbacks.front}/${s.proposal.setbacks.rear}/${s.proposal.setbacks.side1}/${s.proposal.setbacks.side2} m.`,
    `Allowed: height ${d.feas.envelope.maxHeightM} m, setbacks F/R/L/R ${d.feas.envelope.front}/${d.feas.envelope.rear}/${d.feas.envelope.side1}/${d.feas.envelope.side2} m.`,
    `Plan: ${d.plan.name}; rooms per floor: ${d.plan.floors.map((f) => `${f.label}: ${f.rooms.map((r) => `${r.name} ${r.w}x${r.d}`).join(", ")}`).join(" | ")}.`,
    `Issues: ${items.map((i) => `[${i.status}] ${i.title}: drawn ${i.proposed}; allowed ${i.required}; fix: ${i.instead} (${i.source})`).join(" || ") || "none"}.`,
    `Documents: ${d.route.documents.map((x) => x.title).join(", ")}. Fees: ${d.route.fees.map((x) => `${x.title} ${x.amount ?? "per demand notice"}`).join("; ")}.`,
    envText(envFor(s.pin)),
  ]
    .filter(Boolean)
    .join("\n");
}

export function localAnswer(q: string, s: ProjectState, d: Derived): string {
  const t = q.toLowerCase();
  const items = ruleItems(s, d);
  const fails = items.filter((i) => i.status === "fail");
  const f = d.feas;
  const fsiName = s.region === "indore" ? "FAR" : "FSI";
  if (/(why|reject|fail|problem|wrong|issue|cannot|can't)/.test(t)) {
    if (!fails.length) return `Nothing would be rejected right now. ${items.length ? `To confirm with the authority: ${items.map((i) => i.title.toLowerCase()).join(", ")}.` : "Every automated check passes."}`;
    return fails.map((i, k) => `${k + 1}. ${i.title}: drawn ${i.proposed}, allowed ${i.required}. Do this instead: ${i.instead}`).join("\n");
  }
  if (/(fee|cost|charge|pay|money|rupee|₹)/.test(t)) {
    const known = d.route.fees.reduce((a, x) => a + (x.amount ?? 0), 0);
    return `${d.route.fees.map((x) => `${x.title}: ${x.amount === null ? "set in the demand notice" : inr(x.amount)}`).join("\n")}\nKnown so far: about ${inr(known)}. Basis is shown under each line in step 7.`;
  }
  if (/(document|paper|attach|upload|proof)/.test(t)) return `${d.route.authority.short} needs: ${d.route.documents.map((x) => `${x.title}${x.generated ? " (Prach generates it)" : ""}`).join("; ")}.`;
  if (/(how long|time|days|when|fast|quick)/.test(t)) return `${d.route.title}: ${d.route.sla}. Stages: ${d.route.stages.map((x) => `${x.title} (${x.days ? `~${x.days} days` : "same day"})`).join(" → ")}.`;
  if (/(setback|margin|open space|gap)/.test(t)) return `Required: front ${f.envelope.front} m, rear ${f.envelope.rear} m, left ${f.envelope.side1} m, right ${f.envelope.side2} m. Drawn: ${s.proposal.setbacks.front} / ${s.proposal.setbacks.rear} / ${s.proposal.setbacks.side1} / ${s.proposal.setbacks.side2} m.`;
  if (/(fsi|far|built|area|sq ?ft|square)/.test(t)) {
    const max = s.region === "indore" ? indoreLimits(f.plotM2).far : 2;
    return `${fsiName} is ${f.fsi.toFixed(2)} (${Math.round(f.builtUpM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft built on ${Math.round(f.plotM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft). The limit is ${max.toFixed(2)}, so up to ${Math.round(max * f.plotM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft.`;
  }
  if (/(height|floor|storey|story|tall|add)/.test(t)) return `Height is ${f.heightM} m against ${f.envelope.maxHeightM} m; ${f.floorsCounted} counted floor${f.floorsCounted > 1 ? "s" : ""}. ${f.heightM + s.proposal.floorHeightM <= f.envelope.maxHeightM ? `One more floor would make it ${(f.heightM + s.proposal.floorHeightM).toFixed(2)} m, still within the limit${f.route === "self-certified" ? ", but it would move you off the instant self-certified route" : ""}.` : "Another floor would exceed the height limit."}`;
  if (/(route|permit|who|authority|office|approve|cmda|gcc|imc|dtcp)/.test(t)) return `${d.route.authority.name}: ${d.route.title}. ${d.route.why}`;
  if (/(room|bedroom|kitchen|toilet|light|window)/.test(t)) {
    const r = d.rooms.filter((x) => x.status !== "pass");
    return r.length ? r.map((x) => `${x.title}: ${x.proposed}. ${x.fix ?? ""}`).join("\n") : "Every room meets the size, light and ventilation norms Prach checks.";
  }
  return `${f.verdict === "not-approvable" ? `${fails.length} thing${fails.length > 1 ? "s" : ""} would be rejected` : f.verdict === "conditional" ? "Approvable, with items to confirm" : "Ready to file"} with ${d.route.authority.short} (${d.route.title}). Try asking: "why would it be rejected", "can I add a floor", "what are the fees", "how long will it take", or "which documents".`;
}
