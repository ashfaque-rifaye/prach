"use client";

import { Icon3D } from "@/components/Icon3D";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Send, X } from "lucide-react";
import { SQFT_PER_M2 } from "@/lib/site/geo";
import type { Derived, ProjectState } from "@/lib/project/project";
import { indoreLimits } from "@/lib/project/rules";
import { ruleItems } from "./panels/rules";
import { inr } from "./kit";

/**
 * "Ask Prach". Answers from the project's own rule engine (deterministic,
 * always on); when the operator switches Claude on, open questions go to the
 * model with the same facts as context.
 */

function contextOf(s: ProjectState, d: Derived) {
  const items = ruleItems(s, d);
  return [
    `Address: ${s.address}. Region: ${s.region}. Authority: ${d.route.authority.name}; route: ${d.route.title} (${d.route.sla}).`,
    `Plot ${d.measure.areaM2.toFixed(1)} sq m (${Math.round(d.measure.areaSqft)} sq ft), ${s.proposal.plotWidthM} x ${s.proposal.plotDepthM} m, road ${s.proposal.roadWidthM} m.`,
    `Design: ${s.proposal.stilt ? "stilt + " : ""}${s.proposal.storeys} floors, ${s.proposal.units} units, height ${d.feas.heightM} m, built-up ${d.feas.builtUpM2.toFixed(1)} sq m, FSI/FAR ${d.feas.fsi.toFixed(2)}, coverage ${Math.round(d.feas.coverage * 100)}%. Setbacks F/R/L/R ${s.proposal.setbacks.front}/${s.proposal.setbacks.rear}/${s.proposal.setbacks.side1}/${s.proposal.setbacks.side2} m.`,
    `Allowed: height ${d.feas.envelope.maxHeightM} m, setbacks F/R/L/R ${d.feas.envelope.front}/${d.feas.envelope.rear}/${d.feas.envelope.side1}/${d.feas.envelope.side2} m.`,
    `Plan: ${d.plan.name}; rooms per floor: ${d.plan.floors.map((f) => `${f.label}: ${f.rooms.map((r) => `${r.name} ${r.w}x${r.d}`).join(", ")}`).join(" | ")}.`,
    `Issues: ${items.map((i) => `[${i.status}] ${i.title}: drawn ${i.proposed}; allowed ${i.required}; fix: ${i.instead} (${i.source})`).join(" || ") || "none"}.`,
    `Documents: ${d.route.documents.map((x) => x.title).join(", ")}. Fees: ${d.route.fees.map((x) => `${x.title} ${x.amount ?? "per demand notice"}`).join("; ")}.`,
  ].join("\n");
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

const SUGGEST = ["Why would it be rejected?", "Can I add a floor?", "What are the fees?", "How long will approval take?", "Which documents do I need?", "Are the rooms big enough?"];

export function Assistant({ state, d }: { state: ProjectState; d: Derived }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [msgs, setMsgs] = useState<{ who: "you" | "prach"; text: string; ai?: boolean }[]>([]);
  const [ai, setAi] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || ai !== null) return;
    fetch("/api/assist")
      .then((r) => r.json())
      .then((j) => setAi(!!j.ai))
      .catch(() => setAi(false));
  }, [open, ai]);
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);
  useEffect(() => {
    const t = () => setOpen((o) => !o);
    window.addEventListener("prach-ask", t);
    return () => window.removeEventListener("prach-ask", t);
  }, []);

  const ask = async (text: string) => {
    if (!text.trim()) return;
    setQ("");
    setMsgs((m) => [...m, { who: "you", text }]);
    if (ai) {
      setBusy(true);
      try {
        const r = await fetch("/api/assist", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: text, context: contextOf(state, d) }) });
        const j = await r.json();
        setMsgs((m) => [...m, { who: "prach", text: j.answer ?? localAnswer(text, state, d), ai: !!j.answer }]);
      } catch {
        setMsgs((m) => [...m, { who: "prach", text: localAnswer(text, state, d) }]);
      } finally {
        setBusy(false);
      }
    } else setMsgs((m) => [...m, { who: "prach", text: localAnswer(text, state, d) }]);
  };

  return (
    <>
      <button onClick={() => setOpen((o) => !o)} className="fixed bottom-5 right-5 z-50 flex h-12 items-center gap-2 rounded-full bg-[var(--p-ink)] px-4 text-[13px] font-semibold text-white shadow-xl lg:hidden" aria-label="Ask Prach">
        {open ? <X size={17} /> : <Icon3D name="ask" size={24} className="-my-1 -ml-1" />} {open ? "Close" : "Ask Prach"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="p-card fixed bottom-20 right-4 z-50 flex max-h-[70vh] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden lg:bottom-auto lg:right-[450px] lg:top-16">
            <div className="border-b border-[var(--p-line)] px-4 py-3">
              <p className="flex items-center gap-2 text-[14px] font-semibold">
                <Icon3D name="ask" size={26} className="-my-1" /> Ask Prach about this project
              </p>
              <p className="text-[11px] text-[var(--p-muted)]">{ai ? "Claude answers, grounded in this project's rule checks." : "Answers from Prach's rule engine, with this project's numbers."}</p>
            </div>
            <div className="p-scroll min-h-[160px] flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {msgs.length === 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {SUGGEST.map((x) => (
                    <button key={x} onClick={() => ask(x)} className="rounded-full bg-[var(--p-sunk)] px-3 py-1.5 text-left text-[12px] hover:bg-white">
                      {x}
                    </button>
                  ))}
                </div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={`max-w-[92%] whitespace-pre-line rounded-2xl px-3 py-2 text-[12.5px] leading-snug ${m.who === "you" ? "ml-auto bg-[var(--p-ink)] text-white" : "bg-[var(--p-sunk)]"}`}>
                  {m.text}
                  {m.ai && <span className="mt-1 block text-[10px] text-[var(--p-muted)]">Claude · check with the authority</span>}
                </div>
              ))}
              {busy && <div className="w-16 rounded-2xl bg-[var(--p-sunk)] px-3 py-2 text-[12px]">…</div>}
              <div ref={end} />
            </div>
            <form
              className="flex items-center gap-2 border-t border-[var(--p-line)] p-2"
              onSubmit={(e) => {
                e.preventDefault();
                ask(q);
              }}
            >
              <input className="p-input h-10" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about rules, fees, rooms, time…" />
              <button className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--p-accent)] text-white" aria-label="Send">
                <Send size={15} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
