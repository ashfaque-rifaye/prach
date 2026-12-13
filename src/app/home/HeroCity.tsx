"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { TwinCanvas, type TwinHandle } from "../project/TwinCanvas";
import type { ViewName } from "../project/twin";
import type { Sample } from "./useSample";

/**
 * "Watch it happen": a live 3D model of a real Indore street, driven by scroll
 * and read like a camera HUD — viewfinder brackets, a kinetic chapter title on
 * the scene itself, live readouts from the model, and a scrubber timeline.
 */

/** Each scene has a verb, its own colour, and one word of the title lit in that colour. */
const PHASES: { key: string; verb: string; title: string; hi: string; line: string; body: string; view: ViewName; c: [string, string] }[] = [
  { key: "street", verb: "Locate", title: "The client's street", hi: "street", line: "Traced from the satellite photo", body: "The real Vijay Nagar lane: the plot's 7.6 m frontage, the road and the row of neighbours, placed to scale.", view: "context", c: ["#0a9b8a", "#22c1e0"] },
  { key: "build", verb: "Build", title: "Built, stage by stage", hi: "stage by stage", line: "The build sequence", body: "Footings, slabs, walls, finish: the build sequence played on the actual plot, seen from the road.", view: "hero", c: ["#f0581d", "#ffb020"] },
  { key: "roof", verb: "Design", title: "Roof off, every room", hi: "every room", line: "Plan in 3D", body: "Each room on its real plot, to the centimetre, like an architect's model.", view: "top", c: ["#6d3df5", "#d14cf0"] },
  { key: "rules", verb: "Verify", title: "Every rule, pinned", hi: "pinned", line: "MP Bhumi Vikas Rules 2012", body: "Height, open spaces, FAR, ground coverage, airport clearance: what passes, what fails, and the fix.", view: "survey", c: ["#e0244f", "#ff7a3d"] },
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
  const pins = phase === 3 && s && d ? rulePins(d, s.proposal.setbacks) : [];
  const P = PHASES[phase];
  const month = progress === null ? total : progress;

  // live readouts for the HUD, straight from the model
  const reads: [string, string][] =
    !s || !d
      ? [["status", "loading the street…"]]
      : phase === 0
        ? [
            ["latitude", `${s.pin.lat.toFixed(5)}° N · long ${s.pin.lng.toFixed(5)}° E`],
            ["road", `${s.proposal.roadWidthM.toFixed(1)} m · ${s.road?.name ?? "residential"}`],
            ["frontage", `${s.proposal.plotWidthM.toFixed(1)} m · row plot, party walls both sides`],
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
                ["checks", `${d.feas.checks.filter((c) => c.status === "pass").length} pass · ${d.feas.checks.filter((c) => c.status === "fail").length} fail · ${d.feas.checks.filter((c) => c.status === "review").length} to confirm`],
                ["route", d.route.title],
              ];
  const legend = phase === 3 && d ? pins.map((p) => ({ ...p, check: d.feas.checks.find((c) => c.id === p.id) })) : [];

  return (
    <section ref={wrap} id="street" className="golden-grade relative h-[420vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/project/indore-34.jpg" alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${sample ? "opacity-0" : "opacity-100"}`} />
        {s && d && sample && (
          <div className="absolute inset-x-0 bottom-0 top-[30%] md:top-0">
            <TwinCanvas
              ref={twin}
              interactive={false}
              shift={wide ? 0.12 : 0}
              measure={d.measure}
              osm={sample.osm}
              proposal={s.proposal}
              pin={s.pin}
              street="pattern"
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
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-gradient-to-b from-[rgba(244,235,220,.97)] via-[rgba(244,235,220,.85)] to-transparent md:hidden" />
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[56%] md:block bg-gradient-to-r from-[rgba(244,235,220,.94)] via-[rgba(244,235,220,.55)] to-transparent" />

        {/* viewfinder brackets */}
        <div className="pointer-events-none absolute inset-6 hidden sm:inset-10 md:block">
          {["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2", "bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"].map((c) => (
            <span key={c} className={`absolute h-8 w-8 border-[#1f160e]/40 ${c}`} />
          ))}
          <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2">
            <span className="absolute left-1/2 top-0 h-full w-px bg-[#1f160e]/30" />
            <span className="absolute left-0 top-1/2 h-px w-full bg-[#1f160e]/30" />
          </span>
          <p className="absolute left-12 top-1 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#1f160e]/60">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#d63c52]" /> live 3D · vijay nagar, indore
          </p>
        </div>

        {/* kinetic chapter title, straight on the scene */}
        <div data-occlude className="absolute left-5 top-[88px] w-[calc(100%-40px)] sm:left-16 md:top-[22%] md:w-[min(560px,calc(100%-48px))]">
          <AnimatePresence mode="wait">
            <motion.div key={P.key} initial="in" animate="on" exit="out">
              <motion.div variants={{ in: { opacity: 0, y: 10 }, on: { opacity: 1, y: 0 }, out: { opacity: 0, y: -8 } }} className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[12px] font-semibold uppercase tracking-[0.14em] text-white shadow-[0_8px_24px_-10px_var(--ph)]" style={{ background: `linear-gradient(100deg, ${P.c[0]}, ${P.c[1]})`, ["--ph" as string]: P.c[0] }}>
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-white/95 font-mono text-[11px]" style={{ color: P.c[0] }}>
                    {phase + 1}
                  </span>
                  {P.verb}
                </span>
                <span className="hidden font-mono text-[11.5px] uppercase tracking-[0.18em] text-[#3d2e21]/75 sm:inline">{P.line}</span>
              </motion.div>
              <h2 className="mt-3 font-serif text-[40px] leading-[0.95] md:mt-4 tracking-[-0.02em] text-[#140d07] sm:text-[78px]">
                {P.title.split(" ").map((w, i, all) => {
                  const lit = P.hi.split(" ").includes(w.replace(/[,.]/g, "")) && all.join(" ").includes(P.hi);
                  return (
                    <span key={w + i} className="mr-[0.22em] inline-block overflow-hidden pb-[0.08em] align-bottom">
                      <motion.span
                        className={`inline-block ${lit ? "italic" : ""}`}
                        style={lit ? { backgroundImage: `linear-gradient(100deg, ${P.c[0]}, ${P.c[1]})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } : undefined}
                        variants={{ in: { y: "110%" }, on: { y: 0, transition: { duration: 0.7, delay: i * 0.06, ease: [0.16, 1, 0.3, 1] } }, out: { y: "-110%", transition: { duration: 0.35 } } }}
                      >
                        {w}
                      </motion.span>
                    </span>
                  );
                })}
              </h2>
              <motion.span variants={{ in: { scaleX: 0 }, on: { scaleX: 1, transition: { delay: 0.3, duration: 0.6 } }, out: { scaleX: 0 } }} className="mt-3 block h-[3px] w-24 md:mt-4 origin-left rounded-full" style={{ background: `linear-gradient(90deg, ${P.c[0]}, ${P.c[1]})` }} />
              <motion.p variants={{ in: { opacity: 0 }, on: { opacity: 1, transition: { delay: 0.35 } }, out: { opacity: 0 } }} className="mt-3 max-w-[42ch] text-[15px] font-medium leading-snug md:mt-4 md:text-[17px] md:leading-relaxed text-[#2a1d12]">
                {P.body}
              </motion.p>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* readouts: big figures set straight on the scene, no card */}
        <div className="pointer-events-none absolute bottom-0 right-0 hidden h-[80%] w-[50%] bg-[radial-gradient(75%_75%_at_100%_100%,rgba(244,235,220,.97),rgba(244,235,220,.8)_40%,rgba(244,235,220,.35)_62%,transparent_80%)] md:block" />
        <div data-occlude className="absolute bottom-24 right-14 hidden w-[min(380px,34vw)] md:block">
          <p className="flex items-center justify-end gap-2 font-mono text-[10.5px] uppercase tracking-[0.24em]" style={{ color: P.c[0] }}>
            <span className="h-px w-10" style={{ background: P.c[0] }} /> live readout
          </p>
          <div className="mt-3 space-y-3 text-right">
            {reads.map(([k, v], i) => {
              const [big, ...rest] = String(v).split(" · ");
              return (
                <motion.div key={P.key + k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 * i, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}>
                  <p className="font-serif text-[clamp(26px,2.4vw,34px)] leading-[0.95] whitespace-nowrap tracking-[-0.01em] text-[#140d07] [text-shadow:0_0_18px_rgba(244,235,220,.9)]">{big}</p>
                  <p className="mt-1 font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#5b4a3a]">
                    {k}
                    {rest.length ? ` · ${rest.join(" · ")}` : ""}
                  </p>
                </motion.div>
              );
            })}
          </div>
          {legend.length > 0 && (
            <ol className="mt-5 space-y-2.5 border-t border-[#1f160e]/15 pt-4">
              {[...legend].sort((a, b) => (a.status === b.status ? a.n - b.n : a.status === "fail" ? -1 : b.status === "fail" ? 1 : a.status === "review" ? -1 : 1)).filter((p) => p.status !== "pass").slice(0, 3).map((p, i) => (
                <motion.li key={p.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + 0.06 * i }} className="flex items-start justify-end gap-2.5 text-right">
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[14px] font-semibold text-[#1f160e]">
                      <span className={`mr-1.5 font-mono text-[10px] uppercase tracking-[0.12em] ${p.status === "fail" ? "text-[#d63c52]" : "text-[#b07a10]"}`}>{p.status === "review" ? "confirm" : p.status}</span>
                      {p.title}
                    </span>
                    {p.check && <span className="mt-0.5 block text-[11.5px] leading-snug text-[#5b4a3a]">{p.status === "fail" ? fixFor(p.id) : confirmFor(p.id)}</span>}
                  </span>
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10.5px] font-bold text-white ${p.status === "fail" ? "bg-[#d63c52]" : "bg-[#c98a17]"}`}>{p.n}</span>
                </motion.li>
              ))}
            </ol>
          )}
        </div>

        {/* scrubber timeline */}
        <div data-occlude className="absolute inset-x-5 bottom-[max(20px,env(safe-area-inset-bottom))] sm:inset-x-16 md:bottom-8">
          <div className="relative h-px bg-[#1f160e]/20">
            <div className="absolute left-0 rounded-full" style={{ width: `${Math.min(100, p01 * 100)}%`, height: 3, top: -1, background: `linear-gradient(90deg, ${PHASES[0].c[0]}, ${PHASES[1].c[0]}, ${PHASES[2].c[0]}, ${PHASES[3].c[0]})` }} />
          </div>
          <div className="mt-2 grid grid-cols-4">
            {PHASES.map((x, i) => (
              <p key={x.key} className="flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] md:text-[10.5px] uppercase tracking-[0.14em] transition-colors" style={{ color: i === phase ? x.c[0] : "rgba(31,22,14,.45)", fontWeight: i === phase ? 700 : 400 }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: i <= phase ? x.c[0] : "rgba(31,22,14,.25)" }} />
                {String(i + 1).padStart(2, "0")} <span className={i === phase ? "" : "max-md:hidden"}>{x.verb}</span>
              </p>
            ))}
          </div>
        </div>

        <p className="pointer-events-none absolute bottom-2 left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-[10px] text-[#6e5c4a] md:block">Street drawn from the plot pattern on the satellite photo · neighbour heights typical · sample plot</p>
      </div>
    </section>
  );
}

