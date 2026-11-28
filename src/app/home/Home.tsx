"use client";

import { Icon3D, Logo } from "@/components/Icon3D";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, MapPin, ShieldCheck, Sparkles } from "lucide-react";
import { PLACES } from "@/lib/project/places";
import { RULES } from "@/lib/rules/packs";
import { CountUp } from "@/components/ui";
import { AsBuiltWatch } from "@/components/AsBuiltWatch";
import { StoryReel } from "./StoryReel";
import { HeroFilm } from "./HeroFilm";
import { Welcome } from "./Welcome";
import { useSample } from "./useSample";

const HeroCity = dynamic(() => import("./HeroCity").then((m) => m.HeroCity), {
  ssr: false,
  loading: () => (
    <section className="relative h-[100svh]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/media/project/velachery-34.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
    </section>
  ),
});

const rise = { initial: { opacity: 0, y: 40 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: "-80px" }, transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] as const } };

export default function Home() {
  const sample = useSample("velachery");
  return (
    <div className="proj relative -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] w-screen overflow-x-clip">
      {/* nav */}
      <header className="fixed inset-x-0 top-3 z-50 flex justify-center px-3">
        <nav className="hero-glass flex w-full max-w-[1100px] items-center gap-1 rounded-full py-1.5 pl-4 pr-1.5">
          <Link href="/" className="mr-3 flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Logo size={30} />
            Prach
          </Link>
          {[
            ["#story", "How it works"],
            ["#places", "Places"],
            ["/authority", "Officer desk"],
            ["/inspect", "As-built check"],
            ["/rules", "Rules"],
          ].map(([h, l]) => (
            <a key={h} href={h} className="hidden rounded-full px-3 py-2 text-[13px] text-[var(--p-muted)] hover:bg-white/60 hover:text-[var(--p-ink)] md:block">
              {l}
            </a>
          ))}
          <Link href="/project" className="p-btn p-btn-primary ml-auto h-9 px-4 text-[13px]">
            Start a project <ArrowRight size={14} />
          </Link>
        </nav>
      </header>

      <Welcome />
      <HeroFilm />

      <HeroCity sample={sample} />

      {/* proof strip */}
      <section className="relative z-10 -mt-[1px] bg-[var(--p-bg)] px-4 py-16 md:px-10">
        <motion.div {...rise} className="mx-auto grid max-w-[1100px] gap-4 md:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <p className="p-kicker">Why this matters</p>
            <h2 className="mt-2 font-serif text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[52px]">
              Permits take months.
              <br />
              <span className="italic text-[var(--p-accent)]">Nobody checks what gets built.</span>
            </h2>
          </div>
          <div className="hero-glass rounded-3xl p-6">
            <p className="font-mono text-[44px] font-semibold leading-none text-[var(--p-fail)]">
              <CountUp to={51} />%
            </p>
            <p className="mt-2 text-[13px] leading-snug text-[var(--p-muted)]">of buildings auditors physically checked in Madhya Pradesh broke their permit.</p>
          </div>
          <div className="hero-glass rounded-3xl p-6">
            <p className="font-mono text-[44px] font-semibold leading-none">
              <CountUp to={2} /> <span className="text-[20px] text-[var(--p-muted)]">of</span> <CountUp to={33018} duration={2} />
            </p>
            <p className="mt-2 text-[13px] leading-snug text-[var(--p-muted)]">
              permissions were inspected after approval, 2018–21.{" "}
              <a href={RULES.cag_mp.source} target="_blank" rel="noreferrer" className="underline decoration-black/20 underline-offset-2">
                CAG Report 5 of 2025
              </a>
            </p>
          </div>
        </motion.div>
      </section>

      <StoryReel sample={sample} />

      {/* places */}
      <section id="places" className="px-4 py-20 md:px-10">
        <div className="mx-auto max-w-[1100px]">
          <motion.div {...rise} className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="p-kicker">Three real streets</p>
              <h2 className="mt-2 font-serif text-[40px] leading-none sm:text-[52px]">Open a project</h2>
            </div>
            <p className="max-w-[46ch] text-[14px] text-[var(--p-muted)]">Real streets and neighbours from OpenStreetMap; the plots, owners and survey numbers are samples. Two states, three different approval routes.</p>
          </motion.div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PLACES.map((p, k) => (
              <motion.div key={p.id} {...rise} transition={{ ...rise.transition, delay: k * 0.08 }}>
                <Link href={`/project?place=${p.id}&step=3d`} className="group block overflow-hidden rounded-[26px] bg-[var(--p-card)] shadow-[0_24px_60px_-30px_rgba(60,40,20,.5)] ring-1 ring-black/5">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.photo} alt={`AI photoreal of the ${p.area} sample project`} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.06]" />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/media/project/${p.id}-top.jpg`} alt="" className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-700 group-hover:opacity-100" />
                    <span className="hero-glass absolute left-3 top-3 rounded-full px-3 py-1 text-[11px] font-semibold">{p.region === "indore" ? "Madhya Pradesh" : "Tamil Nadu"}</span>
                  </div>
                  <div className="p-5">
                    <p className="p-kicker">{p.area}</p>
                    <p className="mt-1 text-[18px] font-semibold tracking-tight">{p.title}</p>
                    <p className="mt-1 text-[13px] leading-snug text-[var(--p-muted)]">{p.brief}</p>
                    <p className="mt-3 flex items-center justify-between text-[12.5px] font-semibold">
                      {p.route}
                      <ArrowUpRight size={16} className="transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* both sides */}
      <section className="px-4 py-12 md:px-10">
        <div className="mx-auto grid max-w-[1100px] gap-4 md:grid-cols-2">
          <motion.div {...rise} className="relative overflow-hidden rounded-[30px] p-8 text-[#fbf8f2]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/project/annanagar-top.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1b1a17] via-[#1b1a17]/70 to-[#1b1a17]/20" />
            <div className="relative">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#f6f1e8]/95 shadow-[0_8px_24px_-10px_rgba(0,0,0,.5)] ring-1 ring-white/40"><Icon3D name="owners" size={50} /></span>
              <h3 className="mt-16 font-serif text-[36px] leading-none">For owners & architects</h3>
              <p className="mt-2 max-w-[40ch] text-[14px] opacity-85">Frame, plan, see it in 3D, fix every rule before filing, and track the file to the permit.</p>
              <Link href="/project" className="p-btn mt-5 h-10 bg-white/90 text-[13px]">
                Start a project <ArrowRight size={14} />
              </Link>
            </div>
          </motion.div>
          <motion.div {...rise} className="relative overflow-hidden rounded-[30px] bg-[#1f3a5f] p-8 text-white">
            <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#5b8bd6]/30 blur-3xl" />
            <div className="relative z-10 sm:max-w-[50%]">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#f6f1e8]/95 shadow-[0_8px_24px_-10px_rgba(0,0,0,.5)] ring-1 ring-white/40"><Icon3D name="authority" size={50} /></span>
              <div className="mt-6 space-y-2">
                {["Auto-scrutiny · 88%", "Site inspection · 6 checks", "Approve · Query · Reject"].map((x, k) => (
                  <motion.div key={x} initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.2 + k * 0.12 }} className="w-fit rounded-full bg-white/12 px-3.5 py-1.5 text-[12.5px] ring-1 ring-white/20 backdrop-blur">
                    {x}
                  </motion.div>
                ))}
              </div>
              <h3 className="mt-6 font-serif text-[36px] leading-none">For the authority</h3>
              <p className="mt-2 max-w-[40ch] text-[14px] opacity-85">Drawings, the 3D model, rule checks with clauses, documents and a site checklist — and a decision the applicant sees instantly.</p>
              <Link href="/authority" className="p-btn mt-5 h-10 bg-white text-[13px] text-[#1f3a5f]">
                Open the officer desk <ArrowRight size={14} />
              </Link>
            </div>
            <OfficerPeek />
          </motion.div>
        </div>
      </section>

      {/* after the permit */}
      <section className="px-4 py-16 md:px-10">
        <div className="mx-auto grid max-w-[1100px] items-center gap-6 md:grid-cols-[1.1fr_1fr]">
          <motion.div {...rise}>
            <AsBuiltWatch href="/inspect?demo=1" />
          </motion.div>
          <motion.div {...rise}>
            <p className="p-kicker">After the permit</p>
            <h2 className="mt-2 font-serif text-[40px] leading-[1.02] sm:text-[48px]">
              The permit is the promise.
              <br />
              <span className="italic text-[var(--p-accent)]">The walk-around checks it.</span>
            </h2>
            <p className="mt-3 max-w-[46ch] text-[14px] leading-relaxed text-[var(--p-muted)]">Scan the permit&apos;s QR on site. Six guided photos; two AI models read them, code applies the rule table, and a person signs a memo that cites every deviation.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/inspect?demo=1" className="p-btn p-btn-primary h-10 text-[13px]">
                <Icon3D name="asbuilt" size={22} className="-my-1 -ml-1" /> Run the demo check
              </Link>
              <Link href="/memos" className="p-btn h-10 text-[13px]">
                <Icon3D name="submit" size={22} className="-my-1 -ml-1" /> Sample memos
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* trust + footer */}
      <footer className="px-4 pb-14 pt-10 md:px-10">
        <div className="mx-auto max-w-[1100px] rounded-[30px] bg-[var(--p-ink)] p-8 text-[#fbf8f2] md:p-10">
          <div className="grid gap-8 md:grid-cols-[1.4fr_1fr_1fr]">
            <div>
              <p className="flex items-center gap-3 font-serif text-[34px] leading-none">
                <Logo size={44} /> Prach
              </p>
              <p className="mt-2 max-w-[40ch] text-[13px] opacity-70">From an address to a building permit, and proof it was built that way.</p>
              <Link href="/project" className="p-btn p-btn-accent mt-5 h-10 text-[13px]">
                Start a project <ArrowRight size={14} />
              </Link>
            </div>
            <div className="space-y-2 text-[13px]">
              <p className="text-[11px] uppercase tracking-[.14em] opacity-50">Product</p>
              {[
                ["/project", "Project flow"],
                ["/authority", "Officer desk"],
                ["/inspect", "As-built check"],
                ["/studio", "City 3D studio"],
                ["/memos", "Memos"],
              ].map(([h, l]) => (
                <Link key={h} href={h} className="block opacity-80 hover:opacity-100">
                  {l}
                </Link>
              ))}
            </div>
            <div className="space-y-2 text-[12.5px] opacity-80">
              <p className="text-[11px] uppercase tracking-[.14em] opacity-60">What is real</p>
              <p className="flex gap-2">
                <ShieldCheck size={14} className="mt-0.5 shrink-0" /> Rule checks are deterministic and cite their clause.
              </p>
              <p className="flex gap-2">
                <MapPin size={14} className="mt-0.5 shrink-0" /> Streets: OpenStreetMap; imagery and search: Google.
              </p>
              <p className="flex gap-2">
                <Sparkles size={14} className="mt-0.5 shrink-0" /> Photoreal images and films are AI illustrations.
              </p>
              <Link href="/rules" className="inline-flex items-center gap-1 font-semibold">
                See the rule tables <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

