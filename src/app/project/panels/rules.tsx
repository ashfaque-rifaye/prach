"use client";

import { Icon3D } from "@/components/Icon3D";
import { useEffect, useRef, type RefObject } from "react";
import { ArrowUpRight, CheckCheck, Lightbulb, Sparkles, Wand2 } from "lucide-react";
import type { FeasCheck } from "@/lib/site/feasibility";
import { SQFT_PER_M2 } from "@/lib/site/geo";
import { derive, fixRoom, refreshPlans, type Derived, type ProjectState } from "@/lib/project/project";
import { fixSite, indoreLimits, type RoomIssue } from "@/lib/project/rules";
import { Pill, Section, StatusDot } from "../kit";
import { SpotScan } from "../SpotScan";
import type { TwinHandle } from "../TwinCanvas";
import type { Pin } from "../twin";
import type { ViewState } from "../Project";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

export interface RuleItem {
  key: string;
  n: number;
  status: "fail" | "review";
  title: string;
  proposed: string;
  required: string;
  instead: string;
  source: string;
  url: string;
  floor: number | "all";
  pin: Omit<Pin, "n" | "id" | "status" | "title">;
  site?: FeasCheck;
  room?: RoomIssue;
}

function insteadFor(c: FeasCheck, s: ProjectState, d: Derived): string {
  const p = s.proposal;
  const fw = p.plotWidthM - p.setbacks.side1 - p.setbacks.side2;
  switch (c.id) {
    case "front":
    case "rear":
    case "side1":
    case "side2": {
      const need = d.feas.envelope[c.id];
      const short = need - p.setbacks[c.id];
      return `Pull the building ${short.toFixed(2)} m in from the ${c.id === "front" ? "road" : c.id === "rear" ? "rear boundary" : c.id === "side1" ? "left boundary" : "right boundary"}. The footprint ${c.id === "front" || c.id === "rear" ? "gets shorter" : "gets narrower"}, nothing else changes.`;
    }
    case "height":
      return `Take off one floor, or lower floor-to-floor height to ${Math.max(2.9, p.floorHeightM - 0.15).toFixed(2)} m.`;
    case "floors":
      return p.rooftop === "room" ? "Swap the terrace room for a stair-head room, which is not counted." : "Remove one floor, or put parking on a stilt floor (an open stilt is not counted).";
    case "fsi": {
      const max = s.region === "indore" ? indoreLimits(d.feas.plotM2).far : 2.0;
      const over = d.feas.builtUpM2 - max * d.feas.plotM2;
      return `Cut ${Math.round(over * SQFT_PER_M2).toLocaleString("en-IN")} sq ft of built-up: shorten the footprint by ${(over / Math.max(1, p.storeys) / Math.max(1, fw)).toFixed(2)} m at the rear${s.region === "indore" ? ", or buy premium FAR (up to +25%)" : ""}.`;
    }
    case "coverage": {
      const lim = indoreLimits(d.feas.plotM2).coverage;
      const over = d.feas.footprintM2 - lim * d.feas.plotM2;
      return `Keep ${Math.round(over * SQFT_PER_M2).toLocaleString("en-IN")} sq ft more of the ground open — a rear garden of ${(over / Math.max(1, fw)).toFixed(1)} m — and build up instead of out.`;
    }
    case "road":
      return "Keep to 16 homes or fewer, or surrender a strip in front to widen the road to 9 m.";
    case "band":
      return "Stay at or below 18.3 m to avoid high-rise rules.";
    case "aai":
      return "Get the permissible top elevation for this spot from AAI's NOCAS website and attach it. Ask for a height NOC only if the building is above it.";
    case "crz":
      return "Check the approved coastal zone map (CZMP). If inside 500 m of the high-tide line, a CRZ clearance is needed first.";
    case "sides":
      return "Prach has not transcribed the side-setback band for plots wider than 12 m. Ask the planner to confirm before filing.";
    default:
      return c.note;
  }
}

