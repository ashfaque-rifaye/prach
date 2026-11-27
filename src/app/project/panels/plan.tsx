"use client";

import { useRef, useState } from "react";
import { Download, FileImage, FileUp, Layers, Sparkles, Wand2 } from "lucide-react";
import { builtUp, floorArea, type Floor, type Plan, type Room } from "@/lib/project/plan";
import { dxfToPlan, planToDxf } from "@/lib/project/dxf";
import { programToProposal, refreshPlans, type Derived, type ProjectState } from "@/lib/project/project";
import { setbacksForPlan } from "@/lib/project/rules";
import { download } from "@/lib/evidence";
import { FloorSvg, SiteSvg } from "../PlanSheet";
import { Pill, Section, Seg, Slider, sqft } from "../kit";
import { TraceEditor } from "../TraceEditor";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

export function PlanBoard({ state, d, origin, picked, setPicked }: { state: ProjectState; d: Derived; origin: { u: number; v: number }; picked: { room: Room; floor: Floor } | null; setPicked: (p: { room: Room; floor: Floor } | null) => void }) {
  const plan = d.plan;
  const [sheet, setSheet] = useState<number | "site">(plan.floors.find((f) => f.use === "home")?.level ?? 0);
  const floor = sheet === "site" ? null : (plan.floors.find((f) => f.level === sheet) ?? plan.floors[0]);
  const bad = new Set(d.rooms.filter((r) => r.status === "fail" && r.roomId).map((r) => r.roomId!));
  return (
    <div className="paper-grid absolute inset-0 flex flex-col">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Seg small value={sheet} options={[["site", "Site plan"], ...plan.floors.map((f) => [f.level, f.label] as [number, string])]} onChange={(v) => setSheet(v)} />
        <span className="ml-auto hidden text-[12px] text-[var(--p-muted)] sm:inline">
          {plan.name} · {plan.w.toFixed(2)} × {plan.d.toFixed(2)} m
        </span>
      </div>
      <div className="relative min-h-0 flex-1 px-4 pb-4">
        {floor ? (
          <FloorSvg plan={plan} floor={floor} selected={picked?.room.id} bad={bad} onRoom={(r) => setPicked({ room: r, floor })} className="h-full w-full" />
        ) : (
          <SiteSvg p={state.proposal} planW={plan.w} planD={plan.d} origin={origin} roadName={state.road?.name} className="h-full w-full" />
        )}
        {picked && floor && picked.floor.level === floor.level && (
          <div className="p-card absolute right-5 top-2 w-60 p-3.5 text-[12.5px]">
            <p className="text-[14px] font-semibold">{picked.room.name}</p>
            <p className="font-mono text-[var(--p-muted)]">
              {picked.room.w.toFixed(2)} × {picked.room.d.toFixed(2)} m · {sqft(picked.room.w * picked.room.d)}
            </p>
            <ul className="mt-2 space-y-1">
              {d.rooms
                .filter((r) => r.roomId === picked.room.id && r.floor === floor.level)
                .map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{r.title.split(": ")[1]}</span>
                    <Pill tone={r.status}>{r.status === "pass" ? "OK" : r.status === "fail" ? "Fix" : "Check"}</Pill>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

export function PlanPanel({ state, d, update, say, placement }: { state: ProjectState; d: Derived; update: Update; say: (t: string) => void; placement: (front: number, left: number) => void }) {
  const prog = state.program;
  const [trace, setTrace] = useState(false);
  const dxfIn = useRef<HTMLInputElement>(null);
  const setProg = (patch: Partial<typeof prog>, units?: number) =>
    update((s) => {
      const program = { ...s.program, ...patch };
      const u = units ?? (program.unitsPerFloor * program.storeys || 1);
      return refreshPlans({ ...s, program, proposal: programToProposal(s.proposal, program, u) });
    });
  const addPlan = (plan: Plan) =>
    update((s) => {
      const front = s.proposal.setbacks.front,
        left = s.proposal.setbacks.side1;
      const sb = setbacksForPlan(s.proposal.plotWidthM, s.proposal.plotDepthM, plan.w, plan.d, front, left);
      const homes = plan.floors.filter((f) => f.use === "home").length;
      const stilt = plan.floors.some((f) => f.use === "parking");
      const proposal = { ...s.proposal, setbacks: sb, storeys: Math.max(1, homes), stilt, rooftop: plan.floors.some((f) => f.use === "terrace") ? ("stair_head" as const) : ("none" as const) };
      return { ...s, plans: [...s.plans.filter((p) => p.source === "suggested"), plan], planId: plan.id, placement: { front, left }, proposal };
    });
  const custom = d.plan.source !== "suggested";
  return (
    <>
      <Section kicker="Brief" title="What the client wants" right={<Sparkles size={16} className="text-[var(--p-accent)]" />}>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[var(--p-muted)]">Home size</span>
            <Seg small value={prog.bhk} options={[[1, "1 BHK"], [2, "2 BHK"], [3, "3 BHK"]]} onChange={(v) => setProg({ bhk: v })} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[var(--p-muted)]">Homes per floor</span>
            <Seg small value={prog.unitsPerFloor} options={[[1, "One"], [2, "Two (flats)"]]} onChange={(v) => setProg({ unitsPerFloor: v })} />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] text-[var(--p-muted)]">Ground floor</span>
            <Seg small value={prog.stilt ? "stilt" : "home"} options={[["home", "Home"], ["stilt", "Stilt parking"]]} onChange={(v) => setProg({ stilt: v === "stilt" })} />
          </div>
          <Slider label="Floors with homes" value={prog.storeys} min={1} max={4} step={1} unit="" onChange={(v) => setProg({ storeys: v })} mark={d.feas.envelope.maxFloors} markLabel={`Rules allow ${d.feas.envelope.maxFloors} counted floors here`} />
          <label className="flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
            <input type="checkbox" checked={prog.stairHead} onChange={(e) => setProg({ stairHead: e.target.checked })} /> Terrace with stair head room, tank and solar
          </label>
        </div>
      </Section>

      <Section kicker="Suggested by Prach" title="Layouts that fit the plot" right={<Wand2 size={16} className="text-[var(--p-muted)]" />}>
        <div className="space-y-2.5">
          {state.plans.map((p) => {
            const f = p.floors.find((x) => x.use === "home") ?? p.floors[0];
            const on = p.id === state.planId;
            const issues = on ? d.rooms.filter((r) => r.status === "fail").length : null;
            return (
              <button key={p.id} onClick={() => update((s) => (p.source === "suggested" ? { ...s, planId: p.id } : { ...s, planId: p.id }))} className={`p-card flex w-full gap-3 p-3 text-left transition hover:-translate-y-0.5 ${on ? "ring-2 ring-[var(--p-accent)]" : ""}`}>
                <div className="h-24 w-20 shrink-0 rounded-lg bg-[#f6f1e8] p-1">
                  <FloorSvg plan={p} floor={f} compact className="h-full w-full" />
                </div>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold">
                    {p.name}
                    {p.source !== "suggested" && <Pill tone="accent">{p.source === "cad" ? "CAD" : "Traced"}</Pill>}
                  </p>
                  <p className="mt-0.5 text-[12px] leading-snug text-[var(--p-muted)]">{p.summary}</p>
                  <p className="mt-1.5 font-mono text-[11px] text-[var(--p-ink)]">
                    {p.floors.length} levels · {sqft(builtUp(p))} built · {f.rooms.filter((r) => r.kind === "bedroom").length} bed/floor
                  </p>
                  {issues !== null && <p className={`mt-1 text-[11.5px] font-medium ${issues ? "text-[var(--p-fail)]" : "text-[var(--p-pass)]"}`}>{issues ? `${issues} room rule${issues > 1 ? "s" : ""} to fix` : "Every room meets the size rules"}</p>}
                </div>
              </button>
            );
          })}
        </div>
      </Section>

      <Section kicker="Already have a plan?" title="Upload the architect's drawing">
        <div className="grid grid-cols-2 gap-2">
          <button className="p-card flex flex-col items-start gap-1.5 p-3.5 text-left hover:-translate-y-0.5" onClick={() => setTrace(true)}>
            <FileImage size={18} className="text-[var(--p-accent)]" />
            <span className="text-[13px] font-semibold">Image or PDF</span>
            <span className="text-[11.5px] leading-snug text-[var(--p-muted)]">Set the scale, trace the rooms</span>
          </button>
          <button className="p-card flex flex-col items-start gap-1.5 p-3.5 text-left hover:-translate-y-0.5" onClick={() => dxfIn.current?.click()}>
            <FileUp size={18} className="text-[var(--p-accent)]" />
            <span className="text-[13px] font-semibold">CAD file (.dxf)</span>
            <span className="text-[11.5px] leading-snug text-[var(--p-muted)]">Rooms read automatically</span>
          </button>
        </div>
        <input
          ref={dxfIn}
          type="file"
          accept=".dxf"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const plan = await dxfToPlan(await f.text(), f.name.replace(/\.dxf$/i, ""));
              addPlan(plan);
              say(`Read ${plan.floors.reduce((s, x) => s + x.rooms.length, 0)} rooms on ${plan.floors.length} floors from ${f.name}`);
            } catch (err) {
              say((err as Error).message);
            }
          }}
        />
        <div className="flex flex-wrap gap-2">
          <button className="p-btn h-9 text-[12px]" onClick={() => download(`prach-${d.plan.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.dxf`, planToDxf(d.plan), "application/dxf")}>
            <Download size={14} /> This plan as DXF
          </button>
          <a className="p-btn h-9 text-[12px]" href="/samples/prach-sample-house.dxf" download>
            <Layers size={14} /> Sample DXF to try
          </a>
        </div>
      </Section>

      {custom && (
        <Section kicker="Place it" title="Where the building sits on the plot">
          <Slider label="Front setback (from road)" value={state.placement.front} min={0} max={Math.max(0.5, state.proposal.plotDepthM - d.plan.d)} step={0.05} onChange={(v) => placement(v, state.placement.left)} mark={d.feas.envelope.front} markLabel={`Rules need ${d.feas.envelope.front} m`} />
          <Slider label="Left side setback" value={state.placement.left} min={0} max={Math.max(0.5, state.proposal.plotWidthM - d.plan.w)} step={0.05} onChange={(v) => placement(state.placement.front, v)} mark={d.feas.envelope.side1} markLabel={`Rules need ${d.feas.envelope.side1} m`} />
          {(d.plan.w > state.proposal.plotWidthM || d.plan.d > state.proposal.plotDepthM) && <p className="text-[12px] font-medium text-[var(--p-fail)]">This plan is bigger than the plot ({d.plan.w.toFixed(1)} × {d.plan.d.toFixed(1)} m).</p>}
        </Section>
      )}

      <div className="p-card grid grid-cols-3 divide-x divide-[var(--p-line)] text-center">
        {d.plan.floors.map((f) => (
          <div key={f.level} className="px-2 py-2.5">
            <p className="text-[11px] text-[var(--p-muted)]">{f.label}</p>
            <p className="font-mono text-[13px] font-semibold">{f.use === "terrace" ? "Open" : sqft(floorArea(f))}</p>
          </div>
        )).slice(0, 3)}
      </div>

      {trace && (
        <TraceEditor
          onClose={() => setTrace(false)}
          onDone={(plan) => {
            setTrace(false);
            addPlan(plan);
            say(`Traced ${plan.floors.reduce((s, x) => s + x.rooms.length, 0)} rooms. Place the building on the plot below.`);
          }}
        />
      )}
    </>
  );
}