/** A glass slice of the officer desk: the file, its auto-scrutiny and the three decisions. */
function OfficerPeek() {
  const rows: [string, "pass" | "review" | "fail"][] = [
    ["Height 7.2 m ≤ 12 m", "pass"],
    ["FSI 1.32 ≤ 2.00", "pass"],
    ["Front setback 1.5 m", "pass"],
    ["Airport NOC zone", "review"],
    ["Bedroom 2 light & air", "pass"],
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 30, rotate: 2 }}
      whileInView={{ opacity: 1, y: 0, rotate: -3 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
      className="pointer-events-none absolute -right-6 top-8 hidden w-[56%] max-w-[300px] rounded-2xl border border-white/25 bg-white/12 p-4 shadow-[0_30px_60px_-20px_rgba(0,0,0,.6)] backdrop-blur-xl sm:block"
    >
      <div className="flex items-center justify-between">
        <p className="font-mono text-[10px] uppercase tracking-[.14em] text-white/70">GCC · File 842186</p>
        <span className="rounded-full bg-[#2f9e6f] px-2 py-0.5 text-[10px] font-semibold">Live</span>
      </div>
      <p className="mt-1 text-[14px] font-semibold">Family home, G+1 · Velachery</p>
      <div className="mt-3 flex items-center gap-3">
        <div className="relative grid h-14 w-14 place-items-center rounded-full" style={{ background: "conic-gradient(#7fd3a8 317deg, rgba(255,255,255,.15) 0)" }}>
          <div className="grid h-11 w-11 place-items-center rounded-full bg-[#1f3a5f] font-mono text-[13px] font-semibold">88%</div>
        </div>
        <p className="text-[11.5px] leading-snug text-white/80">Auto-scrutiny passed 22 of 25 rules. 1 to confirm on site.</p>
      </div>
      <ul className="mt-3 space-y-1.5">
        {rows.map(([t, st], k) => (
          <motion.li key={t} initial={{ opacity: 0, x: 12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: 0.4 + k * 0.1 }} className="flex items-center gap-2 rounded-lg bg-white/8 px-2.5 py-1.5 text-[11.5px]">
            <span className={`h-2 w-2 rounded-full ${st === "pass" ? "bg-[#7fd3a8]" : st === "review" ? "bg-[#f3c46a]" : "bg-[#ff8a8a]"}`} />
            {t}
          </motion.li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[11px] font-semibold">
        <span className="rounded-lg bg-[#2f9e6f] py-1.5">Approve</span>
        <span className="rounded-lg bg-white/15 py-1.5">Query</span>
        <span className="rounded-lg bg-white/10 py-1.5 text-white/70">Reject</span>
      </div>
    </motion.div>
  );
}