export function ruleItems(s: ProjectState, d: Derived): RuleItem[] {
  const p = s.proposal;
  const W = p.plotWidthM,
    D = p.plotDepthM;
  const top = d.plan.floors.filter((f) => f.use !== "terrace").slice(-1)[0]?.level ?? 0;
  const items: RuleItem[] = [];
  const sitePin = (c: FeasCheck): RuleItem["pin"] => {
    switch (c.id) {
      case "front":
        return { x: W / 2, y: p.setbacks.front / 2, floor: -1, plot: true };
      case "rear":
        return { x: W / 2, y: D - p.setbacks.rear / 2, floor: -1, plot: true };
      case "side1":
        return { x: Math.max(0.3, p.setbacks.side1 / 2), y: D / 2, floor: -1, plot: true };
      case "side2":
      case "sides":
        return { x: W - Math.max(0.3, p.setbacks.side2 / 2), y: D / 2, floor: -1, plot: true };
      case "height":
      case "floors":
      case "band":
        return { x: d.plan.w / 2, y: d.plan.d / 2, floor: top };
      case "aai":
      case "crz":
      case "road":
        return { x: W * 0.15, y: -1.5, floor: -1, plot: true };
      default:
        return { x: d.plan.w / 2, y: d.plan.d * 0.3, floor: d.plan.floors[0]?.level ?? 0 };
    }
  };
  const order = (a: { status: string }) => (a.status === "fail" ? 0 : 1);
  const site = d.feas.checks.filter((c) => c.status !== "pass").sort((a, b) => order(a) - order(b));
  for (const c of site)
    items.push({ key: `site-${c.id}`, n: 0, status: c.status as "fail" | "review", title: c.title, proposed: c.proposed, required: c.required, instead: insteadFor(c, s, d), source: c.rule.code, url: c.rule.source, floor: sitePin(c).floor === -1 ? "all" : sitePin(c).floor, pin: sitePin(c), site: c });
  const rooms = d.rooms.filter((r) => r.status !== "pass").sort((a, b) => order(a) - order(b));
  // The same issue on two floors reads as a duplicate unless the floor is named.
  const seen = new Map<string, number>();
  for (const r of rooms) seen.set(r.title, (seen.get(r.title) ?? 0) + 1);
  const floorName = (lv: number) => d.plan.floors.find((f) => f.level === lv)?.label ?? (lv === 0 ? "Ground" : `Floor ${lv}`);
  for (const r of rooms)
    items.push({ key: r.id, n: 0, status: r.status as "fail" | "review", title: (seen.get(r.title) ?? 0) > 1 && r.floor >= 0 ? `${r.title} · ${floorName(r.floor)}` : r.title, proposed: r.proposed, required: r.required, instead: r.fix ?? "", source: r.rule.code, url: r.rule.source, floor: r.floor < 0 ? "all" : r.floor, pin: { x: r.at.x, y: r.at.y, floor: r.floor < 0 ? (d.plan.floors.find((f) => f.use === "home")?.level ?? 0) : r.floor }, room: r });
  items.sort((a, b) => order(a) - order(b));
  items.forEach((it, i) => (it.n = i + 1));
  return items;
}

export function rulePins(s: ProjectState, d: Derived): Pin[] {
  return ruleItems(s, d).map((it) => ({ id: it.key, n: it.n, status: it.status, title: it.title, ...it.pin }));
}

function opportunities(s: ProjectState, d: Derived): string[] {
  const out: string[] = [];
  const f = d.feas;
  const p = s.proposal;
  const fsiMax = s.region === "indore" ? indoreLimits(f.plotM2).far : 2.0;
  const spare = fsiMax * f.plotM2 - f.builtUpM2;
  if (f.route === "self-certified") out.push(s.region === "indore" ? "You can use IMC's fast-track: small residential plots are targeted for approval in 24–48 hours." : "You can take the instant self-certified permit: no engineer, no scrutiny wait, one combined fee.");
  if (spare > 20) out.push(`You can still build ${Math.round(spare * SQFT_PER_M2).toLocaleString("en-IN")} sq ft more within the ${s.region === "indore" ? "FAR" : "FSI"} limit.`);
  if (f.heightM + p.floorHeightM <= f.envelope.maxHeightM && f.floorsCounted < f.envelope.maxFloors) out.push(`You can add one more floor: height would be ${(f.heightM + p.floorHeightM).toFixed(2)} m against a ${f.envelope.maxHeightM} m limit${f.route === "self-certified" ? " (but it moves you off the instant route)" : ""}.`);
  if (p.rooftop !== "room") out.push("You can have a stair-head room, water tank and solar panels on the terrace; they do not count as a floor.");
  if (!p.stilt && s.region !== "indore") out.push("You can park on an open stilt floor without it counting as a floor.");
  // Lower-case the titles for a sentence, but keep abbreviations (FAR, FSI, NOC) as written.
  const passes = f.checks.filter((c) => c.status === "pass").map((c) => c.title.replace(/\b([A-Z][a-z]+)\b/g, (w) => w.toLowerCase()));
  if (passes.length) out.push(`Already fine: ${passes.join(", ")}.`);
  return out;
}

