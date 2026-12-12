"use client";

import { AiMark } from "@/components/AiMark";
import { Icon3D } from "@/components/Icon3D";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Combine, DoorOpen, MousePointer2, PanelTop, PencilLine, Scissors, Undo2, X } from "lucide-react";
import { Download, Layers, Sparkles } from "lucide-react";
import { autoDoors, builtUp, floorArea, KIND_LABEL, mergeRoom, moveWall, splitRoom, wallSpan, type Floor, type Plan, type Room, type RoomKind } from "@/lib/project/plan";
import { dxfToPlan, planToDxf } from "@/lib/project/dxf";
import { addRoom, fitRoomSize, swapRooms } from "@/lib/project/planEdit";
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
  // Editing is on from the start: click a room, drag a wall or type its size.
  const [edit, setEdit] = useState(true);
  const [draft, setDraft] = useState<Floor | null>(null);
  const [history, setHistory] = useState<Floor[]>([]);
  const [drag, setDrag] = useState<{ axis: "x" | "y"; v: number; s0: number; s1: number; start: number; base: Floor } | null>(null);
  // Dragging a whole room: it trades places with the room it is dropped on.
  const [move, setMove] = useState<{ x0: number; y0: number; dx: number; dy: number } | null>(null);
  // Tools: select (default), or place a door / window by clicking on any wall.
  const [tool, setTool] = useState<"select" | "door" | "window">("select");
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
    const t = window.setTimeout(() => setBefore(null), 25000);
    return () => window.clearTimeout(t);
  }, [before]);
  const beforeFloor = before ? (before.floors.find((x) => x.level === floor?.level && x.use !== "terrace") ?? before.floors.find((x) => x.use === "home") ?? before.floors[0]) : null;
  // What changed against the previous plan, room by room (matched by name, then by type and place).
  const changed = (() => {
    if (!beforeFloor || !floor) return undefined;
    const m = new Map<string, "new" | "moved" | "resized" | "renamed">();
    for (const r of floor.rooms) {
      if (r.kind === "terrace") continue;
      const same = beforeFloor.rooms.find((b) => b.name === r.name) ?? beforeFloor.rooms.find((b) => b.kind === r.kind && Math.abs(b.x - r.x) < 0.3 && Math.abs(b.y - r.y) < 0.3);
      if (!same) m.set(r.id, "new");
      else if (Math.abs(same.x - r.x) > 0.25 || Math.abs(same.y - r.y) > 0.25) m.set(r.id, "moved");
      else if (Math.abs(same.w - r.w) > 0.15 || Math.abs(same.d - r.d) > 0.15) m.set(r.id, "resized");
      else if (same.name !== r.name) m.set(r.id, "renamed");
    }
    return m;
  })();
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

  const [note, setNote] = useState("");
  const size = (w: number | undefined, dd: number | undefined) => {
    if (!floor || !sel) return;
    const f = fitRoomSize(floor, sel.id, w, dd, plan.w, plan.d);
    if (!f) return setNote("No room to change that: a neighbour is already at its 0.9 m minimum, or the wall is an outer wall.");
    setNote(f.exact ? "" : `Set to ${f.w.toFixed(2)} × ${f.d.toFixed(2)} m, the most the neighbouring rooms allow (each keeps at least 0.9 m).`);
    commit(f.floor);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setNote("");
    update((s) => editFloor(s, prev.level, prev));
  };
  // Edits made by the AI guide can be undone here too.
  useEffect(() => {
    const on = (e: Event) => setHistory((h) => [...h.slice(-19), (e as CustomEvent<Floor>).detail]);
    window.addEventListener("prach-plan-undo-point", on);
    return () => window.removeEventListener("prach-plan-undo-point", on);
  }, []);
  useEffect(() => {
    if (!edit) return;
    const on = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
      if (typing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      } else if (e.key === "Escape") setPicked(null);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  /** Put a door or window on the wall nearest the click (centred on it, clipped to that wall). */
  const place = (p: { x: number; y: number }) => {
    if (!floor || tool === "select") return;
    const L = tool === "door" ? 0.9 : 1.2;
    let best: { d: number; seg: { x1: number; y1: number; x2: number; y2: number } } | null = null;
    for (const r of floor.rooms) {
      const walls = [
        { h: true, c: r.y, a: r.x, b: r.x + r.w },
        { h: true, c: r.y + r.d, a: r.x, b: r.x + r.w },
        { h: false, c: r.x, a: r.y, b: r.y + r.d },
        { h: false, c: r.x + r.w, a: r.y, b: r.y + r.d },
      ];
      for (const w of walls) {
        if (w.b - w.a < L + 0.2) continue;
        const along = w.h ? p.x : p.y, across = w.h ? p.y : p.x;
        const t = Math.max(w.a + L / 2 + 0.1, Math.min(w.b - L / 2 - 0.1, along));
        const dist = Math.hypot(across - w.c, Math.max(0, Math.abs(along - t) - L / 2));
        if (!best || dist < best.d) best = { d: dist, seg: w.h ? { x1: t - L / 2, y1: w.c, x2: t + L / 2, y2: w.c } : { x1: w.c, y1: t - L / 2, x2: w.c, y2: t + L / 2 } };
      }
    }
    if (!best || best.d > 0.8) return setNote("Click closer to a wall.");
    const seg = { x1: +best.seg.x1.toFixed(2), y1: +best.seg.y1.toFixed(2), x2: +best.seg.x2.toFixed(2), y2: +best.seg.y2.toFixed(2) };
    setNote(tool === "door" ? "Door added." : "Window added.");
    commit(tool === "door" ? { ...floor, extraDoors: [...(floor.extraDoors ?? []), seg] } : { ...floor, windows: [...(floor.windows ?? []), seg] });
  };
  const placer =
    edit && floor && tool !== "select" ? (
      <rect key="placer" x={-1} y={-1} width={plan.w + 2} height={plan.d + 2} fill="transparent" style={{ cursor: "crosshair" }} onPointerDown={(e) => place(toPlan(e))} />
    ) : null;

  type Edge = { axis: "x" | "y"; v: number; x1: number; y1: number; x2: number; y2: number };
  const edges: Edge[] = sel
    ? [
        { axis: "x", v: sel.x, x1: sel.x, y1: sel.y, x2: sel.x, y2: sel.y + sel.d },
        { axis: "x", v: sel.x + sel.w, x1: sel.x + sel.w, y1: sel.y, x2: sel.x + sel.w, y2: sel.y + sel.d },
        { axis: "y", v: sel.y, x1: sel.x, y1: sel.y, x2: sel.x + sel.w, y2: sel.y },
        { axis: "y", v: sel.y + sel.d, x1: sel.x, y1: sel.y + sel.d, x2: sel.x + sel.w, y2: sel.y + sel.d },
      ]
    : [];
  const at = (x: number, y: number) => floor?.rooms.find((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.d) ?? null;
  const target = move && sel && floor ? at(sel.x + sel.w / 2 + move.dx, sel.y + sel.d / 2 + move.dy) : null;
  const dropOk = !!target && !!sel && target.id !== sel.id && target.kind !== "stair" && target.kind !== "terrace" && sel.kind !== "stair";
  const mover =
    edit && sel && floor && sel.kind !== "stair" && sel.kind !== "terrace" ? (
      <g key="mover">
        <rect
          x={sel.x + 0.25}
          y={plan.d - sel.y - sel.d + 0.25}
          width={Math.max(0, sel.w - 0.5)}
          height={Math.max(0, sel.d - 0.5)}
          fill="transparent"
          style={{ cursor: move ? "grabbing" : "grab" }}
          onPointerDown={(e) => {
            e.stopPropagation();
            (e.target as Element).setPointerCapture(e.pointerId);
            const p = toPlan(e);
            setMove({ x0: p.x, y0: p.y, dx: 0, dy: 0 });
          }}
          onPointerMove={(e) => {
            if (!move) return;
            const p = toPlan(e);
            setMove({ ...move, dx: p.x - move.x0, dy: p.y - move.y0 });
          }}
          onPointerUp={() => {
            const m = move;
            setMove(null);
            if (!m || Math.hypot(m.dx, m.dy) < 0.4 || !dropOk || !target) return;
            const f = swapRooms(floor, sel.id, target.id, plan.w);
            if (!f) return;
            commit(f);
            setNote(`Moved ${sel.name} to where ${target.name} was.`);
            const moved = f.rooms.find((r) => r.id === target.id);
            if (moved) setPicked({ room: moved, floor: f });
          }}
        />
        {move && Math.hypot(move.dx, move.dy) >= 0.4 && (
          <g pointerEvents="none">
            {target && target.id !== sel.id && (
              <rect x={target.x} y={plan.d - target.y - target.d} width={target.w} height={target.d} fill={dropOk ? "#e0734a" : "#9a948a"} opacity={0.22} />
            )}
            <rect x={sel.x + move.dx} y={plan.d - sel.y - sel.d - move.dy} width={sel.w} height={sel.d} fill="#fbf8f2" stroke="#e0734a" strokeWidth={0.12} strokeDasharray="0.3 0.2" opacity={0.85} />
            <text x={sel.x + move.dx + sel.w / 2} y={plan.d - sel.y - sel.d / 2 - move.dy} textAnchor="middle" fontSize={0.42} fontWeight={600} fill="#3d2e21">
              {sel.name}
            </text>
          </g>
        )}
      </g>
    ) : null;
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
        <div className="mx-3 mb-2 flex items-center gap-2 overflow-x-auto rounded-2xl bg-[#fbf8f2]/95 p-2 text-[12px] shadow-sm ring-1 ring-[var(--p-line)] [scrollbar-width:none] lg:flex-wrap lg:overflow-visible [&>*]:shrink-0">
          {sel ? (
            <>
              <input className="p-input p-sm" style={{ width: 150, minWidth: 0 }} value={sel.name} onChange={(e) => setRoom({ name: e.target.value })} aria-label="Room name" />
              <select className="p-input p-sm" style={{ width: 118, minWidth: 0 }} value={sel.kind} onChange={(e) => setRoom({ kind: e.target.value as RoomKind })} aria-label="Room type">
                {(Object.keys(KIND_LABEL) as RoomKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
              <span className="flex items-center gap-1" role="group" aria-label="Make this room a">
                {(["bedroom", "kitchen", "dining", "toilet", "pooja"] as RoomKind[])
                  .filter((k) => k !== sel.kind)
                  .slice(0, 4)
                  .map((k) => (
                    <button key={k} className="h-7 rounded-full border border-[var(--p-line)] bg-white px-2.5 text-[11.5px] font-medium hover:border-[var(--p-accent)] hover:text-[var(--p-accent)]" title={`Make ${sel.name} a ${KIND_LABEL[k]}`} onClick={() => setRoom({ kind: k, name: sel.name.replace(/^[A-Za-z ]+?(\s*\d*)$/, `${KIND_LABEL[k]}$1`) })}>
                      → {KIND_LABEL[k]}
                    </button>
                  ))}
              </span>
              <span className="flex items-center gap-1 font-mono text-[var(--p-muted)]">
                <SizeBox key={`w${sel.id}${sel.w}`} value={sel.w} label="Width in metres" onSet={(w) => size(w, undefined)} />×
                <SizeBox key={`d${sel.id}${sel.d}`} value={sel.d} label="Depth in metres" onSet={(dd) => size(undefined, dd)} />m · {sqft(sel.w * sel.d)}
              </span>
              <select
                className="p-input p-sm"
                style={{ width: 118, minWidth: 0 }}
                value=""
                aria-label="Swap with another room"
                onChange={(e) => {
                  const f = e.target.value && swapRooms(floor, sel.id, e.target.value, plan.w);
                  if (f) commit(f);
                }}
              >
                <option value="">Swap with…</option>
                {floor.rooms
                  .filter((r) => r.id !== sel.id && r.kind !== "terrace" && r.kind !== "stair")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
              <select
                className="p-input p-sm"
                style={{ width: 112, minWidth: 0 }}
                value=""
                aria-label="Add a room inside this one"
                title="Carve a new room out of this one"
                onChange={(e) => {
                  const k = e.target.value as RoomKind;
                  if (!k) return;
                  const a = addRoom(floor, sel.id, k, plan.w);
                  if (!a) return setNote(`${sel.name} is too small to take another room.`);
                  commit(a.floor);
                  setNote("");
                  const fresh = a.floor.rooms.find((r) => r.id === a.id);
                  if (fresh) setPicked({ room: fresh, floor: a.floor });
                }}
              >
                <option value="">+ Add room…</option>
                {(["bedroom", "toilet", "pooja", "utility", "kitchen", "dining", "foyer", "passage", "parking", "shop"] as RoomKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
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
            <span className="text-[var(--p-muted)]">Click a room to edit it: drag its orange walls, drag the room onto another to move it, type its size, add, rename, split or merge. Neighbours follow and the rule checks update live.</span>
          )}
          {note && <span className="text-[var(--p-fail)]">{note}</span>}
          <button
            className="p-btn ml-auto h-8 px-3 text-[12px]"
            disabled={!history.length}
            onClick={undo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={13} /> Undo
          </button>
        </div>
      )}
      <div className="relative min-h-0 flex-1 px-4 pb-4">
        {edit && floor && (
          <div data-coach="plan-tools" className="absolute left-5 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-1 rounded-2xl bg-[#fbf8f2]/95 p-1.5 shadow-[0_10px_30px_-12px_rgba(60,40,20,.35)] ring-1 ring-[var(--p-line)]">
            {([
              ["select", MousePointer2, "Select, drag walls, drag a room onto another to swap"],
              ["door", DoorOpen, "Add a door: click on any wall"],
              ["window", PanelTop, "Add a window: click on any wall"],
            ] as const).map(([k, Ic, tip]) => (
              <button key={k} title={tip} aria-label={tip} aria-pressed={tool === k} onClick={() => setTool(k)} className={`grid size-9 place-items-center rounded-xl transition ${tool === k ? "bg-[var(--p-ink)] text-white shadow" : "text-[var(--p-muted)] hover:bg-white hover:text-[var(--p-ink)]"}`}>
                <Ic size={17} />
              </button>
            ))}
            <span className="mx-1.5 my-0.5 h-px bg-[var(--p-line)]" />
            <button title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!history.length} onClick={undo} className="grid size-9 place-items-center rounded-xl text-[var(--p-muted)] hover:bg-white hover:text-[var(--p-ink)] disabled:opacity-30">
              <Undo2 size={17} />
            </button>
          </div>
        )}
        {before && beforeFloor && floor && (
          <div className="p-card absolute bottom-6 right-6 z-10 w-[40%] min-w-[200px] max-w-[340px] p-3 ring-2 ring-[var(--p-accent)]/30">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--p-muted)]">Before · the plan you had</span>
              <button onClick={() => setBefore(null)} aria-label="Hide the previous plan">
                <X size={13} className="text-[var(--p-faint)]" />
              </button>
            </div>
            <div className="rounded-lg bg-[#f6f1e8] p-1 opacity-80 grayscale-[35%]">
              <FloorSvg plan={before} floor={beforeFloor} compact className="h-44 w-full" />
            </div>
            <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--p-muted)]">
              {before.name} · {roomsOf(before)} rooms <ArrowRight size={11} /> <b className="text-[var(--p-ink)]">{plan.name} · {roomsOf(plan)} rooms</b>
            </p>
          </div>
        )}
        {before && (
          <span className="absolute left-6 top-1 z-10 rounded-full bg-[var(--p-accent)] px-2.5 py-0.5 text-[11px] font-bold text-white shadow">Redrawn · {changed?.size ?? 0} rooms changed, outlined in orange</span>
        )}
        {floor ? (
          <FloorSvg plan={plan} floor={floor} selected={sel?.id ?? null} bad={bad} changed={changed} onRoom={(r) => setPicked({ room: r, floor })} className="h-full w-full touch-none" overlay={
              <>
                {placer}
                {mover}
                {handles}
              </>
            } />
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
                    {p.source !== "suggested" && <Pill tone="accent">{p.source === "cad" ? "CAD" : p.source === "edited" ? "Edited" : "Traced"}</Pill>}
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
        <input name="want" className="h-9 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#a08b74]" placeholder="Tell the AI: make bedroom 1 bigger · swap kitchen and dining · 3 BHK" />
        <button className="h-9 rounded-xl bg-[var(--p-ink)] px-3 text-[12px] font-semibold text-white">Apply</button>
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

/** A size field: type a number, Enter or leave the field to apply. */
function SizeBox({ value, label, onSet }: { value: number; label: string; onSet: (v: number) => void }) {
  const [v, setV] = useState(value.toFixed(2));
  const apply = () => {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0.9 && Math.abs(n - value) >= 0.01) onSet(Math.round(n * 100) / 100);
    else setV(value.toFixed(2));
  };
  return (
    <input
      className="p-input p-sm text-center font-mono"
      style={{ width: 60, minWidth: 0 }}
      inputMode="decimal"
      aria-label={label}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
    />
  );
}
