"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Box, Camera, Compass, Download, Eye, Footprints, ImageIcon, Pause, Play, Plane, Rotate3d, ScanEye, Sun, Sunrise, Tag, Wrench, X } from "lucide-react";
import type { Floor, Room } from "@/lib/project/plan";
import { fixRoom, type Derived, type ProjectState } from "@/lib/project/project";
import { More, Pill, Section, Seg, Stat, StatusDot, sqft } from "../kit";
import { useMedia } from "@/lib/media";
import type { TwinHandle } from "../TwinCanvas";
import type { HoverInfo, ViewName } from "../twin";
import type { ViewState } from "../Project";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

/** Room types that share a photo. */
const PHOTO_KIND: Partial<Record<string, string>> = { passage: "foyer", shop: "living", utility: "kitchen" };
type SetView = (fn: (v: ViewState) => ViewState) => void;

const VIEWS: [ViewName, string][] = [
  ["aerial", "3/4"],
  ["top", "Top"],
  ["front", "Front"],
  ["rear", "Back"],
  ["left", "Left"],
  ["right", "Right"],
  ["street", "Street"],
];

export function TwinToolbar({ state, d, view, setView, twin, progressText }: { state: ProjectState; d: Derived; view: ViewState; setView: SetView; twin: RefObject<TwinHandle | null>; progressText: string }) {
  const [playing, setPlaying] = useState(false);
  const total = twin.current?.totalMonths() ?? 2 + d.plan.floors.length * 1.3 + 2.6;
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    timer.current = window.setInterval(() => {
      // A day at home: sunrise to street lights in about eight seconds.
      setView((v) => {
        const h = (v.hour >= 19.9 ? 6.5 : v.hour) + 0.1;
        if (h >= 20) {
          setPlaying(false);
          return { ...v, hour: 20 };
        }
        return { ...v, hour: h };
      });
    }, 60);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [playing, setView]);
  const [look, setLook] = useState<"front" | "rear" | "terrace" | null>(null);
  const goLook = (n: typeof look) => {
    setLook(n);
    if (n) setView((v) => ({ ...v, focus: "all", progress: null }));
    window.setTimeout(() => twin.current?.outlook(n), 30);
  };
  const h = view.hour;
  const moment = h < 7.2 ? "Sunrise" : h < 10.5 ? "Morning sun" : h < 13.5 ? "Midday" : h < 16.5 ? "Afternoon" : h < 18 ? "Sunset" : "Evening lights";

  const floors = d.plan.floors;
  return (
    <>
      {/* floors */}
      <div className="no-scrollbar absolute left-2 top-12 flex max-w-[calc(100%-16px)] gap-1 overflow-x-auto rounded-2xl bg-[#fbf8f2]/92 p-1 shadow-lg backdrop-blur lg:left-3 lg:top-3 lg:flex-col lg:p-1.5">
        <p className="hidden px-2 pb-0.5 pt-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[var(--p-muted)] lg:block">Floors</p>
        {[...floors].reverse().map((f) => (
          <button key={f.level} onClick={() => setView((v) => ({ ...v, focus: f.level, progress: null }))} className={`h-8 shrink-0 rounded-xl px-3 text-left text-[12px] font-medium ${view.focus === f.level ? "bg-[var(--p-ink)] text-white" : "hover:bg-[var(--p-sunk)]"}`}>
            {f.label}
          </button>
        ))}
        <button onClick={() => setView((v) => ({ ...v, focus: "all" }))} className={`h-8 shrink-0 rounded-xl px-3 text-left text-[12px] font-medium ${view.focus === "all" ? "bg-[var(--p-ink)] text-white" : "hover:bg-[var(--p-sunk)]"}`}>
          Whole building
        </button>
        <p className="hidden px-2 pb-0.5 pt-2 text-[10px] font-semibold uppercase tracking-[.12em] text-[var(--p-muted)] lg:block">Street</p>
        <div className="order-first flex shrink-0 gap-1 border-r border-[var(--p-line)] pr-1 lg:order-none lg:gap-0.5 lg:border-0 lg:pr-0">
          {(
            [
              ["real", "Real"],
              ["clay", "Clay"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setView((v) => ({ ...v, look: k }))} title={k === "real" ? "Real street: satellite ground, traffic and shops; rest the camera for a path-traced photo" : "Clean clay model"} className={`h-8 flex-1 shrink-0 rounded-xl px-3 text-[12px] font-medium ${(view.look ?? "real") === k ? "bg-[var(--p-accent)] text-white" : "hover:bg-[var(--p-sunk)]"}`}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {/* views */}
      <div className="no-scrollbar absolute left-2 right-2 top-2 flex gap-1 overflow-x-auto rounded-full bg-[#fbf8f2]/92 p-1 shadow-lg backdrop-blur lg:left-auto lg:right-3 lg:top-3 lg:max-w-[calc(100%-170px)]">
        {VIEWS.map(([v, l]) => (
          <button key={v} onClick={() => twin.current?.view(v)} className="h-8 shrink-0 rounded-full px-3 text-[12px] font-medium hover:bg-[var(--p-sunk)]">
            {l}
          </button>
        ))}
        <button onClick={() => twin.current?.flyIn()} className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--p-accent)] px-3 text-[12px] font-semibold text-white">
          <Plane size={13} /> Fly in
        </button>
        <button onClick={() => { setLook(null); setView((v) => ({ ...v, focus: "all", progress: null })); window.setTimeout(() => twin.current?.spin360("orbit", { dur: 16 }), 30); }} title="Circle the house and its street, all the way round" className="flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--p-ink)] px-3 text-[12px] font-semibold text-white">
          <Rotate3d size={13} /> 360°
        </button>
        <button onClick={() => setView((v) => ({ ...v, vastu: !v.vastu }))} title="Vastu check: the plan on the eight zones, turned to true north" className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold ${view.vastu ? "bg-[#2a9d8f] text-white" : "hover:bg-[var(--p-sunk)]"}`}>
          <Compass size={13} /> Vastu
        </button>
      </div>
      {/* bottom: cutaway, sun, 4D */}
      <div className="absolute inset-x-2 bottom-5 flex flex-wrap items-center gap-1.5 rounded-2xl bg-[#fbf8f2]/92 p-1.5 shadow-lg backdrop-blur sm:inset-x-3 sm:bottom-6 sm:gap-2 sm:p-2">
        <button onClick={() => setView((v) => ({ ...v, labels: !v.labels }))} className={`flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-medium ${view.labels ? "bg-[var(--p-ink)] text-white" : "bg-[var(--p-sunk)]"}`} title="Room names and sizes">
          <Tag size={13} /> Labels
        </button>
        <label className="hidden items-center gap-2 rounded-full bg-[var(--p-sunk)] px-3 py-1 text-[12px] sm:flex" title="Lower the walls of the open floor">
          <Eye size={13} /> Walls
          <input type="range" min={0.15} max={1} step={0.05} value={view.cutaway} onChange={(e) => setView((v) => ({ ...v, cutaway: +e.target.value }))} className="p-range w-20" />
        </label>
        <label className="hidden items-center gap-2 rounded-full bg-[var(--p-sunk)] px-3 py-1 text-[12px] sm:flex" title="Sun on 21 December">
          <Sun size={13} className="text-[var(--p-review)]" />
          <input type="range" min={6.5} max={20} step={0.25} value={view.hour} onChange={(e) => setView((v) => ({ ...v, hour: +e.target.value }))} className="p-range w-24" />
          <span className="w-11 font-mono">
            {Math.floor(view.hour)}:{String(Math.round((view.hour % 1) * 60)).padStart(2, "0")}
          </span>
        </label>
        <div data-coach="daylife" className="flex min-w-[200px] flex-1 items-center gap-1.5 rounded-full bg-[var(--p-sunk)] px-2 py-1 text-[12px]">
          <button onClick={() => setPlaying((p) => !p)} className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--p-ink)] text-white" title="Play a day at home">
            {playing ? <Pause size={12} /> : <Play size={12} />}
          </button>
          <span className="hidden shrink-0 font-medium sm:inline">View from home</span>
          {(
            [
              ["front", "Window"],
              ["rear", "Back"],
              ["terrace", "Terrace"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => goLook(look === k ? null : k)} className={`h-7 shrink-0 rounded-full px-2.5 text-[11.5px] font-medium ${look === k ? "bg-[var(--p-accent)] text-white" : "bg-white/70 hover:bg-white"}`}>
              {l}
            </button>
          ))}
          {look && (
            <button onClick={() => twin.current?.spin360("look", { dur: 14 })} title="Turn on the spot and look all the way round" className="flex h-7 shrink-0 items-center gap-1 rounded-full bg-[var(--p-ink)] px-2.5 text-[11.5px] font-medium text-white">
              <ScanEye size={12} /> Look 360°
            </button>
          )}
          <span className="ml-auto w-[112px] truncate text-right text-[11.5px]">
            <Sunrise size={12} className="mr-1 inline text-[var(--p-review)]" />
            {moment} · {Math.floor(h)}:{String(Math.round((h % 1) * 60)).padStart(2, "0")}
          </span>
        </div>
      </div>
      <span className="sr-only">{state.address}</span>
    </>
  );
}

export function RoomHover({ hover, d }: { hover: HoverInfo; d: Derived }) {
  const r = hover.room;
  const checks = d.rooms.filter((x) => x.roomId === r.id && x.floor === hover.floor.level);
  const bad = checks.filter((c) => c.status !== "pass");
  return (
    <div className="pointer-events-none absolute z-10 w-56 rounded-2xl bg-[#fbf8f2] p-3 text-[12px] shadow-xl ring-1 ring-[var(--p-line)]" style={{ left: Math.min(hover.screen.x + 16, 9999), top: hover.screen.y + 16 }}>
      <p className="text-[10px] font-semibold uppercase tracking-[.12em] text-[var(--p-accent)]">{hover.floor.label}</p>
      <p className="text-[14px] font-semibold">{r.name}</p>
      <p className="font-mono text-[var(--p-muted)]">
        {r.w.toFixed(2)} × {r.d.toFixed(2)} m · {sqft(r.w * r.d)}
      </p>
      {checks.length > 0 && <p className={`mt-1.5 font-medium ${bad.length ? "text-[var(--p-fail)]" : "text-[var(--p-pass)]"}`}>{bad.length ? bad.map((b) => b.title.split(": ")[1]).join(" · ") + " — click to fix" : "Meets the room rules"}</p>}
      <p className="mt-1 text-[11px] text-[var(--p-faint)]">Click to open · walk in</p>
    </div>
  );
}

export function TwinPanel({ state, d, view, setView, twin, picked, setPicked, update }: { state: ProjectState; d: Derived; view: ViewState; setView: SetView; twin: RefObject<TwinHandle | null>; picked: { room: Room; floor: Floor } | null; setPicked: (p: { room: Room; floor: Floor } | null) => void; update: Update }) {
  const f = d.feas;
  const [photo, setPhoto] = useState<string | null>(null);
  const fails = d.rooms.filter((r) => r.status === "fail").length + f.checks.filter((c) => c.status === "fail").length;
  const room = picked ? d.plan.floors.find((x) => x.level === picked.floor.level)?.rooms.find((r) => r.id === picked.room.id) ?? null : null;
  const checks = room ? d.rooms.filter((x) => x.roomId === room.id && x.floor === picked!.floor.level) : [];
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Height" value={`${f.heightM.toFixed(2)} m`} sub={`limit ${f.envelope.maxHeightM} m`} tone={f.heightM > f.envelope.maxHeightM ? "fail" : undefined} />
        <Stat label="Built-up" value={sqft(f.builtUpM2)} sub={`${state.region === "indore" ? "FAR" : "FSI"} ${f.fsi.toFixed(2)}`} />
        <Stat label="Floors" value={d.plan.floors.filter((x) => x.use !== "terrace").length} sub={d.plan.floors.map((x) => x.label).join(" · ")} />
        <Stat label="Issues" value={fails} sub={fails ? "see Rule check" : "none failing"} tone={fails ? "fail" : "pass"} />
      </div>

      {room && picked ? (
        <div className="p-card overflow-hidden">
          <div className="flex items-start justify-between gap-2 p-4">
            <div>
              <p className="p-kicker">{picked.floor.label}</p>
              <p className="text-[18px] font-semibold tracking-tight">{room.name}</p>
              <p className="font-mono text-[12.5px] text-[var(--p-muted)]">
                {room.w.toFixed(2)} × {room.d.toFixed(2)} m · {sqft(room.w * room.d)} · {(room.w * room.d).toFixed(1)} sq m
              </p>
            </div>
            <button onClick={() => setPicked(null)} aria-label="Close">
              <X size={16} className="text-[var(--p-faint)]" />
            </button>
          </div>
          <ul className="space-y-2 border-t border-[var(--p-line)] px-4 py-3">
            {checks.length === 0 && <li className="text-[12.5px] text-[var(--p-muted)]">No size rule applies to this space.</li>}
            {checks.map((c) => (
              <li key={c.id} className="flex items-start gap-2 text-[12.5px]">
                <StatusDot s={c.status} />
                <span>
                  <b>{c.title.split(": ")[1]}</b> — {c.proposed}
                  <span className="block text-[11.5px] text-[var(--p-muted)]">Needs {c.required}</span>
                  {c.fix && <span className="block text-[11.5px] text-[var(--p-accent-2)]">{c.fix}</span>}
                </span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 border-t border-[var(--p-line)] p-3">
            <button className="p-btn h-9 text-[12.5px]" onClick={() => twin.current?.dive(picked.floor.level, room.id)}>
              <Footprints size={14} /> Walk in
            </button>
            <button className="p-btn h-9 text-[12.5px]" onClick={() => setPhoto(`/media/rooms/${PHOTO_KIND[room.kind] ?? room.kind}.jpg`)}>
              <ImageIcon size={14} /> Photoreal
            </button>
            {checks.some((c) => c.grow) && (
              <button
                className="p-btn p-btn-accent h-9 text-[12.5px]"
                onClick={() => {
                  const g = checks.find((c) => c.grow)!.grow!;
                  update((s) => fixRoom(s, picked.floor.level, room.id, g) ?? s);
                }}
              >
                <Wrench size={14} /> Fix this room
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="p-card flex items-start gap-3 p-4 text-[12.5px] leading-snug">
          <Footprints size={16} className="mt-0.5 shrink-0 text-[var(--p-accent)]" />
          <p>
            <b>Tap any room in the 3D view</b> for its size and rule check, then walk in.
            <span className="block text-[var(--p-muted)]">Floors on the left lift the roof off · View from home stands you at a window or on the terrace · ▶ plays a day, sunrise to street lights.</span>
          </p>
        </div>
      )}

      <StreetViews twin={twin} placeId={state.placeId} planKey={`${state.planId}|${JSON.stringify(state.program)}|${d.plan.floors.map((x) => x.rooms.length).join(",")}|${state.proposal.floorHeightM}`} />

      {state.placeId && <PhotoReal id={state.placeId} />}

      <More icon={<Box size={16} />} title="Area by floor and exports" summary={`${d.plan.floors.length} levels · save an image · open in Autodesk or Blender (.glb)`}>
        <div className="p-card divide-y divide-[var(--p-line)]">
          {d.plan.floors.map((fl) => (
            <button key={fl.level} onClick={() => setView((v) => ({ ...v, focus: fl.level, progress: null }))} className={`flex w-full items-center justify-between px-4 py-2.5 text-left text-[13px] ${view.focus === fl.level ? "bg-white" : ""}`}>
              <span className="font-medium">{fl.label}</span>
              <span className="text-[var(--p-muted)]">{fl.rooms.filter((r) => r.kind === "bedroom").length ? `${fl.rooms.filter((r) => r.kind === "bedroom").length} bed · ` : ""}{fl.use === "terrace" ? "terrace" : sqft(fl.rooms.filter((r) => r.kind !== "terrace").reduce((s, r) => s + r.w * r.d, 0))}</span>
            </button>
          ))}
        </div>

      <button
        className="p-btn w-full justify-center"
        onClick={() => {
          const url = twin.current?.snapshot();
          if (!url) return;
          const a = document.createElement("a");
          a.href = url;
          a.download = `prach-3d-${state.placeId ?? "project"}.png`;
          a.click();
        }}
      >
        <Camera size={15} /> Save this view as an image
      </button>
      <ExportModel twin={twin} name={state.placeId ?? "project"} />
      </More>

      {photo && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" onClick={() => setPhoto(null)}>
          <div className="p-card max-w-3xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo}
              alt={`Photoreal render of a ${room?.kind ?? "room"}`}
              className="max-h-[70vh] w-full object-cover"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = "none";
                const n = (e.target as HTMLImageElement).nextElementSibling as HTMLElement | null;
                if (n) n.style.display = "block";
              }}
            />
            <p className="hidden p-6 text-[13px] text-[var(--p-muted)]">No photoreal render for this room type yet. Use Walk in for the exact 3D room.</p>
            <div className="flex items-center justify-between gap-3 p-3 text-[12px] text-[var(--p-muted)]">
              <span>
                AI render of this room type (Google Flow) · illustrative, not this exact room <Pill tone="accent">AI</Pill>
              </span>
              <button className="p-btn h-8" onClick={() => setPhoto(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const FILMS = new Set(["velachery"]);
type Shot = "top" | "34" | "front" | "film";

/** The reel's "3D render to photo": an AI photoreal made from this exact 3D frame, plus films. */
function PhotoReal({ id }: { id: string }) {
  const top = useMedia(`/media/project/${id}-top.jpg`);
  const aerial = useMedia(`/media/project/${id}-34.jpg`);
  const front = useMedia(`/media/project/${id}-front.jpg`);
  // Only Velachery has films; probing the others just produced 404s.
  const films = useMedia(...(FILMS.has(id) ? [`/media/project/${id}-flyin.mp4`] : []));
  const opts: [Shot, string][] = [];
  if (top) opts.push(["top", "Roof off"]);
  if (aerial) opts.push(["34", "Aerial"]);
  if (front) opts.push(["front", "Front"]);
  if (films) opts.push(["film", "Films"]);
  const [pick, setV] = useState<Shot | null>(null);
  if (!opts.length || (opts.length === 1 && films)) return null;
  const v = pick && opts.some(([k]) => k === pick) ? pick : opts[0][0];
  const name = v === "top" ? "roof-off view" : v === "front" ? "front view" : "aerial view";
  return (
    <Section kicker="3D render → photo" title="See it photoreal" right={<Seg small value={v} options={opts} onChange={setV} />}>
      {v === "film" ? (
        <div className="space-y-2">
          <video src={`/media/project/${id}-flyin.mp4`} className="w-full rounded-2xl" autoPlay muted loop playsInline controls />
          <FilmIfExists src={`/media/project/${id}-dive.mp4`} />
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl ring-1 ring-[var(--p-line)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/media/project/${id}-${v}.jpg`} alt={`Photoreal ${name} of this design`} className="block w-full" />
          <figure className="absolute bottom-2 left-2 w-[30%] overflow-hidden rounded-lg bg-[#efe9df] shadow-lg ring-2 ring-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/media/project/${id}-${v}-plate.jpg`} alt="The 3D model frame it was made from" className="block w-full" onError={(e) => ((e.currentTarget.closest("figure") as HTMLElement).style.display = "none")} />
            <figcaption className="bg-white/90 px-1.5 py-0.5 text-[9.5px] font-semibold">3D model</figcaption>
          </figure>
          <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[9.5px] text-white/85">AI illustration</span>
        </div>
      )}
      <p className="text-[11.5px] leading-snug text-[var(--p-faint)]">Made in Google Flow (Nano Banana{films ? ", Veo" : ""}) from this project&apos;s 3D frames. Illustrative: the 3D model and drawings stay the source of truth.</p>
    </Section>
  );
}