export function RulesPanel({ state, d, update, say, setView, twin }: { state: ProjectState; d: Derived; update: Update; say: (t: string) => void; setView: (fn: (v: ViewState) => ViewState) => void; twin: RefObject<TwinHandle | null> }) {
  const items = ruleItems(state, d);
  const fails = items.filter((i) => i.status === "fail");
  const reviews = items.filter((i) => i.status === "review");
  const total = d.feas.checks.length + d.rooms.length;
  const passCount = total - items.length;
  const pct = Math.round((passCount / Math.max(1, total)) * 100);

  const fixAll = () => {
    const failsOf = (x: ProjectState) => ruleItems(x, derive(x)).filter((i) => i.status === "fail").length;
    // Grow rooms that are too small, repeating until a pass changes nothing (growing one room can squeeze its neighbour).
    const growRooms = (start: ProjectState, changes: string[]) => {
      let next = start;
      for (let pass = 0; pass < 5; pass++) {
        let moved = false;
        for (const it of ruleItems(next, derive(next)).filter((i) => i.room?.grow)) {
          const r = it.room!;
          const q = fixRoom(next, r.floor, r.roomId!, r.grow!);
          if (q) {
            next = q;
            moved = true;
            const label = `${r.title.split(":")[0]} enlarged`;
            if (!changes.includes(label)) changes.push(label);
          }
        }
        if (!moved) break;
      }
      return next;
    };
    type Cand = { s: ProjectState; changes: string[]; fails: number };
    const cands: Cand[] = [];
    const tryOne = (base: ProjectState, changes: string[]) => {
      const ch = [...changes];
      const s2 = growRooms(base, ch);
      cands.push({ s: s2, changes: ch, fails: failsOf(s2) });
    };
    const site = fixSite(state.region, state.proposal, state.form, state.pin);
    if (site.changes.length) {
      const moved = refreshPlans({ ...state, proposal: site.proposal });
      tryOne(moved, site.changes);
      // A smaller footprint can squeeze the chosen layout: also try every suggested layout on it.
      for (const p of moved.plans.filter((x) => x.source === "suggested" && x.id !== moved.planId)) tryOne({ ...moved, planId: p.id }, [...site.changes, `Switched to ${p.name}`]);
    }
    // And the footprint as drawn, fixing rooms only; and each suggested layout on it.
    tryOne(state, []);
    if (d.plan.source === "suggested") for (const p of state.plans.filter((x) => x.source === "suggested" && x.id !== state.planId)) tryOne({ ...state, planId: p.id }, [`Switched to ${p.name}`]);
    // Fewest rejections wins; on a tie the earlier (fewer layout changes) candidate stays.
    const best = cands.reduce((a, b) => (b.fails < a.fails ? b : a));
    const before = failsOf(state);
    const next = best.fails < before ? best.s : state;
    const changes = best.fails < before ? best.changes : [];
    update(() => next);
    // Say what was resolved (every rejected item that is gone), not only the edits made.
    const after = new Set(ruleItems(next, derive(next)).filter((i) => i.status === "fail").map((i) => i.title));
    const solved = fails.filter((i) => !after.has(i.title)).map((i) => i.title.replace(/ · .*$/, ""));
    const counted = [...new Set(solved)].map((t) => (solved.filter((x) => x === t).length > 1 ? `${t} ×${solved.filter((x) => x === t).length}` : t));
    say(
      solved.length
        ? `Fixed ${solved.length} of ${fails.length}: ${counted.join(" · ")}${changes.length ? ` — ${changes.slice(0, 2).join("; ")}` : ""}`
        : changes.length
          ? `Changed: ${changes.slice(0, 3).join(" · ")}`
          : site.changes.length
            ? `Not changed: ${site.changes[0].replace(/\.$/, "")} would leave the house too narrow for its rooms. Try one floor less or no stilt (taller buildings need wider open spaces), or ask the authority for a relaxation.`
            : "Nothing Prach can change automatically. See the notes.",
    );
  };

  // the guide agent can ask for every fix
  const fixRef = useRef(fixAll);
  useEffect(() => {
    fixRef.current = fixAll;
  });
  useEffect(() => {
    const on = () => fixRef.current();
    window.addEventListener("prach-fixall", on);
    return () => window.removeEventListener("prach-fixall", on);
  }, []);

  const focusItem = (it: RuleItem) => {
    setView((v) => ({ ...v, focus: it.floor, progress: null }));
    window.setTimeout(() => twin.current?.view(it.pin.floor === -1 ? "aerial" : "top"), 30);
  };

  return (
    <>
      <div data-coach="score" className="p-card overflow-hidden">
        <div className="flex items-center gap-4 p-4">
          <div className="relative grid h-[84px] w-[84px] shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${fails.length ? "var(--p-fail)" : "var(--p-pass)"} ${pct * 3.6}deg, var(--p-sunk) 0)` }}>
            <div className="grid h-[68px] w-[68px] place-items-center rounded-full bg-[var(--p-card)]">
              <span className="font-mono text-[22px] font-semibold">{pct}%</span>
            </div>
          </div>
          <div className="min-w-0">
            <p className="p-kicker">Pre-check · {state.region === "indore" ? "MP BVN 2012" : "TN CDBR 2019"}</p>
            <p className="text-[17px] font-semibold leading-tight">{fails.length ? `${fails.length} thing${fails.length > 1 ? "s" : ""} would be rejected` : reviews.length ? "Approvable, with checks" : "Ready to file"}</p>
            <p className="mt-1 text-[12px] text-[var(--p-muted)]">
              {passCount} of {total} checks pass · {reviews.length} to confirm
            </p>
          </div>
        </div>
        {fails.length > 0 && (
          <button onClick={fixAll} className="flex w-full items-center justify-center gap-2 bg-[var(--p-ink)] py-3 text-[13.5px] font-semibold text-white hover:bg-[#2c2925]">
            <Icon3D name="fix" size={24} className="-my-1 -ml-1" /> Fix all {fails.length} issue{fails.length > 1 ? "s" : ""}
          </button>
        )}
      </div>

      <SpotScan state={state} d={d} />
      {fails.length > 0 && (
        <Section kicker="You cannot" title="These would be rejected">
          <RuleList items={fails} onFocus={focusItem} update={update} state={state} />
        </Section>
      )}
      {reviews.length > 0 && (
        <Section kicker="Check first" title="Confirm with the authority">
          <RuleList items={reviews} onFocus={focusItem} update={update} state={state} />
        </Section>
      )}
      <Section kicker="You can" title="What is open to you" right={<Lightbulb size={16} className="text-[var(--p-review)]" />}>
        <ul className="space-y-2">
          {opportunities(state, d).map((o) => (
            <li key={o} className="flex gap-2 text-[12.5px] leading-snug">
              <CheckCheck size={15} className="mt-0.5 shrink-0 text-[var(--p-pass)]" /> {o}
            </li>
          ))}
        </ul>
      </Section>
      <p className="flex items-start gap-2 text-[11.5px] leading-snug text-[var(--p-faint)]">
        <Sparkles size={13} className="mt-0.5 shrink-0" />
        Deterministic checks against transcribed rules, no AI guessing. Each item links the clause it comes from; Tamil Nadu values are from a secondary copy of the gazette, Indore values from secondary summaries.
      </p>
    </>
  );
}

