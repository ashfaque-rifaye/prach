"use client";

import { AiMark } from "@/components/AiMark";
import { Icon3D } from "@/components/Icon3D";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Combine, PencilLine, Scissors, Undo2, X } from "lucide-react";
import { Download, Layers, Sparkles } from "lucide-react";
import { autoDoors, builtUp, floorArea, KIND_LABEL, mergeRoom, moveWall, splitRoom, wallSpan, type Floor, type Plan, type Room, type RoomKind } from "@/lib/project/plan";
import { dxfToPlan, planToDxf } from "@/lib/project/dxf";
import { editFloor, programToProposal, refreshPlans, type Derived, type ProjectState } from "@/lib/project/project";
import { setbacksForPlan } from "@/lib/project/rules";
import { download } from "@/lib/evidence";
import { FloorSvg, SiteSvg } from "../PlanSheet";
import { More, Pill, Section, Seg, Slider, sqft } from "../kit";
import { TraceEditor } from "../TraceEditor";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

export function PlanBoard({ state, d, origin, picked, setPicked, update }: { state: ProjectState; d: Derived; origin: { u: number; v: number }; picked: { room: Room; floor: Floor } | null; setPicked: (p: { room: Room; floor: Floor } | null) => void; update: Update }) {
  const plan = d.plan;
  const [sheet, setSheet] = useState<number | "site">(plan.floors.find((f) => f.use === "home")?.level ?? 0);
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState<Floor | null>(null);
  const [history, setHistory] = useState<Floor[]>([]);
  const [drag, setDrag] = useState<{ axis: "x" | "y"; v: number; s0: number; s1: number; start: number; base: Floor } | null>(null);
  const floor0 = sheet === "site" ? null : (plan.floors.find((f) => f.level === sheet) ?? plan.floors[0]);
  const floor = draft && floor0 && draft.level === floor0.level ? draft : floor0;
  const bad = new Set(d.rooms.filter((r) => r.status === "fail" && r.roomId).map((r) => r.roomId!));
  const sel = picked && floor ? (floor.rooms.find((r) => r.id === picked.room.id) ?? null) : null;

  // Before / after: when the brief or the chosen layout changes (e.g. Ask Prach redraws it),
  // keep the previous plan on screen next to the new one for a while.
  const sig = `${state.planId}|${JSON.stringify(state.program)}`;
  const [seen, setSeen] = useState<{ sig: string; plan: Plan }>({ sig, plan });
  const [before, setBefore] = useState<Plan | null>(null);
  if (seen.sig !== sig) {
    setBefore(seen.plan);
    setSeen({ sig, plan });
  }
  useEffect(() => {
    if (!before) return;
    const t = window.setTimeout(() => setBefore(null), 15000);
    return () => window.clearTimeout(t);
  }, [before]);
  const beforeFloor = before ? (before.floors.find((x) => x.level === floor?.level && x.use !== "terrace") ?? before.floors.find((x) => x.use === "home") ?? before.floors[0]) : null;
  const roomsOf = (p: Plan) => p.floors.filter((x) => x.use === "home").reduce((n, x) => n + x.rooms.length, 0);

  const toPlan = (e: React.PointerEvent<SVGElement>) => {
    const s = (e.currentTarget as SVGGraphicsElement).ownerSVGElement!;
    const pt = s.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(s.getScreenCTM()!.inverse());
    return { x: p.x, y: plan.d - p.y };
  };
  const commit = (f: Floor) => {
    if (!floor0) return;
    setHistory((h) => [...h.slice(-19), floor0]);
    update((s) => editFloor(s, f.level, f));
    setDraft(null);
  };
  const setRoom = (patch: Partial<Room>) => {
    if (!floor || !sel) return;
    const rooms = floor.rooms.map((r) => (r.id === sel.id ? { ...r, ...patch } : r));
    commit({ ...floor, rooms, doors: floor.use === "home" ? autoDoors(rooms, plan.w) : floor.doors });
  };

  type Edge = { axis: "x" | "y"; v: number; x1: number; y1: number; x2: number; y2: number };
  const edges: Edge[] = sel
    ? [
        { axis: "x", v: sel.x, x1: sel.x, y1: sel.y, x2: sel.x, y2: sel.y + sel.d },
        { axis: "x", v: sel.x + sel.w, x1: sel.x + sel.w, y1: sel.y, x2: sel.x + sel.w, y2: sel.y + sel.d },
        { axis: "y", v: sel.y, x1: sel.x, y1: sel.y, x2: sel.x + sel.w, y2: sel.y },
        { axis: "y", v: sel.y + sel.d, x1: sel.x, y1: sel.y + sel.d, x2: sel.x + sel.w, y2: sel.y + sel.d },
      ]
    : [];
  const handles =
    edit && sel && floor
      ? edges
          .filter((g) => g.v > 0.03 && (g.axis === "x" ? Math.abs(g.v - plan.w) : Math.abs(g.v - plan.d)) > 0.03)
          .map((g, i) => (
            <line
              key={i}
              x1={g.x1}
              y1={plan.d - g.y1}
              x2={g.x2}
              y2={plan.d - g.y2}
              stroke="#e0734a"
              strokeWidth={0.34}
              strokeLinecap="round"
              style={{ cursor: g.axis === "x" ? "ew-resize" : "ns-resize" }}
              onPointerDown={(e) => {
                e.stopPropagation();
                (e.target as Element).setPointerCapture(e.pointerId);
                const p = toPlan(e);
                const sp = wallSpan(floor, g.axis, g.v, sel);
                setDrag({ axis: g.axis, v: g.v, s0: sp.s0, s1: sp.s1, start: g.axis === "x" ? p.x : p.y, base: floor });
              }}
              onPointerMove={(e) => {
                const gd = drag;
                if (!gd) return;
                const p = toPlan(e);
                const delta = Math.round(((gd.axis === "x" ? p.x : p.y) - gd.start) / 0.05) * 0.05;
                const next = moveWall(gd.base, gd.axis, gd.v, gd.s0, gd.s1, delta, plan.w, plan.d);
                if (next) setDraft(next);
              }}
              onPointerUp={() => {
                const gd = drag;
                setDrag(null);
                if (gd && draft) commit(draft);
              }}
            />
          ))
      : null;

  return (
    <div className="paper-grid absolute inset-0 flex flex-col">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <Seg
          small
          value={sheet}
          options={[["site", "Site plan"], ...plan.floors.map((f) => [f.level, f.label] as [number, string])]}
          onChange={(v) => {
            setSheet(v);
            setDraft(null);
          }}
        />
        <button
          onClick={() => {
            setEdit((e) => !e);
            setDraft(null);
          }}
          disabled={sheet === "site"}
          className={`ml-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold text-white disabled:opacity-40 ${edit ? "bg-[var(--p-accent)]" : "bg-[var(--p-ink)]"}`}
        >
          <PencilLine size={13} /> {edit ? "Done editing" : "Edit this plan"}
        </button>
      </div>
      {edit && floor && (
        <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-[#fbf8f2]/95 p-2 text-[12px] shadow-sm ring-1 ring-[var(--p-line)]">
          {sel ? (
            <>
              <input className="p-input h-8 text-[12.5px]" style={{ width: 170 }} value={sel.name} onChange={(e) => setRoom({ name: e.target.value })} aria-label="Room name" />
              <select className="p-input h-8 text-[12.5px]" style={{ width: 130 }} value={sel.kind} onChange={(e) => setRoom({ kind: e.target.value as RoomKind })} aria-label="Room type">
                {(Object.keys(KIND_LABEL) as RoomKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
              <span className="font-mono text-[var(--p-muted)]">
                {sel.w.toFixed(2)} × {sel.d.toFixed(2)} m · {sqft(sel.w * sel.d)}
              </span>
              <button className="p-btn h-8 px-3 text-[12px]" onClick={() => commit(splitRoom(floor, sel.id, plan.w))}>
                <Scissors size={13} /> Split
              </button>
              <button
                className="p-btn h-8 px-3 text-[12px]"
                onClick={() => {
                  const m = mergeRoom(floor, sel.id, plan.w);
                  if (m) {
                    commit(m);
                    setPicked(null);
                  }
                }}
              >
                <Combine size={13} /> Merge
              </button>
            </>
          ) : (
            <span className="text-[var(--p-muted)]">Click a room, then drag its orange walls. Neighbouring rooms follow and the rule checks update as you drag.</span>
          )}
          <button
            className="p-btn ml-auto h-8 px-3 text-[12px]"
            disabled={!history.length}
            onClick={() => {
              const prev = history[history.length - 1];
              setHistory((h) => h.slice(0, -1));
              update((s) => editFloor(s, prev.level, prev));
            }}
          >
            <Undo2 size={13} /> Undo
          </button>
        </div>
      )}
      <div className="relative min-h-0 flex-1 px-4 pb-4">
        {before && beforeFloor && floor && (
          <div className="p-card absolute bottom-6 right-6 z-10 w-[30%] min-w-[170px] max-w-[240px] p-2.5">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--p-muted)]">Before</span>
              <button onClick={() => setBefore(null)} aria-label="Hide the previous plan">
                <X size={13} className="text-[var(--p-faint)]" />
              </button>
            </div>
            <div className="rounded-lg bg-[#f6f1e8] p-1 opacity-80 grayscale-[35%]">
              <FloorSvg plan={before} floor={beforeFloor} compact className="h-32 w-full" />
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--p-muted)]">
              {before.name} · {roomsOf(before)} rooms <ArrowRight size={11} /> <b className="text-[var(--p-ink)]">{plan.name} · {roomsOf(plan)} rooms</b>
            </p>
          </div>
        )}
        {before && (
          <span className="absolute left-6 top-1 z-10 rounded-full bg-[var(--p-accent)] px-2.5 py-0.5 text-[11px] font-bold text-white shadow">Redrawn</span>
        )}
        {floor ? (
          <FloorSvg plan={plan} floor={floor} selected={sel?.id ?? null} bad={bad} onRoom={(r) => setPicked({ room: r, floor })} className="h-full w-full touch-none" overlay={handles} />
        ) : (
          <SiteSvg p={state.proposal} planW={plan.w} planD={plan.d} origin={origin} roadName={state.road?.name} className="h-full w-full" />
        )}
        {picked && floor && !edit && picked.floor.level === floor.level && (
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
            <button className="mt-2 text-[11.5px] font-semibold text-[var(--p-accent-2)]" onClick={() => setEdit(true)}>
              Edit this room →
            </button>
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
      <Section kicker="Suggested by Prach" title="Pick a layout" right={<Icon3D name="plan" size={30} />}>
        {d.plan.notes.length > 0 && (
          <div className="space-y-1.5">
            {d.plan.notes.map((n) => (
              <p key={n} className="rounded-xl bg-[rgba(201,138,23,.12)] px-3 py-2 text-[12px] leading-snug text-[#8a5d0c]">
                {n}
              </p>
            ))}
          </div>
        )}
        <div className="space-y-2.5">
          {state.plans.map((p) => {
            const f = p.floors.find((x) => x.use === "home") ?? p.floors[0];
            const on = p.id === state.planId;
            const issues = on ? d.rooms.filter((r) => r.status === "fail").length + d.feas.checks.filter((c) => c.status === "fail").length : null;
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
                  {issues !== null && <p className={`mt-1 text-[11.5px] font-medium ${issues ? "text-[var(--p-fail)]" : "text-[var(--p-pass)]"}`}>{issues ? `${issues} rule${issues > 1 ? "s" : ""} to fix · one tap in step 6` : "Passes every automated rule"}</p>}
                </div>
              </button>
            );
          })}
        </div>
      </Section>

      <form
        className="flex items-center gap-2 rounded-2xl border border-[rgba(224,115,74,.35)] bg-gradient-to-br from-[#fff6ea] to-[#fbe9d6] p-2 pl-3"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget.elements.namedItem("want") as HTMLInputElement;
          if (!f.value.trim()) return;
          window.dispatchEvent(new CustomEvent("prach-ask-text", { detail: f.value }));
          f.value = "";
        }}
      >
        <AiMark label={null} size="xs" />
        <input name="want" className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#a08b74]" placeholder="Tell the AI: e.g. 3 BHK, pooja room, stilt parking" />
        <button className="h-9 rounded-xl bg-[var(--p-ink)] px-3 text-[12px] font-semibold text-white">Redraw</button>
      </form>

      <More icon={<Sparkles size={16} />} title="Change the brief" summary={`${prog.bhk} BHK · ${prog.unitsPerFloor === 2 ? "two flats" : "one home"} per floor · ${prog.storeys} floor${prog.storeys > 1 ? "s" : ""}${prog.stilt ? " · stilt parking" : ""}${prog.stairHead ? " · terrace" : ""}`}>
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
      </More>

      <div data-coach="upload" className="space-y-3">
      <More icon={<Layers size={16} />} title="Use the architect's drawing" summary="Image, PDF or CAD (.dxf) · AI reads the rooms">
        <div className="grid grid-cols-2 gap-2">
          <button className="p-card flex flex-col items-start gap-1.5 p-3.5 text-left hover:-translate-y-0.5" onClick={() => setTrace(true)}>
            <Icon3D name="upload" size={40} className="-my-1 -ml-1" />
            <span className="text-[13px] font-semibold">Image or PDF</span>
            <span className="text-[11.5px] leading-snug text-[var(--p-muted)]">AI reads the rooms, or trace them</span>
          </button>
          <button className="p-card flex flex-col items-start gap-1.5 p-3.5 text-left hover:-translate-y-0.5" onClick={() => dxfIn.current?.click()}>
            <Icon3D name="cad" size={40} className="-my-1 -ml-1" />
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
      </More>
      </div>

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
