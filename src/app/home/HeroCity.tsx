"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { ArrowDown, ArrowRight, MapPin } from "lucide-react";
import { TwinCanvas, type TwinHandle } from "../project/TwinCanvas";
import type { ViewName } from "../project/twin";
import type { Sample } from "./useSample";

/**
 * Hero: a live 3D model of a real Chennai street. Scrolling drives it — the
 * house is built month by month, the roof lifts off, then every rule pin drops.
 */

const PHASES: { key: string; n: string; title: string; body: string; view: ViewName }[] = [
  { key: "street", n: "01", title: "Start from the client's street", body: "A real Velachery lane, read from OpenStreetMap: roads, neighbours and the plot.", view: "context" },
  { key: "build", n: "05", title: "Watch it rise, month by month", body: "The 4D build: footings, slabs, walls, finish. Nine months in a scroll.", view: "aerial" },
  { key: "roof", n: "05", title: "Lift the roof off", body: "Every room, to the centimetre, on its real plot. Like an architect's model.", view: "top" },
  { key: "rules", n: "06", title: "Every rule, pinned on the model", body: "Height, setbacks, FSI, room sizes, light and air: what you can, cannot, and should do instead.", view: "aerial" },
];

export function HeroCity({ sample }: { sample: Sample | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const twin = useRef<TwinHandle>(null);
  const [phase, setPhase] = useState(0);
  const [progress, setProgress] = useState<number | null>(0);
  const [wide] = useState(() => typeof window !== "undefined" && window.innerWidth >= 900);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const ph = p < 0.16 ? 0 : p < 0.55 ? 1 : p < 0.78 ? 2 : 3;
    setPhase(ph);
    const total = twin.current?.totalMonths() ?? 9;
    if (ph === 0) setProgress(0);
    else if (ph === 1) {
      const t = Math.min(1, (p - 0.16) / 0.37);
      setProgress(t >= 0.999 ? null : t * total);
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

  return (
    <section ref={wrap} id="street" className="golden-grade relative h-[420vh]">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* poster until the model is ready */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/project/velachery-34.jpg" alt="" className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${sample ? "opacity-0" : "opacity-100"}`} />
        {s && d && sample && (
          <div className="absolute inset-0">
            <TwinCanvas
              ref={twin}
              interactive={false}
              shift={wide ? 0.17 : 0}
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
            />
          </div>
        )}
        {/* soft vignette so text reads */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_88%_8%,rgba(255,186,105,.28),transparent_55%)] mix-blend-soft-light" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_80%_at_20%_40%,rgba(241,230,213,.82),rgba(241,230,213,.35)_45%,transparent_70%)]" />

        {/* step rail */}
        <ol className="absolute left-5 top-1/2 hidden -translate-y-1/2 space-y-3 md:block">
          {["01", "02", "03", "04", "05", "06", "07"].map((n) => (
            <li key={n} className={`font-mono text-[12px] transition-all duration-500 ${n === P.n ? "scale-125 font-bold text-[var(--p-accent)]" : "text-[var(--p-faint)]"}`}>
              {n}
            </li>
          ))}
        </ol>

        {/* headline card */}
        <div className="absolute inset-x-4 top-[16vh] md:left-16 md:right-auto md:w-[520px]">
          <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} className="hero-glass rounded-[28px] p-6 sm:p-8">
            <p className="p-kicker flex items-center gap-2">
              <MapPin size={12} /> Now live in Chennai · Indore
            </p>
            <h2 className="mt-3 font-serif text-[44px] leading-[0.98] tracking-[-0.02em] text-[var(--p-ink)] sm:text-[64px]">
              From an address
              <br />
              <span className="italic text-[var(--p-accent)]">to a permit.</span>
            </h2>
            <p className="mt-4 max-w-[42ch] text-[15px] leading-relaxed text-[var(--p-muted)]">Pin the plot, plan the house on its real street in 3D, check every building rule, and file with the authority. Then prove it was built that way.</p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href="/project" className="p-btn p-btn-accent h-11 px-5 text-[14px]">
                Start a project <ArrowRight size={16} />
              </Link>
              <a href="#story" className="p-btn h-11 px-5 text-[14px]">
                Watch it happen <ArrowDown size={16} />
              </a>
            </div>
          </motion.div>
        </div>

        {/* phase caption */}
        <div className="absolute bottom-8 right-4 w-[min(360px,calc(100%-32px))] md:right-10">
          <AnimatePresence mode="wait">
            <motion.div key={P.key} initial={{ opacity: 0, y: 16, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, filter: "blur(6px)" }} transition={{ duration: 0.5 }} className="hero-glass rounded-3xl p-5">
              <p className="font-mono text-[11px] text-[var(--p-accent)]">
                {P.n} · {phase + 1}/4
              </p>
              <p className="mt-1 text-[17px] font-semibold tracking-tight">{P.title}</p>
              <p className="mt-1 text-[13px] leading-snug text-[var(--p-muted)]">{P.body}</p>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-black/5">
                <motion.div className="h-full rounded-full bg-[var(--p-accent)]" animate={{ width: `${((phase + 1) / 4) * 100}%` }} />
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 text-[10.5px] text-[var(--p-muted)]">Live 3D · streets © OpenStreetMap contributors · sample plot</div>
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