function RuleList({ items, onFocus, update, state }: { items: RuleItem[]; onFocus: (i: RuleItem) => void; update: Update; state: ProjectState }) {
  return (
    <ul className="space-y-2">
      {items.map((it) => (
        <li key={it.key} className="p-card p-3.5">
          <button onClick={() => onFocus(it)} className="flex w-full items-start gap-2.5 text-left">
            <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white ${it.status === "fail" ? "bg-[var(--p-fail)]" : "bg-[var(--p-review)]"}`}>{it.n}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                <StatusDot s={it.status} /> {it.title}
              </span>
              <span className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[12px]">
                <span className="text-[var(--p-muted)]">Drawn</span>
                <span className="font-mono">{it.proposed}</span>
                <span className="text-[var(--p-muted)]">Allowed</span>
                <span className="font-mono">{it.required}</span>
              </span>
            </span>
          </button>
          {it.instead && (
            <p className="mt-2 rounded-xl bg-[rgba(224,115,74,.09)] px-3 py-2 text-[12.5px] leading-snug">
              <b className="text-[var(--p-accent-2)]">Do this instead: </b>
              {it.instead}
            </p>
          )}
          <div className="mt-2 flex items-center justify-between gap-2">
            {it.url ? (
              <a href={it.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-[11px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                {it.source} <ArrowUpRight size={11} />
              </a>
            ) : (
              <span className="text-[11px] text-[var(--p-muted)]">{it.source}</span>
            )}
            {it.room?.grow && (
              <button onClick={() => update((s) => fixRoom(s, it.room!.floor, it.room!.roomId!, it.room!.grow!) ?? s)} className="p-btn h-8 shrink-0 text-[12px]">
                <Wand2 size={13} /> Fix
              </button>
            )}
            {it.site && it.status === "fail" && (
              <Pill tone="fail">{state.region === "indore" ? "MP rule" : "TN rule"}</Pill>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
