"use client";

import { AiMark } from "@/components/AiMark";
import { useEffect, useRef, useState } from "react";
import { Check, Copy, FileImage, Loader2, Plus, Ruler, Sparkles, Square, Trash2, X } from "lucide-react";
import { autoDoors, KIND_LABEL, type Floor, type Plan, type Room, type RoomKind } from "@/lib/project/plan";

let roomSeq = 0;
/** Ids for rooms drawn by hand (unique within the page). */
const nextRoomId = () => `r${(++roomSeq).toString(36)}-${performance.now().toFixed(0)}`;
import { ROOM_FILL } from "./PlanSheet";

/**
 * Turn a photo, scan or PDF of a plan into rooms. Two clicks set the scale
 * against a known dimension; then drag a box over each room and name it.
 */

type Pt = { x: number; y: number };
interface TRoom {
  id: string;
  kind: RoomKind;
  name: string;
  a: Pt;
  b: Pt;
}
interface TFloor {
  label: string;
  rooms: TRoom[];
}

const KINDS: RoomKind[] = ["living", "dining", "kitchen", "bedroom", "toilet", "stair", "passage", "foyer", "parking", "courtyard", "utility", "pooja", "shop"];

async function pdfToImage(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 2 });
  const c = document.createElement("canvas");
  c.width = vp.width;
  c.height = vp.height;
  await page.render({ canvasContext: c.getContext("2d")!, viewport: vp, canvas: c } as never).promise;
  return c.toDataURL("image/png");
}

