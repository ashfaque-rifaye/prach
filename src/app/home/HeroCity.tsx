"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { TwinCanvas, type TwinHandle } from "../project/TwinCanvas";
import type { ViewName } from "../project/twin";
import type { Sample } from "./useSample";

/**
 * "Watch it happen": a live 3D model of a real Chennai street, driven by scroll
 * and read like a camera HUD — viewfinder brackets, a kinetic chapter title on
 * the scene itself, live readouts from the model, and a scrubber timeline.
 */

const PHASES: { key: string; title: string; line: string; body: string; view: ViewName }[] = [
  { key: "street", title: "The client's street", line: "Read from OpenStreetMap", body: "Real roads, real neighbours, the real plot. Nothing here is a mock-up.", view: "context" },
  { key: "build", title: "Rising, month by month", line: "4D construction", body: "Footings, slabs, walls, finish: the build sequence played on the actual plot.", view: "aerial" },
  { key: "roof", title: "Roof off, every room", line: "Plan in 3D", body: "Each room on its real plot, to the centimetre, like an architect's model.", view: "top" },
  { key: "rules", title: "Every rule, pinned", line: "TN CDBR 2019 check", body: "Height, setbacks, FSI, room sizes, light and air: what you can, cannot, and should do instead.", view: "aerial" },
];

