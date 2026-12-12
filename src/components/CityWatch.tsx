"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Camera, CheckCheck, MapPin, Send, ShieldAlert, UserRoundSearch } from "lucide-react";
import { Icon3D } from "@/components/Icon3D";
import { CompareSlider } from "@/components/CompareSlider";

/**
 * The officer's view after approval: every file Prach approved stays watched while it is built.
 * Stage check-ins (plinth, each slab, completion) come in from the owner's phone with GPS and time
 * stamps; Gemini compares each stage with the sanctioned plan, and only files that drift reach the
 * officer. The counts are sample figures for Indore; the flagged house is an AI-illustrated sample.
 */

const COUNTS = [
  { k: "approved", label: "Approved through Prach", n: 1284, note: "this year, IMC Indore" },
  { k: "watched", label: "Watched stage by stage", n: 1197, note: "plinth, slabs, completion" },
  { k: "flagged", label: "Flagged for the officer", n: 23, note: "the rest need no visit" },
  { k: "asbuilt", label: "Checked once built", n: 312, note: "as-built walk-around done" },
] as const;

const STAGES = [
  { label: "Plinth", n: 412, checks: "footprint and setbacks" },
  { label: "Slabs", n: 356, checks: "floor count and height" },
  { label: "Completion", n: 229, checks: "the full as-built check" },
  { label: "Done", n: 312, checks: "completion certificate" },
];

const FLAGS = [
  { id: "IMC-BP-2027-004812", where: "Plot 12, Sukhliya", stage: "Slab check-in · 2 days ago", issue: "Third slab going up. The permit allows G+1." },
  { id: "IMC-BP-2027-003977", where: "Scheme 54, Vijay Nagar", stage: "Plinth check-in · 5 days ago", issue: "Front setback 1.9 m, sanctioned 3.0 m." },
  { id: "IMC-BP-2027-002651", where: "Rau, Silicon City", stage: "Completion · 1 week ago", issue: "Parking bay walled into a shop." },
];

function useCount(target: number, ms = 1400) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

function Count({ c, i }: { c: (typeof COUNTS)[number]; i: number }) {
  const v = useCount(c.n);
  const hot = c.k === "flagged";
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className={`rounded-2xl p-4 ${hot ? "bg-[#fff1ea] ring-1 ring-[#f3b79c]" : "bg-white ring-1 ring-[var(--p-line)]"}`}>
      <p className="text-[12px] font-medium text-[var(--p-muted)]">{c.label}</p>
      <p className={`mt-1 font-mono text-[30px] font-semibold leading-none tracking-tight ${hot ? "text-[#d9502a]" : ""}`}>{v.toLocaleString("en-IN")}</p>
      <p className="mt-1.5 text-[11px] text-[var(--p-faint)]">{c.note}</p>
    </motion.div>
  );
}

