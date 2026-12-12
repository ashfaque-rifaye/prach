"use client";

// Stage 8, after the permit: how Prach keeps checking the house while it is built and once it is done.
// Five signals, none of which penalises anyone on its own: the owner's stage photos, Sky watch (satellite and city
// drone passes), City eyes (cameras already on city vehicles), the AR ghost + phone scan at completion, and the
// utility gate (permanent power and water only after the completion check passes).
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CompareSlider } from "@/components/CompareSlider";
import { AsBuiltWatch } from "@/components/AsBuiltWatch";
import { Icon3D, type Icon3DName } from "@/components/Icon3D";
import { proposalToPermit } from "@/lib/site/feasibility";
import type { Derived, ProjectState } from "@/lib/project/project";

export type Method = "owner" | "sky" | "eyes" | "ar" | "utility";

export const METHODS: { id: Method; icon: Icon3DName; title: string; who: string; when: string; status: string; tone: "ok" | "wait" }[] = [
  { id: "owner", icon: "upload", title: "Owner's stage photos", who: "The owner, in Prach, standing on the plot", when: "Plinth · each slab · completion", status: "Slab 1 matches", tone: "ok" },
  { id: "sky", icon: "city", title: "Sky watch", who: "Satellite every 5 days, a city drone each month", when: "Footprint, and height read from shadows", status: "Matches · 14 Mar pass", tone: "ok" },
  { id: "eyes", icon: "site", title: "City eyes", who: "Cameras already on IMC garbage trucks and buses", when: "Every street front, every week", status: "Front matches · 2 days ago", tone: "ok" },
  { id: "ar", icon: "twin", title: "AR ghost + phone scan", who: "Inspector or anyone with a phone, at completion", when: "30-second walk-around measures it", status: "At completion", tone: "wait" },
  { id: "utility", icon: "fix", title: "Utility gate", who: "MP West Discom power · IMC Narmada water", when: "Permanent connections after the final check", status: "Temporary supply", tone: "wait" },
];

const permitOf = (state: ProjectState, d: Derived) => proposalToPermit(state.proposal, d.feas, { at: state.pin, address: state.address, bearing: d.measure.bearing, groundM: 0 });

