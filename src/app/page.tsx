"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { ArrowRight, Camera, Globe2, FileCheck2, Layers3, PencilRuler, PlayCircle, ScrollText, ShieldCheck, Sparkles } from "lucide-react";
import { CountUp, Glass, Logo, Ring, fadeUp, stagger } from "@/components/ui";
import { MemoRow } from "@/components/MemoRow";
import { StreetShowcase } from "@/components/StreetShowcase";
import { MEDIA, useMedia } from "@/lib/media";
import { listInspections } from "@/lib/store";
import type { Inspection } from "@/lib/types";
import { RULES } from "@/lib/rules/packs";
import { AsBuiltWatch } from "@/components/AsBuiltWatch";

const STEPS = [
  { icon: ScrollText, title: "Load the permit", body: "Floors, height, setbacks and use from the sanctioned plan." },
  { icon: Camera, title: "Walk around", body: "Six guided photos with GPS, time and a SHA-256 fingerprint each." },
  { icon: Layers3, title: "Two models, then rules", body: "Fable 5.2 proposes, Opus 5.5 re-checks blind, code applies the rule table." },
  { icon: FileCheck2, title: "A person signs", body: "Rule-cited memo. Disagreements go to a human, never a guess." },
];

export default function Home() {
  const [recent, setRecent] = useState<Inspection[]>([]);
  const [live, setLive] = useState<boolean | null>(null);
  useEffect(() => {
    listInspections().then(setRecent);
    fetch("/api/analyze")
      .then((r) => r.json())
      .then((d) => setLive(!!d.live))
      .catch(() => setLive(false));
  }, []);

  return (
    <motion.div variants={stagger(0.08)} initial="hidden" animate="show" className="space-y-5">
      <motion.header variants={fadeUp} className="flex items-center justify-between pt-2">
        <Logo />
        <span className="glass glass-pill flex items-center gap-2 px-3 py-1.5 text-xs text-muted">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: live ? "var(--mint)" : "var(--amber)", boxShadow: `0 0 10px ${live ? "var(--mint)" : "var(--amber)"}` }} />
          {live === null ? "Checking…" : live ? "Live models" : "Demo mode"}
        </span>
      </motion.header>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        {/* Hero */}
        <motion.section variants={fadeUp}>
          <Glass strong className="overflow-hidden p-6 sm:p-9">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-60 blur-3xl" style={{ background: "radial-gradient(circle, #ff6a8c, transparent 65%)" }} />
            <p className="eyebrow flex items-center gap-2">
              <Sparkles size={13} className="text-saffron" /> Proof
              <span className="font-serif text-[15px] normal-case tracking-normal text-ink/80 italic">pramāṇa</span> + check
            </p>
            <h1 className="mt-4 text-[40px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[58px]">
              Was it built
              <br />
              <span className="font-serif text-[46px] font-normal italic tracking-[-0.02em] text-brand sm:text-[66px]">the way it was sanctioned?</span>
            </h1>
            <p className="mt-5 max-w-[46ch] text-[15.5px] leading-relaxed text-muted">
              Walk around a building with your phone. Prach checks it against its permit and the state building rules, and hands you a memo that cites the exact rule each deviation breaks.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/project" className="btn-primary">
                <PencilRuler size={18} /> Start a building project <ArrowRight size={18} />
              </Link>
              <Link href="/studio" className="btn-ghost">
                <Globe2 size={18} /> 3D studio
              </Link>
              <Link href="/inspect" className="btn-ghost">
                Start an inspection
              </Link>
              <Link href="/inspect?demo=1" className="btn-ghost">
                <PlayCircle size={18} /> Run the demo
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-faint">
              <span className="flex items-center gap-1.5"><ShieldCheck size={14} /> Triage evidence, not an enforcement order</span>
              <span className="flex items-center gap-1.5"><Layers3 size={14} /> TN CDBR 2019 · MP BVN 2012 (partial)</span>
            </div>
          </Glass>
        </motion.section>

        {/* The audit number */}
        <motion.section variants={fadeUp}>
          <Glass className="flex h-full flex-col p-6 sm:p-7">
            <p className="eyebrow">Madhya Pradesh · 2018–21</p>
            <div className="mt-5 flex items-center gap-5">
              <Ring
                value={0.51}
                tone="rose"
                size={128}
                label={<span className="text-[30px] font-semibold tracking-tight"><CountUp to={51} />%</span>}
                sub={<span className="text-[10.5px] text-muted">deviated</span>}
              />
              <div>
                <div className="text-[34px] font-semibold leading-none tracking-tight">
                  <CountUp to={2} />
                  <span className="text-muted"> / </span>
                  <CountUp to={33018} duration={2} />
                </div>
                <p className="mt-2 text-sm leading-snug text-muted">building permissions were inspected after approval.</p>
              </div>
            </div>
            <p className="mt-5 text-[13px] leading-relaxed text-muted">
              Of 185 buildings auditors physically checked, <span className="text-ink">95 broke their permit</span>: missing fire-tender space, basement changes, extra floors (G+13 on a G+10 sanction).
            </p>
            <a href={RULES.cag_mp.source} target="_blank" rel="noreferrer" className="mt-auto pt-5 text-xs text-faint underline decoration-white/20 underline-offset-4 hover:text-muted">
              Source: CAG Report No. 5 of 2025
            </a>
          </Glass>
        </motion.section>
      </div>

      {/* Address → permit flow */}
      <motion.section variants={fadeUp}>
        <Link href="/project" className="group block">
          <Glass strong className="p-6 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="eyebrow">New · from address to permit</p>
                <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
                  Pin the plot, plan the house,
                  <span className="font-serif font-normal italic text-brand"> file for approval.</span>
                </h2>
                <p className="mt-3 max-w-[60ch] text-[14px] leading-relaxed text-muted">
                  Seven steps on the client&apos;s real street: frame the plot on satellite, read 100 m around it, get floor plans that fit (or upload yours), walk through the roof-off 3D twin, see what the rules allow and what they do not, then file with GCC, CMDA or Indore&apos;s IMC and track it to the permit.
                </p>
              </div>
              <span className="btn-primary w-fit">
                <PencilRuler size={18} /> Start a project <ArrowRight size={18} className="transition group-hover:translate-x-1" />
              </span>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2">
              {["velachery-top", "annanagar-34", "indore-top"].map((n) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={n} src={`/media/project/${n}.jpg`} alt="AI photoreal made from a Prach 3D project" className="aspect-[16/9] w-full rounded-2xl object-cover ring-1 ring-white/10" loading="lazy" />
              ))}
            </div>
            <ol className="mt-3 grid grid-cols-2 gap-2 text-[12.5px] sm:grid-cols-4 lg:grid-cols-7">
              {["Pin the address", "Frame the plot", "Read 100 m around", "Plan the building", "3D twin + 4D", "Rule check", "Submit + track"].map((t, i) => (
                <li key={t} className="rounded-2xl bg-white/[.05] px-3 py-3 ring-1 ring-white/10">
                  <span className="font-mono text-[11px] text-saffron">0{i + 1}</span>
                  <span className="mt-1 block font-medium text-ink">{t}</span>
                </li>
              ))}
            </ol>
          </Glass>
        </Link>
      </motion.section>

      {/* After the permit */}
      <motion.section variants={fadeUp} className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <AsBuiltWatch light={false} href="/inspect?demo=1" />
        <Glass className="flex flex-col justify-center p-6 sm:p-8">
          <p className="eyebrow">Then Prach keeps watching</p>
          <h2 className="mt-3 text-[26px] font-semibold leading-tight tracking-[-0.03em] sm:text-[30px]">
            The permit is the promise.
            <span className="font-serif font-normal italic text-brand"> The walk-around checks it.</span>
          </h2>
          <p className="mt-3 max-w-[46ch] text-[14px] leading-relaxed text-muted">
            The QR on every Prach permit opens a six-photo walk-around. Two vision models read the photos, code applies the rule table, and a person signs a memo that cites each deviation: an extra floor, a shop on a residential permit, a roofed terrace.
          </p>
          <Link href="/inspect?demo=1" className="btn-primary mt-5 w-fit">
            <PlayCircle size={18} /> See an as-built check
          </Link>
        </Glass>
      </motion.section>

      {/* Studio teaser */}
      <motion.section variants={fadeUp}>
        <Link href="/studio" className="group block">
          <Glass strong className="grid overflow-hidden p-1.5 lg:grid-cols-[1.1fr_1fr]">
            <div className="relative overflow-hidden rounded-[22px]">
              <StudioTeaserMedia />
            </div>
            <div className="flex flex-col justify-center p-6 sm:p-8">
              <p className="eyebrow">New · Prach Studio</p>
              <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-0.03em] sm:text-[34px]">
                Plan, sanction and inspect
                <span className="font-serif font-normal italic text-brand"> on the real city.</span>
              </h2>
              <p className="mt-3 max-w-[44ch] text-[14px] leading-relaxed text-muted">
                Drop a pin anywhere in India. Prach flies in over Google&apos;s 3D terrain, raises the street from OpenStreetMap, tests your building against TN CDBR 2019 rule by rule, issues the permit, then checks the as-built house against it.
              </p>
              <ul className="mt-5 grid grid-cols-2 gap-2 text-[12.5px] text-muted">
                {["Live site read", "Feasibility score", "Make-it-compliant", "Permit + QR hand-off", "Sun & shadow study", "As-built ghost overlay"].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 rounded-full bg-mint shadow-[0_0_8px_var(--mint)]" />
                    {t}
                  </li>
                ))}
              </ul>
              <span className="btn-primary mt-6 w-fit">
                <Globe2 size={18} /> Open the studio <ArrowRight size={18} className="transition group-hover:translate-x-1" />
              </span>
            </div>
          </Glass>
        </Link>
      </motion.section>

      {/* Street twin */}
      <motion.section variants={fadeUp}>
        <div className="mb-3 mt-2 flex items-end justify-between gap-3 px-1">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">A street, X-rayed against its permits</h2>
            <p className="text-[13px] text-muted">Cyan is what was sanctioned. Rose is what was built outside it. Hover any house.</p>
          </div>
          <span className="eyebrow hidden sm:block">real-time twin</span>
        </div>
        <Glass className="p-1.5">
          <StreetShowcase />
        </Glass>
      </motion.section>

      {/* How it works */}
      <motion.section variants={fadeUp}>
        <div className="mb-3 mt-2 flex items-end justify-between px-1">
          <h2 className="text-lg font-semibold tracking-tight">How a check works</h2>
          <span className="eyebrow">AI proposes · code verifies · person approves</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <motion.div key={s.title} whileHover={{ y: -4 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>
              <Glass className="h-full p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl" style={{ background: "linear-gradient(150deg, rgba(255,255,255,.18), rgba(255,255,255,.04))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.3)" }}>
                    <s.icon size={19} className="text-ink" />
                  </div>
                  <span className="font-mono text-[11px] text-faint">0{i + 1}</span>
                </div>
                <h3 className="mt-4 text-[15px] font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-1 text-[13px] leading-snug text-muted">{s.body}</p>
              </Glass>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* Recent */}
      <motion.section variants={fadeUp}>
        <div className="mb-3 mt-2 flex items-end justify-between px-1">
          <h2 className="text-lg font-semibold tracking-tight">Recent memos</h2>
          <Link href="/memos" className="text-xs text-muted hover:text-ink">See all</Link>
        </div>
        {recent.length === 0 ? (
          <Glass className="flex flex-col items-center gap-2 p-8 text-center">
            <p className="text-sm text-muted">No inspections on this device yet.</p>
            <Link href="/inspect?demo=1" className="text-sm font-medium text-brand">Try the demo walk-around →</Link>
          </Glass>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recent.slice(0, 4).map((i) => (
              <MemoRow key={i.id} i={i} />
            ))}
          </div>
        )}
      </motion.section>
    </motion.div>
  );
}

function StudioTeaserMedia() {
  const hasOrbit = useMedia(MEDIA.orbit);
  return hasOrbit ? (
    <>
      <video src={MEDIA.orbit} autoPlay muted loop playsInline className="aspect-video h-full w-full object-cover" />
      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[10px] text-white/80 backdrop-blur">AI illustration · Google Flow</span>
    </>
  ) : (
    <div className="aspect-video h-full w-full bg-[radial-gradient(circle_at_30%_30%,#8c6cff55,transparent_60%),radial-gradient(circle_at_70%_70%,#45e0ea44,transparent_60%)]" />
  );
}