const STREET: [ViewName, string][] = [
  ["street", "From the street"],
  ["front", "Front"],
  ["rear", "Back"],
  ["aerial", "From above"],
];

/** The design on its street from four sides: live from the 3D model, plus photoreal versions for samples. */
function StreetViews({ twin, placeId, planKey }: { twin: RefObject<TwinHandle | null>; placeId: string | null; planKey: string }) {
  const [shots, setShots] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<"3d" | "photo">("3d");
  // Photoreal views exist for the street, front and from-above angles; the back stays live 3D.
  const PHOTO = ["street", "front", "aerial"];
  const photos = useMedia(...PHOTO.map((n) => `/media/project/${placeId ?? "none"}-street-${n}.jpg`));
  useEffect(() => {
    // Re-render the four views shortly after the design changes (the model rebuilds first).
    // One view per idle moment, not all four at once: four full renders in one go froze the page.
    let stop = false;
    const names = STREET.map(([n]) => n);
    const idle = (fn: () => void) => (typeof window.requestIdleCallback === "function" ? window.requestIdleCallback(fn, { timeout: 600 }) : setTimeout(fn, 80));
    const next = (i: number) => {
      if (stop || i >= names.length) return;
      const one = twin.current?.stills([names[i]], 480) ?? {};
      setShots((s) => ({ ...s, ...one }));
      idle(() => next(i + 1));
    };
    const t = window.setTimeout(() => idle(() => next(0)), 1600);
    return () => {
      stop = true;
      window.clearTimeout(t);
    };
  }, [planKey, twin]);
  const showPhoto = mode === "photo" && photos && placeId;
  return (
    <Section kicker="On the street" title="How it will stand on the street" right={photos ? <Seg small value={mode} options={[["3d", "3D"], ["photo", "Photoreal"]]} onChange={setMode} /> : undefined}>
      <div className="grid grid-cols-2 gap-2">
        {STREET.map(([n, label]) => {
          const photo = showPhoto && PHOTO.includes(n);
          const src = photo ? `/media/project/${placeId}-street-${n}.jpg` : shots[n];
          return (
            <button key={n} onClick={() => twin.current?.view(n)} className="group relative aspect-[16/10] overflow-hidden rounded-xl bg-[var(--p-sunk)] ring-1 ring-[var(--p-line)]" title={`Show the ${label.toLowerCase()} view in 3D`}>
              {src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={`${label}: ${photo ? "photoreal illustration" : "live 3D view"} of the design on its street`} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
              ) : (
                <span className="absolute inset-0 animate-pulse" />
              )}
              <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[10.5px] font-semibold text-white">{label}</span>
              {showPhoto && <span className="absolute right-1.5 top-1.5 rounded-full bg-black/55 px-1.5 py-0.5 font-mono text-[9px] text-white/85">{photo ? "AI" : "3D"}</span>}
            </button>
          );
        })}
      </div>
      <p className="text-[11.5px] leading-snug text-[var(--p-faint)]">
        {showPhoto
          ? "Photoreal views made from this design's own 3D frames with open models (Stable Diffusion 1.5, Realistic Vision, depth and edge ControlNets) on a local GPU. Illustrative: the 3D model and drawings stay the source of truth."
          : "Rendered live from the 3D model; they update when the plan changes. Tap a view to fly there."}
      </p>
    </Section>
  );
}