export function HeroCity({ sample }: { sample: Sample | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const twin = useRef<TwinHandle>(null);
  const [phase, setPhase] = useState(0);
  const [p01, setP01] = useState(0);
  const [progress, setProgress] = useState<number | null>(0);
  const [doing, setDoing] = useState("");
  const [total, setTotal] = useState(9);
  const [wide] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    setP01(p);
    const ph = p < 0.16 ? 0 : p < 0.55 ? 1 : p < 0.78 ? 2 : 3;
    setPhase(ph);
    const tm = twin.current?.totalMonths() ?? 9;
    setTotal(tm);
    if (ph === 0) setProgress(0);
    else if (ph === 1) {
      const t = Math.min(1, (p - 0.16) / 0.37);
      setProgress(t >= 0.999 ? null : t * tm);
    } else setProgress(null);
  });

  useEffect(() => {
    twin.current?.view(PHASES[phase].view);
  }, [phase, sample]);

  const s = sample?.state;
  const d = sample?.d;
  const home = d?.plan.floors.find((f) => f.use === "home")?.level ?? 0;
  const origin = s ? { u: s.proposal.setbacks.side1, v: s.proposal.setbacks.front } : { u: 0, v: 0 };
  const pins = phase === 3 && s && d ? rulePinsLite(d) : [];
  const P = PHASES[phase];
  const month = progress === null ? total : progress;

  // live readouts for the HUD, straight from the model
  const reads: [string, string][] =
    !s || !d
      ? [["status", "loading the street…"]]
      : phase === 0
        ? [
            ["lat · long", `${s.pin.lat.toFixed(5)}° N · ${s.pin.lng.toFixed(5)}° E`],
            ["road", `${s.proposal.roadWidthM.toFixed(1)} m · ${s.road?.name ?? "residential"}`],
            ["buildings", `${sample?.osm.buildings.length ?? 0} within 160 m`],
            ["plot", `${s.proposal.plotWidthM.toFixed(1)} × ${s.proposal.plotDepthM.toFixed(1)} m · ${Math.round(d.measure.areaSqft).toLocaleString("en-IN")} sq ft`],
          ]
        : phase === 1
          ? [
              ["month", `${Math.min(total, Math.max(0, month)).toFixed(1)} / ${total.toFixed(1)}`],
              ["now", doing || "site cleared"],
              ["floors", `${d.plan.floors.filter((f) => f.use !== "terrace").length} + terrace`],
              ["height", `${d.feas.heightM} m of ${d.feas.envelope.maxHeightM} m`],
            ]
          : phase === 2
            ? [
                ["rooms", `${d.plan.floors.find((f) => f.level === home)?.rooms.length ?? 0} on this floor`],
                ["built-up", `${Math.round(d.feas.builtUpM2 * 10.764).toLocaleString("en-IN")} sq ft`],
                ["layout", d.plan.name.replace(/^Option [A-C] · /, "")],
                ["view", "roof off · top"],
              ]
            : [
                ["checks", `${d.feas.checks.filter((c) => c.status === "pass").length} pass · ${d.feas.checks.filter((c) => c.status !== "pass").length} to confirm`],
                ["FSI", `${d.feas.fsi.toFixed(2)} of 2.00`],
                ["setbacks", `F ${s.proposal.setbacks.front} · R ${s.proposal.setbacks.rear} · L ${s.proposal.setbacks.side1} m`],
                ["route", d.route.title],
              ];

  return (
    <section ref={wrap} id="street" className="golden-grade relative h-[420vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/project/velachery-34.jpg" alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${sample ? "opacity-0" : "opacity-100"}`} />
        {s && d && sample && (
          <div className="absolute inset-0">
            <TwinCanvas
              ref={twin}
              interactive={false}
              shift={wide ? 0.12 : 0}
              measure={d.measure}
              osm={sample.osm}
              proposal={s.proposal}
              pin={s.pin}
              plan={d.plan}
              origin={origin}
              focus={phase >= 2 ? home : "all"}
              labels={phase === 2}
              envelope={null}
              setbacks={phase === 3 ? d.feas.envelope : null}
              existing={false}
              pins={pins}
              hour={phase >= 2 ? 14.5 : 16.5}
              progress={progress}
              initialView="context"
              onProgressText={setDoing}
            />
          </div>
        )}
        {/* warm light + a soft left scrim so the title reads without a box */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_88%_8%,rgba(255,186,105,.28),transparent_55%)] mix-blend-soft-light" />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[62%] bg-gradient-to-r from-[rgba(241,230,213,.92)] via-[rgba(241,230,213,.55)] to-transparent" />

        {/* viewfinder brackets */}
        <div className="pointer-events-none absolute inset-6 sm:inset-10">
          {["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"].map((c) => (
            <span key={c} className={`absolute h-8 w-8 border-[#1f160e]/40 ${c}`} />
          ))}
          <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2">
            <span className="absolute left-1/2 top-0 h-full w-px bg-[#1f160e]/30" />
            <span className="absolute left-0 top-1/2 h-px w-full bg-[#1f160e]/30" />
          </span>
          <p className="absolute left-12 top-1 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#1f160e]/60">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#d63c52]" /> live 3D · velachery, chennai
          </p>
        </div>

        {/* kinetic chapter title, straight on the scene */}
        <div data-occlude className="absolute left-6 top-[22%] w-[min(560px,calc(100%-48px))] sm:left-16">
          <AnimatePresence mode="wait">
            <motion.div key={P.key} initial="in" animate="on" exit="out">
              <motion.p variants={{ in: { opacity: 0, y: 10 }, on: { opacity: 1, y: 0 }, out: { opacity: 0, y: -8 } }} className="font-mono text-[12px] uppercase tracking-[0.22em] text-[var(--p-accent)]">
                Chapter {phase + 1} · {P.line}
              </motion.p>
              <h2 className="mt-3 font-serif text-[46px] leading-[0.95] tracking-[-0.02em] text-[#1f160e] sm:text-[72px]">
                {P.title.split(" ").map((w, i) => (
                  <span key={w + i} className="mr-[0.22em] inline-block overflow-hidden align-bottom">
                    <motion.span className="inline-block" variants={{ in: { y: "110%" }, on: { y: 0, transition: { duration: 0.7, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] } }, out: { y: "-110%", transition: { duration: 0.35 } } }}>
                      {w}
                    </motion.span>
                  </span>
                ))}
              </h2>
              <motion.p variants={{ in: { opacity: 0 }, on: { opacity: 1, transition: { delay: 0.35 } }, out: { opacity: 0 } }} className="mt-4 max-w-[42ch] text-[16px] leading-relaxed text-[#3d2e21]">
                {P.body}
              </motion.p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* HUD readouts: hairlines, mono type, no card */}
        <div data-occlude className="absolute bottom-24 right-6 w-[min(330px,calc(100%-48px))] sm:right-14">
          <div className="border-l border-[#1f160e]/25 pl-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#1f160e]/50">model readout</p>
            {reads.map(([k, v], i) => (
              <motion.div key={P.key + k} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }} className="mt-2 flex items-baseline justify-between gap-4 border-b border-dashed border-[#1f160e]/15 pb-1.5">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#6e5c4a]">{k}</span>
                <span className="truncate text-right font-mono text-[12.5px] font-semibold text-[#1f160e]">{v}</span>
              </motion.div>
            ))}
          </div>
        </div>

        {/* scrubber timeline */}
        <div data-occlude className="absolute inset-x-6 bottom-8 sm:inset-x-16">
          <div className="relative h-px bg-[#1f160e]/20">
            <div className="absolute left-0 bg-[var(--p-accent)]" style={{ width: `${Math.min(100, p01 * 100)}%`, height: 2, top: -0.5 }} />
          </div>
          <div className="mt-2 grid grid-cols-4">
            {PHASES.map((x, i) => (
              <p key={x.key} className={`font-mono text-[10.5px] uppercase tracking-[0.14em] transition-colors ${i === phase ? "text-[var(--p-accent)]" : "text-[#1f160e]/40"}`}>
                {String(i + 1).padStart(2, "0")} {x.line}
              </p>
            ))}
          </div>
        </div>

        <p className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] text-[#6e5c4a]">Streets © OpenStreetMap contributors · sample plot</p>
      </div>
    </section>
  );
}

/** Pins for the hero: the project's own failing/review items, cheaply. */
function rulePinsLite(d: Sample["d"]) {
  const top = d.plan.floors.filter((f) => f.use !== "terrace").slice(-1)[0]?.level ?? 0;
  const pins = [
    { id: "h", n: 1, status: "pass" as const, title: "Height", x: d.plan.w / 2, y: d.plan.d / 2, floor: top },
    { id: "f", n: 2, status: "pass" as const, title: "FSI", x: d.plan.w * 0.25, y: d.plan.d * 0.3, floor: d.plan.floors[0].level },
  ];
  const rv = d.feas.checks.filter((c) => c.status !== "pass");
  rv.forEach((c, i) => pins.push({ id: c.id, n: 3 + i, status: (c.status === "fail" ? "fail" : "review") as never, title: c.title, x: d.plan.w * (0.7 - i * 0.2), y: d.plan.d * 0.7, floor: top }));
  return pins;
}
