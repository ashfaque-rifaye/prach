"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Clock, Plus } from "lucide-react";
import { Logo } from "@/components/Icon3D";
import { UserChip } from "@/components/UserChip";
import { getSession, userKey } from "@/lib/auth/session";
import { PLACES } from "@/lib/project/places";
import { useFilings, type FilingStatus } from "@/lib/project/filings";
import type { ProjectState } from "@/lib/project/project";

const STEP_LABEL: Record<string, string> = { pin: "Pin", frame: "Frame", site: "Site", plan: "Plan", twin: "3D", rules: "Rules", submit: "Approval" };
const STATUS: Record<FilingStatus, [string, string]> = {
  submitted: ["Submitted", "#6e5c4a"],
  "in-review": ["In scrutiny", "#2a6fd6"],
  query: ["Query raised", "#c07f0c"],
  approved: ["Approved", "#23875c"],
  rejected: ["Rejected", "#d63c52"],
};

function draft(): { state: ProjectState; step: string } | null {
  try {
    const raw = localStorage.getItem(userKey("prach-project-v2"));
    if (!raw) return null;
    const j = JSON.parse(raw) as { state: ProjectState; step: string };
    return j.state ? j : null;
  } catch {
    return null;
  }
}

export default function Projects() {
  const s = getSession();
  const filings = useFilings().filter((f) => f.userId === s?.id);
  const d = draft();
  const place = d ? PLACES.find((p) => p.id === d.state.placeId) : null;
  const first = s?.name.split(" ")[0] ?? "";
  return (
    <div className="proj -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] min-h-[100svh] w-screen px-4 pb-20 md:px-10">
      <header className="mx-auto flex max-w-[1100px] items-center gap-3 py-4">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
          <Logo size={30} /> Prach
        </Link>
        <Link href="/project?new=1" className="p-btn p-btn-primary ml-auto h-9 px-4 text-[13px]">
          <Plus size={14} /> New project
        </Link>
        <UserChip />
      </header>

      <div className="mx-auto max-w-[1100px]">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="pt-8">
          <p className="p-kicker">{s?.org}</p>
          <h1 className="mt-2 font-serif text-[52px] leading-none">Namaste, {first}.</h1>
          <p className="mt-2 max-w-[56ch] text-[14px] text-[var(--p-muted)]">Your drafts, your filed applications and where each one stands with the authority.</p>
        </motion.div>

        {/* continue */}
        <section className="mt-8 grid gap-4 md:grid-cols-[1.4fr_1fr]">
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} className="relative overflow-hidden rounded-[26px] bg-[var(--p-ink)] p-6 text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={place?.photo ?? "/media/project/indore-34.jpg"} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#140d07] via-[#140d07]/70 to-transparent" />
            <div className="relative">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#ffcfb8]">{d ? `Draft · at ${STEP_LABEL[d.step] ?? d.step}` : "No draft yet"}</p>
              <p className="mt-2 font-serif text-[34px] leading-[1.02]">{d ? (place?.title ?? "Your own plot") : "Start with your address"}</p>
              <p className="mt-1 max-w-[44ch] text-[13px] opacity-80">{d ? d.state.address : "Pin the plot, frame it with its four GPS corners, and Prach takes it from there."}</p>
              <Link href={d ? "/project" : "/project?new=1"} className="p-btn mt-5 h-10 bg-white text-[13px] text-[var(--p-ink)]">
                {d ? "Continue" : "Start a project"} <ArrowRight size={14} />
              </Link>
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="rounded-[26px] bg-white/70 p-5 ring-1 ring-black/5">
            <p className="flex items-center gap-2 text-[14px] font-semibold">
              <Clock size={15} /> Filed applications
            </p>
            {filings.length === 0 ? (
              <p className="mt-3 text-[13px] text-[var(--p-muted)]">Nothing filed yet. File from step 7 and it appears here, with every decision the officer makes.</p>
            ) : (
              <ul className="mt-3 divide-y divide-black/5">
                {filings.map((f) => {
                  const [label, c] = STATUS[f.status];
                  return (
                    <li key={f.id}>
                      <Link href="/project" className="flex items-center gap-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-mono text-[12px]">{f.id}</span>
                          <span className="block truncate text-[12px] text-[var(--p-muted)]">{f.decisions.slice(-1)[0]?.text}</span>
                        </span>
                        <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white" style={{ background: c }}>
                          {label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </motion.div>
        </section>

        {/* samples */}
        <section className="mt-12">
          <p className="p-kicker">Open a sample</p>
          <h2 className="mt-1 font-serif text-[34px] leading-none">Madhya Pradesh first</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {PLACES.map((p, k) => (
              <motion.div key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + k * 0.05 }}>
                <Link href={`/project?place=${p.id}&step=3d`} className="group block overflow-hidden rounded-[22px] bg-[var(--p-card)] ring-1 ring-black/5 transition hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-28px_rgba(60,40,20,.55)]">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.photo} alt="" className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.05]" />
                    <span className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${p.region === "indore" ? "bg-[#e8501e] text-white" : "hero-glass"}`}>{p.region === "indore" ? "Madhya Pradesh" : "Tamil Nadu"}</span>
                  </div>
                  <div className="p-4">
                    <p className="p-kicker">{p.area}</p>
                    <p className="mt-1 text-[15px] font-semibold">{p.title}</p>
                    <p className="mt-2 flex items-center justify-between text-[12px] font-semibold text-[var(--p-muted)]">
                      {p.route} <ArrowUpRight size={14} />
                    </p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