function FilmIfExists({ src }: { src: string }) {
  const ok = useMedia(src);
  if (!ok) return null;
  return <video src={src} className="w-full rounded-2xl" autoPlay muted loop playsInline controls />;
}

function ExportModel({ twin, name }: { twin: RefObject<TwinHandle | null>; name: string }) {
  const [busy, setBusy] = useState(false);
  const go = async (ctx: boolean) => {
    setBusy(true);
    try {
      const b = await twin.current?.exportGLB(ctx);
      if (!b) return;
      const url = URL.createObjectURL(b);
      const a = document.createElement("a");
      a.href = url;
      a.download = `prach-${name}${ctx ? "-with-street" : ""}.glb`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="p-card space-y-2 p-4">
      <p className="flex items-center gap-2 text-[13px] font-semibold">
        <Box size={15} className="text-[var(--p-accent)]" /> Open in Autodesk, Blender or any 3D tool
      </p>
      <p className="text-[11.5px] leading-snug text-[var(--p-muted)]">Exports the exact model as glTF (.glb), in metres: opens in Autodesk Viewer, Revit and 3ds Max (glTF import), Blender, SketchUp and Windows 3D Viewer. Plans also export as DXF in step 4.</p>
      <div className="flex gap-2">
        <button className="p-btn h-9 flex-1 justify-center text-[12.5px]" disabled={busy} onClick={() => go(false)}>
          <Download size={14} /> Building (.glb)
        </button>
        <button className="p-btn h-9 flex-1 justify-center text-[12.5px]" disabled={busy} onClick={() => go(true)}>
          <Download size={14} /> With street
        </button>
      </div>
    </div>
  );
}
