"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Check, CircleAlert, LogIn, UserPlus } from "lucide-react";
import { useSession } from "@/lib/auth/session";

const EASE = [0.16, 1, 0.3, 1] as const;

/** Where "Start a project" goes: sign up first, then the dashboard. */
export function useStartHref() {
  const s = useSession();
  if (!s) return "/login?mode=signup&next=%2Fprojects";
  return s.role === "officer" ? "/authority" : "/projects";
}

/**
 * Projects live behind an account. Signed out, this shows what the
 * dashboard holds and asks you to sign up; signed in, it takes you there.
 */
export function DashboardTeaser() {
  const s = useSession();
  const first = s?.name.replace(/^(Er|Ar|Dr)\.\s*/i, "").split(" ")[0];
  const steps = ["Pin", "Frame", "Site", "Plan", "3D", "Rules", "File"];
  return (
    <section id="dashboard" className="px-4 py-24 md:px-10">
      <div className="mx-auto grid max-w-[1180px] items-center gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 0.8, ease: EASE }}>
          <p className="p-kicker">Your own desk</p>
          <h2 className="mt-2 font-serif text-[44px] leading-[0.98] sm:text-[60px]">{s ? `Welcome back, ${first}.` : "Every project lives on your dashboard."}</h2>
          <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-[var(--p-muted)]">
            {s
              ? s.role === "officer"
                ? "Your inbox is waiting: files already checked against the rules, with the 3D model and a site checklist."
                : "Pick up where you left off: your plot, its rule check, the documents still missing and every move the officer makes."
              : "Create an account with your mobile number. A two-minute setup asks what you're building, then your dashboard tracks the plot, the plan, every rule, the documents and the permit."}
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            {s ? (
              <Link href={s.role === "officer" ? "/authority" : "/projects"} className="p-btn p-btn-primary h-12 px-6 text-[14px]">
                {s.role === "officer" ? "Open my desk" : "Go to my dashboard"} <ArrowRight size={15} />
              </Link>
            ) : (
              <>
                <Link href="/login?mode=signup&next=%2Fprojects" className="p-btn p-btn-primary h-12 px-6 text-[14px]">
                  <UserPlus size={16} /> Create an account
                </Link>
                <Link href="/login?next=%2Fprojects" className="p-btn h-12 bg-white/80 px-6 text-[14px] ring-1 ring-black/10">
                  <LogIn size={16} /> Log in
                </Link>
              </>
            )}
          </div>
          {!s && <p className="mt-3 text-[12.5px] text-[var(--p-muted)]">Judges: log in with the demo number to see a filled-in project.</p>}
        </motion.div>

        {/* a live sketch of the dashboard, not a screenshot */}
        <motion.div initial={{ opacity: 0, y: 40, rotateX: 8 }} whileInView={{ opacity: 1, y: 0, rotateX: 0 }} viewport={{ once: true, margin: "-80px" }} transition={{ duration: 1, ease: EASE }} className="relative [perspective:1400px]">
          <div className="absolute -inset-10 -z-10 rounded-full bg-[radial-gradient(closest-side,rgba(232,80,30,.18),transparent)] blur-2xl" />
          <div className="grid grid-cols-6 gap-3 rounded-[30px] bg-white/45 p-3 shadow-[0_50px_120px_-50px_rgba(60,35,15,.6)] ring-1 ring-black/5 backdrop-blur">
            <div className="col-span-4 rounded-[22px] bg-[radial-gradient(120%_100%_at_80%_10%,#2a1d14,#120c08_70%)] p-5 text-white">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#ffcfb8]">Your project · at Rules</p>
              <p className="mt-1.5 font-serif text-[26px] leading-none">Two-family home, G+1</p>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[
                  ["1,497", "sq ft"],
                  ["G+1", "6.5 m"],
                  ["2", "homes"],
                ].map(([a, b]) => (
                  <div key={b}>
                    <p className="font-serif text-[24px] leading-none">{a}</p>
                    <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-white/50">{b}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex gap-1">
                {steps.map((x, k) => (
                  <div key={x} className="flex-1">
                    <motion.div initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ delay: 0.4 + k * 0.08, duration: 0.4 }} className={`h-1.5 origin-left rounded-full ${k < 5 ? "bg-[#7fd3a8]" : k === 5 ? "bg-[#e8501e]" : "bg-white/15"}`} />
                    <p className="mt-1 font-mono text-[8.5px] uppercase text-white/50">{x}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="col-span-2 flex flex-col items-center justify-center rounded-[22px] bg-white/80 p-4">
              <svg width="92" height="92" viewBox="0 0 92 92" className="-rotate-90">
                <circle cx="46" cy="46" r="38" fill="none" stroke="rgba(31,22,14,.08)" strokeWidth="8" />
                <motion.circle cx="46" cy="46" r="38" fill="none" stroke="#e8501e" strokeWidth="8" strokeLinecap="round" strokeDasharray={239} initial={{ strokeDashoffset: 239 }} whileInView={{ strokeDashoffset: 239 * 0.23 }} viewport={{ once: true }} transition={{ delay: 0.5, duration: 1.4, ease: EASE }} />
              </svg>
              <p className="-mt-[62px] mb-[38px] font-serif text-[24px]">77%</p>
              <p className="text-center font-mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--p-muted)]">permit-ready</p>
            </div>
            <div className="col-span-3 rounded-[22px] bg-white/80 p-4">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#5b4a3a]">Getting permit-ready · 4/7</p>
              {["Pin the address", "Frame · 4 GPS corners", "Choose a plan", "Clear every rule"].map((t, k) => (
                <p key={t} className="mt-2 flex items-center gap-2 text-[12px]">
                  <span className={`grid h-4 w-4 place-items-center rounded-full ${k < 3 ? "bg-[#23875c] text-white" : "bg-[#e8501e] text-white"}`}>{k < 3 ? <Check size={9} /> : <span className="text-[8px]">4</span>}</span>
                  <span className={k < 3 ? "text-[var(--p-muted)] line-through decoration-black/20" : "font-semibold"}>{t}</span>
                </p>
              ))}
            </div>
            <div className="col-span-3 rounded-[22px] bg-white/80 p-4">
              <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#5b4a3a]">Rule check · MP 2012</p>
              {[
                ["Ground coverage", "75% · ≤ 50%", "#d63c52"],
                ["Floor area ratio", "confirm", "#c07f0c"],
                ["Airport height", "confirm on NOCAS", "#c07f0c"],
              ].map(([a, b, c]) => (
                <p key={a} className="mt-2 flex items-center gap-2 text-[12px]">
                  <CircleAlert size={12} style={{ color: c }} /> <b>{a}</b> <span className="truncate text-[var(--p-muted)]">{b}</span>
                </p>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