/** Labelled callouts for the hero: every check, pinned where it applies, with its reading on the label. */
const SHORT: Record<string, string> = { coverage: "Ground coverage", fsi: "Floor area ratio", aai: "Airport height", height: "Building height", front: "Front open space", rear: "Rear open space" };
const cut = (t: string) => t.replace(/ \(.*\)$/, "").replace(/;.*$/, "").replace(/ normally permissible| base$/g, "").trim();
function rulePins(d: Sample["d"], sb: { front: number; rear: number }) {
  const floors = d.plan.floors.filter((f) => f.use !== "terrace");
  const g = floors[0]?.level ?? 0;
  const W = d.plan.w,
    D = d.plan.d;
  // spread across the house so the leaders never cross: left column, right column, front, back
  // all on the ground floor (the roof-off view shows that floor), spread front to back so leaders never cross
  const at: Record<string, [number, number, number, number]> = {
    front: [W * 0.3, -sb.front / 2, g, 24],
    coverage: [W * 0.72, D * 0.3, g, 74],
    fsi: [W * 0.28, D * 0.5, g, 44],
    height: [W * 0.22, D * 0.22, g, 18],
    aai: [W * 0.3, D * 0.86, g, 40],
    rear: [W * 0.62, D + sb.rear / 2, g, 26],
  };
  const order = ["coverage", "fsi", "aai", "height", "front", "rear"];
  const checks = order.map((id) => d.feas.checks.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c);
  return checks.map((c, i) => {
    const [x, y, floor, lead] = at[c.id] ?? [W / 2, D / 2, top, 40];
    const status = (c.status === "fail" ? "fail" : c.status === "pass" ? "pass" : "review") as "fail" | "review" | "pass";
    const label = c.id === "aai" ? "confirm on NOCAS" : `${cut(c.proposed)}  ·  ${cut(c.required)}`;
    return { id: c.id, n: i + 1, status, title: SHORT[c.id] ?? c.title, label, lead, x, y, floor };
  });
}

/** One-line fix for a failing hero check. */
function fixFor(id: string) {
  return (
    {
      coverage: "Fix: open a rear court so the ground floor covers half the plot; Prach offers that layout.",
      fsi: "Fix: trim the top floor, or take the premium-FAR route.",
      height: "Fix: lower the parapet to stay inside the cap.",
      front: "Fix: move the front wall back to the 3 m line.",
      rear: "Fix: keep 1.5 m clear at the back; no steps in it.",
      aai: "Fix: file the AAI NOCAS height request.",
    } as Record<string, string>
  )[id] ?? "Fix suggested in the project.";
}

/** What "to confirm" means for a hero check. */
function confirmFor(id: string) {
  return ({ fsi: "Above the base FAR: confirm the premium-FAR route with IMC.", aai: "Inside the airport zone: confirm the top height on AAI NOCAS." } as Record<string, string>)[id] ?? "Confirm on site with the officer.";
}