export function CityWatch() {
  const [sent, setSent] = useState<"" | "notice" | "visit">("");
  const [built, setBuilt] = useState(false);
  const max = Math.max(...STAGES.map((s) => s.n));
  return (
    <div data-coach="city-watch" className="p-scroll flex-1 overflow-y-auto px-5 py-5 lg:px-8">
      <div className="mx-auto max-w-[1180px] space-y-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--p-accent)]">Indore · after approval</p>
            <h2 className="mt-1 text-[26px] font-semibold tracking-tight">City watch</h2>
            <p className="text-[13px] text-[var(--p-muted)]">Every approved house stays on the record while it is built. You only see the ones that drift from their permit.</p>
          </div>
          <div className="ml-auto rounded-2xl bg-[#2a1d15] px-4 py-3 text-white">
            <p className="text-[11px] text-white/60">Madhya Pradesh, three years before Prach</p>
            <p className="font-mono text-[15px]">
              33,018 approved · <span className="text-[#ff8a5c]">2 inspected after approval</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {COUNTS.map((c, i) => (
            <Count key={c.k} c={c} i={i} />
          ))}
        </div>

        <div className="rounded-2xl bg-white p-4 ring-1 ring-[var(--p-line)]">
          <p className="text-[13px] font-semibold">Where the watched houses are</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            {STAGES.map((s, i) => (
              <div key={s.label}>
                <div className="flex items-baseline justify-between text-[12px]">
                  <span className="font-medium">{s.label}</span>
                  <span className="font-mono text-[var(--p-muted)]">{s.n}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#efe6d8]">
                  <motion.div className="h-full rounded-full bg-gradient-to-r from-[#ffb36b] to-[#ff6a3d]" initial={{ width: 0 }} animate={{ width: `${(s.n / max) * 100}%` }} transition={{ delay: 0.3 + i * 0.1, duration: 0.9 }} />
                </div>
                <p className="mt-1 text-[11px] text-[var(--p-faint)]">checks {s.checks}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_1.35fr]">
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-[13px] font-semibold">
              <ShieldAlert size={15} className="text-[#d9502a]" /> Flagged this week
            </p>
            {FLAGS.map((f, i) => (
              <div key={f.id} className={`rounded-2xl p-3.5 ${i === 0 ? "bg-white shadow-md ring-1 ring-[#f3b79c]" : "bg-white/70 ring-1 ring-[var(--p-line)]"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[11px] text-[var(--p-muted)]">{f.id}</span>
                  <span className="text-[11px] text-[var(--p-faint)]">{f.stage}</span>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <MapPin size={13} /> {f.where}
                </p>
                <p className="text-[12.5px] text-[#b6431f]">{f.issue}</p>
              </div>
            ))}
          </div>

          <div data-coach="watch-file" className="rounded-2xl bg-white p-4 ring-1 ring-[var(--p-line)]">
            <div className="flex items-center gap-2">
              <Icon3D name="asbuilt" size={26} />
              <p className="text-[14px] font-semibold">Plot 12, Sukhliya · slab check-in</p>
              <button onClick={() => setBuilt((b) => !b)} className="ml-auto rounded-full bg-[var(--p-sunk)] px-3 py-1 text-[11.5px] font-semibold">
                {built ? "Stage photos" : "Permit vs built"}
              </button>
            </div>
            {built ? (
              <div className="mt-3">
                <CompareSlider before="/media/asbuilt/permitted-frame.jpg" after="/media/asbuilt/built-frame.jpg" beforeLabel="As permitted · G+1" afterLabel="As built · G+2 + shop" aspect="16 / 9" />
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  ["/media/watch/stage-slab2.jpg", "Slab 2 · 3 weeks ago", "matches the permit"],
                  ["/media/watch/stage-slab3.jpg", "Slab 3 · 2 days ago", "not in the permit"],
                ].map(([src, t, v], i) => (
                  <figure key={src} className="relative overflow-hidden rounded-xl">
                    <img src={src} alt={t} className="aspect-[4/3] w-full object-cover" />
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2 text-[11px] text-white">
                      <span className="flex items-center gap-1 font-mono text-[10px] text-white/75">
                        <Camera size={11} /> 22.7196 N 75.8577 E · inside the plot
                      </span>
                      {t} · <span className={i ? "text-[#ffb08f]" : "text-[#8ff0b5]"}>{v}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            <div className="mt-3 rounded-xl bg-[#f7f1e7] p-3 text-[12.5px] leading-snug">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[var(--p-muted)]">Gemini, against the sanctioned plan</p>
              <p className="mt-1">Three slabs are visible. The permit allows ground plus one. Footprint and front setback still match. Photos were taken in the app, on the plot, 2 days ago.</p>
            </div>
            <ul data-coach="watch-signals" className="mt-2 grid grid-cols-2 gap-1.5 text-[11.5px]">
              {[
                ["Owner's photos", "Slab 3 not in the permit", false],
                ["Sky watch", "Height from shadow 9.7 m of 6.45", false],
                ["City eyes", "Shop shutter on the front", false],
                ["Utility gate", "Commercial power request held", true],
              ].map(([t, v, held]) => (
                <li key={t as string} className={`rounded-lg px-2.5 py-1.5 ring-1 ${held ? "bg-[#fff6ec] ring-[#f3d2b4]" : "bg-[#fdeeee] ring-[#f3c4c4]"}`}>
                  <b className="font-semibold">{t}</b> · {v}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => setSent("notice")} className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold ${sent === "notice" ? "bg-[#2fb36a] text-white" : "bg-[var(--p-ink)] text-white"}`}>
                {sent === "notice" ? <CheckCheck size={14} /> : <Send size={14} />} {sent === "notice" ? "Notice sent · 15 days to fix or revise" : "Send notice"}
              </button>
              <button onClick={() => setSent("visit")} className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-semibold ring-1 ring-[var(--p-line)] ${sent === "visit" ? "bg-[#eaf8ef] text-[#1d6b40]" : "bg-white"}`}>
                <UserRoundSearch size={14} /> {sent === "visit" ? "Inspector visit booked" : "Ask an inspector to visit"}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[var(--p-faint)]">Nothing is penalised automatically: the owner gets the exact rule and measurement, and time to fix it. Sample figures; AI-illustrated sample house.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