// ── side panel ──
export function AfterPanel({ state, d, method, setMethod }: { state: ProjectState; d: Derived; method: Method; setMethod: (m: Method) => void }) {
  const permit = permitOf(state, d);
  const floors = Math.max(1, permit.sanctionedStoreys);
  const stages = [
    { t: "Plinth", s: "done" },
    ...Array.from({ length: floors }, (_, i) => ({ t: `Slab ${i + 1}`, s: i === 0 ? "done" : i === 1 ? "now" : "wait" })),
    { t: "Completion", s: floors === 1 ? "now" : "wait" },
  ];
  const permitNo = state.application?.id.replace(/^(TNSW|ABPAS)/, "PERMIT") ?? "Permit pending";
  return (
    <div className="space-y-5" data-coach="after-permit">
      <div className="rounded-2xl bg-[#1b1410] p-4 text-white">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#ffb88a]">{state.application ? "Permit to build · issued" : "Permit to build · not filed yet"}</p>
        <p className="mt-1 text-[16px] font-semibold">{permitNo}</p>
        <p className="mt-0.5 text-[12.5px] text-white/70">
          G{permit.sanctionedStoreys > 1 ? ` + ${permit.sanctionedStoreys - 1}` : ""} · up to {permit.sanctionedHeightM} m · setbacks F {permit.setbacks.front} m
        </p>
        <p className="mt-2 text-[12.5px] leading-snug text-white/85">The permit is not the end. Prach keeps checking the house until the completion certificate, and the officer only hears about it if something drifts.</p>
      </div>

      <div>
        <p className="p-kicker mb-2">Where the build is</p>
        <ol className="flex items-center gap-1.5">
          {stages.map((x) => (
            <li key={x.t} className="flex-1">
              <span className={`block h-1.5 rounded-full ${x.s === "done" ? "bg-[#2fb36a]" : x.s === "now" ? "bg-[var(--p-accent)]" : "bg-[var(--p-sunk)]"}`} />
              <span className={`mt-1 block text-[11px] ${x.s === "wait" ? "text-[var(--p-faint)]" : "font-medium"}`}>{x.t}</span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <p className="p-kicker mb-2">Five ways it&apos;s checked</p>
        <div className="space-y-2">
          {METHODS.map((m) => {
            const on = m.id === method;
            return (
              <button key={m.id} data-coach={`after-${m.id}`} onClick={() => setMethod(m.id)} className={`flex w-full items-start gap-3 rounded-2xl p-3 text-left transition ${on ? "bg-white shadow-sm ring-1 ring-[#f3b79c]" : "bg-white/50 ring-1 ring-[var(--p-line)] hover:bg-white"}`}>
                <Icon3D name={m.icon} size={30} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                    {m.title}
                    <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${m.tone === "ok" ? "bg-[#eaf8ef] text-[#1d6b40]" : "bg-[var(--p-sunk)] text-[var(--p-muted)]"}`}>{m.status}</span>
                  </span>
                  <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--p-muted)]">
                    {m.who} · {m.when}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="rounded-xl bg-[#fff6ec] p-3 text-[12px] leading-snug text-[#6b4a2f]">AI only flags. A person decides: a drift becomes a notice with time to fix or revise the permit, never an automatic penalty.</p>

      <div>
        <p className="p-kicker mb-2">Once it&apos;s built</p>
        <AsBuiltWatch />
      </div>
    </div>
  );
}

// ── canvas ──
const Hud = ({ children, className = "" }: { children: React.ReactNode; className?: string }) => <div className={`absolute rounded-xl bg-[#120c09]/80 px-3 py-2 text-white backdrop-blur-md ${className}`}>{children}</div>;
const Tag = ({ ok, children }: { ok: boolean; children: React.ReactNode }) => <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ok ? "bg-[#2fb36a] text-white" : "bg-[#e5484d] text-white"}`}>{children}</span>;

/** A frame of fixed aspect, centred in the canvas, so overlays line up with the picture. */
function Frame({ aspect, children }: { aspect: number; children: React.ReactNode }) {
  return (
    <div className="absolute inset-4 grid place-items-center [container-type:size]">
      <div className="relative overflow-hidden rounded-2xl shadow-[0_20px_60px_-20px_rgba(0,0,0,.5)]" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
        {children}
      </div>
    </div>
  );
}

function useTick(ms: number) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setT((x) => x + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return t;
}

function OwnerView() {
  const shots = [
    ["Front", "50% 40%"],
    ["Left", "20% 50%"],
    ["Right", "80% 50%"],
    ["Stair core", "50% 15%"],
  ];
  return (
    <div className="absolute inset-0 overflow-y-auto p-5">
      <div className="mx-auto max-w-3xl">
        <p className="text-[18px] font-semibold">Slab 1 check-in</p>
        <p className="text-[12.5px] text-[var(--p-muted)]">Four photos taken in Prach on the plot. Each carries GPS, time and the phone&apos;s signature, so it can&apos;t be an old or borrowed picture.</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {shots.map(([t, pos], i) => (
            <motion.figure key={t} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.15 }} className="relative overflow-hidden rounded-2xl bg-black">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/media/watch/stage-slab2.jpg" alt={`Slab 1 photo: ${t}`} className="aspect-[4/3] w-full object-cover" style={{ objectPosition: pos }} />
              <figcaption className="absolute inset-x-2 bottom-2 flex items-center justify-between rounded-lg bg-black/60 px-2 py-1 font-mono text-[10.5px] text-white">
                <span>{t}</span>
                <span>22.7524 N 75.8948 E · 10:4{i}</span>
              </figcaption>
            </motion.figure>
          ))}
        </div>
        <div className="mt-3 flex items-start gap-3 rounded-2xl bg-white p-3 ring-1 ring-[var(--p-line)]">
          <Tag ok>Matches</Tag>
          <p className="text-[12.5px] leading-snug">Gemini: one slab, stair core on the left, floor height about 3.2 m. Same as the permit.</p>
        </div>
        <p className="mt-2 text-[11px] text-[var(--p-faint)]">Sample photos (AI-illustrated house).</p>
      </div>
    </div>
  );
}

function SkyView() {
  const t = useTick(60);
  return (
    <Frame aspect={1920 / 1072}>
      <CompareSlider before="/media/project/indore-34-plate.jpg" after="/media/project/indore-34.jpg" beforeLabel="The permit, in 3D" afterLabel="Drone pass · 14 Mar" aspect="1920 / 1072" />
      <Hud className="left-3 top-14 w-[230px]">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#9fe4ff]">Sky watch</p>
        <div className="relative mt-1.5 overflow-hidden rounded-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/media/real/indore-site-sm.jpg" alt="Satellite pass over the ward" className="h-[110px] w-full object-cover" />
          <span className="absolute inset-x-0 h-[2px] bg-[#5fc8ff] shadow-[0_0_10px_#5fc8ff]" style={{ top: `${(t * 2) % 100}%` }} />
          <span className="absolute left-[46%] top-[40%] size-6 rounded border-2 border-[#ffb36b]" />
        </div>
        <p className="mt-1.5 text-[11px] text-white/80">Satellite every 5 days · drone monthly</p>
      </Hud>
      <Hud className="bottom-3 right-3 space-y-1 text-[12px]">
        <p className="flex items-center gap-2">Footprint vs permit <Tag ok>98% match</Tag></p>
        <p className="flex items-center gap-2">Height from shadow <Tag ok>6.4 m of 6.45</Tag></p>
        <p className="flex items-center gap-2">Floors <Tag ok>2 of 2</Tag></p>
      </Hud>
    </Frame>
  );
}

function EyesView() {
  const t = useTick(1000);
  const strip: [string, string, boolean][] = [
    ["/media/real/front-sm.jpg", "Plot 9 · matches", true],
    ["/media/project/indore-street-street.jpg", "Plot 12 · this permit · matches", true],
    ["/media/views/sanctioned-front.jpg", "Plot 14 · matches", true],
    ["/media/views/built-front.jpg", "Plot 21 · shutter + 3rd floor → officer", false],
    ["/media/real/house-sm.jpg", "Plot 23 · matches", true],
  ];
  return (
    <div className="absolute inset-0 flex flex-col gap-3 p-4">
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/project/indore-street-street.jpg" alt="Street front seen from a city vehicle" className="absolute inset-0 h-full w-full object-cover" />
        <span className="absolute left-[24%] top-[3%] h-[72%] w-[45%] rounded-md border-2 border-[#2fb36a] shadow-[0_0_0_9999px_rgba(0,0,0,.25)]" />
        <span className="absolute left-[24%] top-[3%] -translate-y-full rounded-t-md bg-[#2fb36a] px-2 py-0.5 text-[11px] font-semibold text-white">Plot 12 · permit matched · front as permitted</span>
        <Hud className="left-3 top-3 font-mono text-[11px]">
          <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-[#e5484d]" /> REC · IMC truck 214 · Ward 38 · 07:12:{String(10 + (t % 50)).padStart(2, "0")}
        </Hud>
        <Hud className="bottom-3 right-3 max-w-[300px] text-[12px] leading-snug">Cameras already on garbage trucks and buses see every street front each week. Prach matches each plot to its permit.</Hud>
      </div>
      <div className="grid shrink-0 grid-cols-5 gap-2">
        {strip.map(([src, label, ok], i) => (
          <motion.div key={src} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.12 }} className={`overflow-hidden rounded-xl bg-white ring-2 ${ok ? "ring-[#2fb36a]/60" : "ring-[#e5484d]"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={label} className="aspect-[4/3] w-full object-cover" />
            <p className={`px-2 py-1 text-[10.5px] font-medium leading-tight ${ok ? "" : "text-[#c2353a]"}`}>{label}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function ArView() {
  const t = useTick(50);
  const pts = Math.min(1284, t * 26);
  const done = pts >= 1284;
  return (
    <Frame aspect={1536 / 1024}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/project/indore-street-street.jpg" alt="The finished house, seen through the phone" className="absolute inset-0 h-full w-full object-cover" />
      {/* the permitted building as a see-through ghost, in place */}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        <defs>
          <pattern id="ghostgrid" width="2.5" height="2.5" patternUnits="userSpaceOnUse">
            <path d="M2.5 0H0V2.5" fill="none" stroke="#2aa8ff" strokeWidth="0.25" opacity="0.9" />
          </pattern>
        </defs>
        <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>
          <path d="M27.5 18.5H70V68H27.5Z M27.9 1H42V18.5H27.9Z" fill="#2aa8ff" opacity="0.22" />
          <path d="M27.5 18.5H70V68H27.5Z M27.9 1H42V18.5H27.9Z" fill="url(#ghostgrid)" stroke="#1e9bff" strokeWidth="3" vectorEffect="non-scaling-stroke" style={{ filter: "drop-shadow(0 0 6px rgba(42,168,255,.9))" }} />
        </motion.g>
        <line x1="72.5" y1="1" x2="72.5" y2="68" stroke="#fff" strokeWidth="0.3" strokeDasharray="1 0.8" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="absolute left-[73.5%] top-[32%] rounded-md bg-[#120c09]/80 px-2 py-1 text-[11.5px] text-white">
        Height <b>6.42 m</b> · permit 6.45 m
      </span>
      <span className="absolute left-[30%] top-[71%] rounded-md bg-[#120c09]/80 px-2 py-1 text-[11.5px] text-white">
        Front setback <b>3.0 m</b> · permit 3.0 m
      </span>
      {/* viewfinder */}
      {["left-3 top-3 border-l-2 border-t-2", "right-3 top-3 border-r-2 border-t-2", "left-3 bottom-3 border-b-2 border-l-2", "right-3 bottom-3 border-b-2 border-r-2"].map((c) => (
        <span key={c} className={`absolute size-8 border-white/90 ${c}`} />
      ))}
      <Hud className="right-4 top-4 w-[220px]">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#9fe4ff]">AR ghost · phone scan</p>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/15">
          <span className="block h-full rounded-full bg-[#5fc8ff]" style={{ width: `${(pts / 1284) * 100}%` }} />
        </div>
        <p className="mt-1 text-[11px] text-white/80">{done ? "Scan done · 1,284 points · 28 s" : `Scanning · ${pts.toLocaleString("en-IN")} points`}</p>
        <AnimatePresence>
          {done && (
            <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-1.5 flex items-center gap-1.5 text-[12px]">
              <Tag ok>Matches the permit</Tag>
            </motion.p>
          )}
        </AnimatePresence>
      </Hud>
      <Hud className="bottom-4 right-4 max-w-[400px] text-[12px] leading-snug">The blue ghost is the house the permit allows, placed where it stands. Anything outside the ghost is what to look at.</Hud>
    </Frame>
  );
}

function UtilityView() {
  const checks: [string, boolean | null][] = [
    ["Owner's stage photos", true],
    ["Sky watch", true],
    ["City eyes", true],
    ["AR scan at completion", null],
  ];
  return (
    <div className="absolute inset-0 overflow-y-auto p-6">
      <div className="mx-auto max-w-2xl">
        <p className="text-[18px] font-semibold">Utility gate</p>
        <p className="text-[12.5px] text-[var(--p-muted)]">Power and water stay on temporary construction supply. The permanent connections switch on when the completion check passes, so there is a real reason to build what was approved.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {checks.map(([t, ok], i) => (
            <motion.span key={t} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.18 }} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium ring-1 ${ok ? "bg-[#eaf8ef] text-[#1d6b40] ring-[#bfe8cf]" : "bg-white text-[var(--p-muted)] ring-[var(--p-line)]"}`}>
              {ok ? "✓" : "◯"} {t}
            </motion.span>
          ))}
          <span className="text-[var(--p-faint)]">→</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {[
            ["MP West Discom", "Electricity", "Temporary 5 kW construction supply", "Permanent domestic connection: on hold until completion"],
            ["IMC · Narmada line", "Water", "Tanker / temporary tap", "Permanent connection: on hold until completion"],
          ].map(([who, what, now, later], i) => (
            <motion.div key={what} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.8 + i * 0.15 }} className="rounded-2xl bg-white p-4 ring-1 ring-[var(--p-line)]">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[var(--p-muted)]">{who}</p>
              <p className="mt-0.5 text-[16px] font-semibold">{what}</p>
              <p className="mt-2 flex items-center gap-2 text-[12.5px]">
                <span className="size-2 rounded-full bg-[#f2a33a]" /> {now}
              </p>
              <p className="mt-1 flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
                <span className="size-2 rounded-full bg-[var(--p-sunk)]" /> {later}
              </p>
            </motion.div>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-[var(--p-faint)]">How the gate links to the discom and IMC systems is a proposal for the pilot, shown here with sample data.</p>
      </div>
    </div>
  );
}

export function AfterBoard({ method }: { method: Method }) {
  return (
    <div className="paper-grid absolute inset-0">
      <AnimatePresence mode="wait">
        <motion.div key={method} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
          {method === "owner" && <OwnerView />}
          {method === "sky" && <SkyView />}
          {method === "eyes" && <EyesView />}
          {method === "ar" && <ArView />}
          {method === "utility" && <UtilityView />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