export function TraceEditor({ onClose, onDone }: { onClose: () => void; onDone: (p: Plan) => void }) {
  const [img, setImg] = useState<{ src: string; w: number; h: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tool, setTool] = useState<"scale" | "room">("scale");
  const [scalePts, setScalePts] = useState<Pt[]>([]);
  const [metres, setMetres] = useState(3);
  const [mPerPx, setMPerPx] = useState<number | null>(null);
  const [floors, setFloors] = useState<TFloor[]>([{ label: "Ground", rooms: [] }]);
  const [fi, setFi] = useState(0);
  const [drag, setDrag] = useState<{ a: Pt; b: Pt } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [kind, setKind] = useState<RoomKind>("living");
  const [ai, setAi] = useState<{ busy: boolean; msg: string | null; ok?: boolean }>({ busy: false, msg: null });
  const [aiOn, setAiOn] = useState(false);
  useEffect(() => {
    fetch("/api/ai/plan").then((r) => r.json()).then((j) => setAiOn(!!j.ai)).catch(() => setAiOn(false));
  }, []);
  const svg = useRef<SVGSVGElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);

  const load = async (f: File) => {
    setErr(null);
    try {
      const src = f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? await pdfToImage(f) : await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result));
        r.onerror = () => rej(new Error("Could not read the image"));
        r.readAsDataURL(f);
      });
      const im = new Image();
      im.onload = () => setImg({ src, w: im.naturalWidth, h: im.naturalHeight });
      im.src = src;
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  /** Gemini reads the sheet: outline, room boxes, overall size. The user checks and corrects. */
  const readWithAI = async () => {
    if (!img) return;
    setAi({ busy: true, msg: "Reading the drawing…" });
    try {
      const im = new Image();
      await new Promise((res, rej) => ((im.onload = res), (im.onerror = rej), (im.src = img.src)));
      const k = Math.min(1, 1600 / Math.max(img.w, img.h));
      const c = document.createElement("canvas");
      c.width = Math.round(img.w * k);
      c.height = Math.round(img.h * k);
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      const base64 = c.toDataURL("image/jpeg", 0.85).split(",")[1];
      const r = await fetch("/api/ai/plan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mediaType: "image/jpeg", base64 }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "The AI could not read this plan");
      type B = { x: number; y: number; w: number; h: number };
      const px = (b: B) => ({ a: { x: b.x * img.w, y: b.y * img.h }, b: { x: (b.x + b.w) * img.w, y: (b.y + b.h) * img.h } });
      const o = j.outline as B;
      // Scale: median of (written size / box size) over every room that has one; else the overall dimension over the outline.
      const ratios = (j.rooms as { box: B; size: [number, number] | null }[]).flatMap((x) => (x.size && x.box.w > 0.01 && x.box.h > 0.01 ? [x.size[0] / (x.box.w * img.w), x.size[1] / (x.box.h * img.h)] : [])).sort((p, q) => p - q);
      const median = ratios.length >= 4 ? ratios[Math.floor(ratios.length / 2)] : null;
      const scale = median ?? (j.width_m && o.w > 0 ? j.width_m / (o.w * img.w) : j.depth_m && o.h > 0 ? j.depth_m / (o.h * img.h) : null);
      const mpp = scale ?? mPerPx;
      const rooms: TRoom[] = (j.rooms as { name: string; kind: RoomKind; box: B; size: [number, number] | null }[])
        .filter((x) => x.box.w > 0.01 && x.box.h > 0.01)
        .map((x, i) => {
          const r = px(x.box);
          // A size written in the room beats the drawn box: keep the box's centre, use the written size.
          if (x.size && mpp) {
            const cx = (r.a.x + r.b.x) / 2, cy = (r.a.y + r.b.y) / 2, hw = x.size[0] / mpp / 2, hd = x.size[1] / mpp / 2;
            return { id: `ai${Date.now()}-${i}`, kind: x.kind, name: x.name || KIND_LABEL[x.kind], a: { x: cx - hw, y: cy - hd }, b: { x: cx + hw, y: cy + hd } };
          }
          return { id: `ai${Date.now()}-${i}`, kind: x.kind, name: x.name || KIND_LABEL[x.kind], ...r };
        });
      setFloor({ ...floor, rooms });
      if (scale) setMPerPx(scale);
      setTool(scale || mPerPx ? "room" : "scale");
      setAi({ busy: false, ok: true, msg: `${rooms.length} rooms found by ${j.model === "gemini-2.5-flash" ? "Gemini 2.5 Flash" : "Gemini 3.1 Flash-Lite"}${median ? ", scale from the room sizes written on it" : scale ? `, scale from the ${(j.width_m ?? j.depth_m).toFixed(2)} m dimension` : ". No dimension found: set the scale in step 1"}. Check each box before building.` });
    } catch (e) {
      setAi({ busy: false, ok: false, msg: (e as Error).message });
    }
  };

  const toPt = (e: React.PointerEvent): Pt => {
    const s = svg.current!;
    const pt = s.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(s.getScreenCTM()!.inverse());
    return { x: p.x, y: p.y };
  };

  const floor = floors[fi];
  const setFloor = (f: TFloor) => setFloors((all) => all.map((x, i) => (i === fi ? f : x)));
  const selRoom = floor.rooms.find((r) => r.id === sel) ?? null;
  const count = new Map<RoomKind, number>();

  const finish = () => {
    if (!mPerPx) return;
    const all = floors.flatMap((f) => f.rooms);
    if (!all.length) return;
    const x0 = Math.min(...all.map((r) => Math.min(r.a.x, r.b.x)));
    const y1 = Math.max(...all.map((r) => Math.max(r.a.y, r.b.y)));
    const outFloors: Floor[] = floors
      .filter((f) => f.rooms.length)
      .map((f, level) => {
        const rooms: Room[] = f.rooms.map((r, j) => {
          const minx = Math.min(r.a.x, r.b.x),
            maxx = Math.max(r.a.x, r.b.x),
            miny = Math.min(r.a.y, r.b.y),
            maxy = Math.max(r.a.y, r.b.y);
          return { id: `tr-${level}-${j}`, name: r.name, kind: r.kind, x: +((minx - x0) * mPerPx).toFixed(2), y: +((y1 - maxy) * mPerPx).toFixed(2), w: +((maxx - minx) * mPerPx).toFixed(2), d: +((maxy - miny) * mPerPx).toFixed(2) };
        });
        // snap edges that are within 15 cm of each other
        const xs = [...new Set(rooms.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
        const ys = [...new Set(rooms.flatMap((r) => [r.y, r.y + r.d]))].sort((a, b) => a - b);
        const snap = (v: number, list: number[]) => list.find((u) => Math.abs(u - v) < 0.15) ?? v;
        for (const r of rooms) {
          const xa = snap(r.x, xs),
            xb = snap(r.x + r.w, xs),
            ya = snap(r.y, ys),
            yb = snap(r.y + r.d, ys);
          r.x = +xa.toFixed(2);
          r.w = +(xb - xa).toFixed(2);
          r.y = +ya.toFixed(2);
          r.d = +(yb - ya).toFixed(2);
        }
        const parking = rooms.filter((r) => r.kind === "parking").length > rooms.length / 3;
        return { level, label: f.label, use: parking ? "parking" : "home", rooms, doors: [] } as Floor;
      });
    const W = Math.max(...outFloors.flatMap((f) => f.rooms.map((r) => r.x + r.w)));
    const D = Math.max(...outFloors.flatMap((f) => f.rooms.map((r) => r.y + r.d)));
    for (const f of outFloors) if (f.use === "home") f.doors = autoDoors(f.rooms, W);
    onDone({ id: `traced-${Date.now()}`, name: "Your traced plan", summary: `${outFloors.length} floor${outFloors.length > 1 ? "s" : ""} traced from your drawing`, source: "traced", w: +W.toFixed(2), d: +D.toFixed(2), floors: outFloors, notes: [] });
  };

  return (
    <div className="proj fixed inset-0 z-[60] flex flex-col bg-[#efe9df]">
      <header className="flex h-14 items-center gap-3 border-b border-[var(--p-line)] px-4">
        <FileImage size={18} className="text-[var(--p-accent)]" />
        <p className="font-semibold">Trace your plan</p>
        <div className="ml-4 flex gap-1 rounded-full bg-[var(--p-sunk)] p-1">
          <button onClick={() => setTool("scale")} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ${tool === "scale" ? "bg-white shadow-sm" : "text-[var(--p-muted)]"}`}>
            <Ruler size={14} /> 1 · Scale
          </button>
          <button onClick={() => mPerPx && setTool("room")} disabled={!mPerPx} className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium disabled:opacity-40 ${tool === "room" ? "bg-white shadow-sm" : "text-[var(--p-muted)]"}`}>
            <Square size={14} /> 2 · Rooms
          </button>
        </div>
        <button onClick={onClose} className="p-btn ml-auto h-9">
          <X size={15} /> Cancel
        </button>
        <button onClick={finish} disabled={!mPerPx || !floors.some((f) => f.rooms.length)} className="p-btn p-btn-accent h-9">
          <Check size={15} /> Build 3D from this
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className="paper-grid relative min-w-0 flex-1 overflow-auto">
          {!img ? (
            <div className="grid h-full place-items-center p-6">
              <button onClick={() => fileIn.current?.click()} className="p-card flex flex-col items-center gap-2 px-10 py-12 text-center">
                <FileImage size={30} className="text-[var(--p-accent)]" />
                <span className="text-[15px] font-semibold">Choose a plan image or PDF</span>
                <span className="text-[12.5px] text-[var(--p-muted)]">A photo of the paper plan works. Stays on this device.</span>
              </button>
              {err && <p className="mt-3 text-[13px] text-[var(--p-fail)]">{err}</p>}
            </div>
          ) : (
            <svg
              ref={svg}
              viewBox={`0 0 ${img.w} ${img.h}`}
              className="mx-auto h-full max-h-full w-full touch-none select-none"
              onPointerDown={(e) => {
                const p = toPt(e);
                if (tool === "scale") {
                  setScalePts((s) => (s.length >= 2 ? [p] : [...s, p]));
                } else {
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                  setDrag({ a: p, b: p });
                }
              }}
              onPointerMove={(e) => drag && setDrag({ ...drag, b: toPt(e) })}
              onPointerUp={() => {
                if (!drag) return;
                const big = Math.abs(drag.a.x - drag.b.x) > 8 && Math.abs(drag.a.y - drag.b.y) > 8;
                if (big) {
                  const n = floor.rooms.filter((r) => r.kind === kind).length + 1;
                  const id = nextRoomId();
                  setFloor({ ...floor, rooms: [...floor.rooms, { id, kind, name: kind === "bedroom" ? `Bedroom ${n}` : n > 1 ? `${KIND_LABEL[kind]} ${n}` : KIND_LABEL[kind], a: drag.a, b: drag.b }] });
                  setSel(id);
                }
                setDrag(null);
              }}
            >
              <image href={img.src} width={img.w} height={img.h} opacity={0.9} />
              {floor.rooms.map((r) => {
                count.set(r.kind, (count.get(r.kind) ?? 0) + 1);
                return (
                  <g key={r.id} onPointerDown={(e) => tool === "room" && e.altKey && (e.stopPropagation(), setSel(r.id))}>
                    <rect x={Math.min(r.a.x, r.b.x)} y={Math.min(r.a.y, r.b.y)} width={Math.abs(r.a.x - r.b.x)} height={Math.abs(r.a.y - r.b.y)} fill={ROOM_FILL[r.kind]} fillOpacity={0.55} stroke={sel === r.id ? "#e0734a" : "#1b1a17"} strokeWidth={Math.max(2, img.w / 500)} />
                    <text x={(r.a.x + r.b.x) / 2} y={(r.a.y + r.b.y) / 2} textAnchor="middle" fontSize={img.w / 60} fontWeight={700} fill="#1b1a17">
                      {r.name}
                      {mPerPx ? ` · ${(Math.abs(r.a.x - r.b.x) * mPerPx).toFixed(2)}×${(Math.abs(r.a.y - r.b.y) * mPerPx).toFixed(2)}` : ""}
                    </text>
                  </g>
                );
              })}
              {drag && <rect x={Math.min(drag.a.x, drag.b.x)} y={Math.min(drag.a.y, drag.b.y)} width={Math.abs(drag.a.x - drag.b.x)} height={Math.abs(drag.a.y - drag.b.y)} fill="#e0734a" fillOpacity={0.2} stroke="#e0734a" strokeWidth={img.w / 400} strokeDasharray="8 6" />}
              {scalePts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={img.w / 120} fill="#e0734a" stroke="#fff" strokeWidth={img.w / 500} />
              ))}
              {scalePts.length === 2 && <line x1={scalePts[0].x} y1={scalePts[0].y} x2={scalePts[1].x} y2={scalePts[1].y} stroke="#e0734a" strokeWidth={img.w / 300} />}
            </svg>
          )}
          <input ref={fileIn} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} />
        </div>
        <aside className="p-scroll w-[320px] shrink-0 space-y-5 overflow-y-auto border-l border-[var(--p-line)] bg-[#f6f1e8] p-4">
          {img && aiOn && (
            <div className="space-y-2 rounded-2xl border border-[var(--p-line)] bg-white/70 p-3">
              <button onClick={readWithAI} disabled={ai.busy} className="p-btn p-btn-accent w-full justify-center">
                {ai.busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Read it with AI <AiMark label={null} size="xs" />
              </button>
              <p className={`text-[11.5px] leading-snug ${ai.ok === false ? "text-[var(--p-fail)]" : "text-[var(--p-muted)]"}`}>{ai.msg ?? "Finds the rooms and the scale for you. You check and fix them."}</p>
            </div>
          )}
          {tool === "scale" ? (
            <div className="space-y-3">
              <p className="p-kicker">Step 1</p>
              <p className="text-[14px] font-semibold">Click both ends of a dimension you know</p>
              <p className="text-[12.5px] text-[var(--p-muted)]">For example the plot frontage written on the drawing.</p>
              <label className="block text-[12px] text-[var(--p-muted)]">
                Its real length (m)
                <input className="p-input mt-1 font-mono" type="number" step="0.01" value={metres} onChange={(e) => setMetres(+e.target.value)} />
              </label>
              <button
                className="p-btn p-btn-primary w-full justify-center"
                disabled={scalePts.length !== 2 || metres <= 0}
                onClick={() => {
                  const px = Math.hypot(scalePts[1].x - scalePts[0].x, scalePts[1].y - scalePts[0].y);
                  setMPerPx(metres / px);
                  setTool("room");
                }}
              >
                Set scale
              </button>
              {mPerPx && <p className="text-[12px] text-[var(--p-pass)]">Scale set: 1 px = {(mPerPx * 100).toFixed(2)} cm</p>}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="p-kicker">Step 2</p>
              <p className="text-[14px] font-semibold">Pick a room type, then drag a box over the room</p>
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map((k) => (
                  <button key={k} onClick={() => setKind(k)} className={`h-7 rounded-full px-2.5 text-[11.5px] font-medium ${kind === k ? "bg-[var(--p-ink)] text-white" : "bg-[var(--p-sunk)]"}`}>
                    {KIND_LABEL[k]}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              {floors.map((f, i) => (
                <button key={i} onClick={() => setFi(i)} className={`h-8 rounded-full px-3 text-[12px] font-medium ${i === fi ? "bg-[var(--p-ink)] text-white" : "bg-[var(--p-sunk)]"}`}>
                  {f.label}
                </button>
              ))}
              <button title="Add a floor" onClick={() => (setFloors((a) => [...a, { label: `Floor ${a.length}`, rooms: [] }]), setFi(floors.length))} className="grid h-8 w-8 place-items-center rounded-full bg-[var(--p-sunk)]">
                <Plus size={14} />
              </button>
              <button title="Copy this floor as the next floor" onClick={() => (setFloors((a) => [...a, { label: `Floor ${a.length}`, rooms: floor.rooms.map((r) => ({ ...r, id: `${r.id}-c${a.length}` })) }]), setFi(floors.length))} className="grid h-8 w-8 place-items-center rounded-full bg-[var(--p-sunk)]">
                <Copy size={14} />
              </button>
            </div>
            <ul className="space-y-1">
              {floor.rooms.map((r) => (
                <li key={r.id} className={`flex items-center gap-2 rounded-xl px-2 py-1.5 ${sel === r.id ? "bg-white" : ""}`} onClick={() => setSel(r.id)}>
                  <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: ROOM_FILL[r.kind] }} />
                  <input value={r.name} onChange={(e) => setFloor({ ...floor, rooms: floor.rooms.map((x) => (x.id === r.id ? { ...x, name: e.target.value } : x)) })} className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none" />
                  <button onClick={() => setFloor({ ...floor, rooms: floor.rooms.filter((x) => x.id !== r.id) })} aria-label="Remove">
                    <Trash2 size={13} className="text-[var(--p-faint)]" />
                  </button>
                </li>
              ))}
            </ul>
            {selRoom && <p className="text-[11px] text-[var(--p-faint)]">Rename a room by typing in the list.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
