"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, Box, Check, CircleAlert, Clock, FileCheck2, IndianRupee, MapPin, Plus, Ruler, Sparkles, X } from "lucide-react";
import { Icon3D, Logo } from "@/components/Icon3D";
import { UserChip } from "@/components/UserChip";
import { RealHouse } from "@/components/RealHouse";
import { LiveTwin } from "./LiveTwin";
import { useSession, userKey } from "@/lib/auth/session";
import { PLACES } from "@/lib/project/places";
import { useFilings, type FilingStatus } from "@/lib/project/filings";
import { derive, type ProjectState } from "@/lib/project/project";

const EASE = [0.22, 1, 0.36, 1] as const;
const ORDER = ["pin", "frame", "site", "plan", "twin", "rules", "submit"] as const;
const STEP_LABEL: Record<string, string> = { pin: "Pin", frame: "Frame", site: "Site", plan: "Plan", twin: "3D", rules: "Rules", submit: "File", build: "After the permit" };
const STEP_URL: Record<string, string> = { pin: "pin", frame: "frame", site: "site", plan: "plan", twin: "3d", rules: "rules", submit: "approval", build: "after" };
const STATUS: Record<FilingStatus, [string, string]> = {
  submitted: ["Submitted", "#6e5c4a"],
  "in-review": ["In scrutiny", "#2a6fd6"],
  query: ["Query raised", "#c07f0c"],
  approved: ["Approved", "#23875c"],
  rejected: ["Rejected", "#d63c52"],
};
const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

function readDraft(): { state: ProjectState; step: string } | null {
  try {
    const raw = localStorage.getItem(userKey("prach-project-v2"));
    if (!raw) return null;
    const j = JSON.parse(raw) as { state: ProjectState; step: string };
    return j.state ? j : null;
  } catch {
    return null;
  }
}

/** Small surface for a dashboard block: no heavy card, a hairline and a label. */
function Block({ title, icon, right, children, className = "", delay = 0 }: { title: string; icon?: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5, ease: EASE }} className={`rounded-[24px] bg-white/55 p-5 ring-1 ring-black/[.06] backdrop-blur ${className}`}>
      <header className="mb-3 flex items-center gap-2">
        {icon && <span className="text-[var(--p-accent-2)]">{icon}</span>}
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5b4a3a]">{title}</h3>
        <span className="ml-auto">{right}</span>
      </header>
      {children}
    </motion.section>
  );
}

function Ring({ pct, size = 112 }: { pct: number; size?: number }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(31,22,14,.08)" strokeWidth="9" />
      <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#rg)" strokeWidth="9" strokeLinecap="round" strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - pct / 100) }} transition={{ duration: 1.2, ease: EASE }} />
      <defs>
        <linearGradient id="rg" x1="0" x2="1">
          <stop offset="0" stopColor="#e8501e" />
          <stop offset="1" stopColor="#23875c" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Projects() {
  const s = useSession();
  const q = useSearchParams();
  const fresh = q.get("welcome") === "1";
  const [hideWelcome, setHideWelcome] = useState(false);
  const filings = useFilings().filter((f) => f.userId === s?.id);
  const [draft] = useState(readDraft);
  const [now] = useState(() => Date.now());
  const d = useMemo(() => (draft ? derive(draft.state) : null), [draft]);
  const place = draft ? PLACES.find((p) => p.id === draft.state.placeId) : null;
  const docKey = userKey("prach-docs-v1");
  const [docs, setDocs] = useState<Record<string, boolean>>(() => {
    // Documents attached in the project's File step count here too.
    const fromProject = Object.fromEntries(Object.entries(draft?.state.docs ?? {}).filter(([, v]) => !!v).map(([k]) => [k, true]));
    try {
      return { ...fromProject, ...JSON.parse(localStorage.getItem(docKey) || "{}") };
    } catch {
      return fromProject;
    }
  });
  if (!s) return null;
  const first = s.name.replace(/^(Er|Ar|Dr)\.\s*/i, "").split(" ")[0];
  const pf = s.profile ?? {};
  // stage 8 ("build", after the permit) sits past the seven-step bar: show all seven as done.
  const stepIdx = draft ? (draft.step === "build" ? ORDER.length : Math.max(0, ORDER.indexOf(draft.step as (typeof ORDER)[number]))) : -1;
  const checks = d?.feas.checks ?? [];
  const pass = checks.filter((c) => c.status === "pass").length;
  const fail = checks.filter((c) => c.status === "fail").length;
  const review = checks.filter((c) => c.status === "review").length;
  const ready = checks.length ? Math.round((pass / checks.length) * 100) : 0;
  const filed = filings.length > 0;
  const tasks = [
    { t: "Create your account", done: true },
    { t: "Pin the address", done: stepIdx >= 1 },
    { t: "Frame the plot · 4 GPS corners", done: stepIdx >= 2 },
    { t: "Choose a plan", done: stepIdx >= 4 },
    { t: "Clear every rule", done: !!d && fail === 0 && stepIdx >= 5 },
    { t: "Gather the documents", done: !!d && d.route.documents.filter((x) => x.required && !x.generated).every((x) => docs[x.id]) },
    { t: "File with the authority", done: filed },
  ];
  const doneN = tasks.filter((t) => t.done).length;
  const fees = d?.route.fees.reduce((a, f) => a + (f.amount ?? 0), 0) ?? 0;
  const toggleDoc = (id: string) => {
    const n = { ...docs, [id]: !docs[id] };
    setDocs(n);
    try {
      localStorage.setItem(docKey, JSON.stringify(n));
    } catch {}
  };
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  const next = !draft ? { t: "Pin your plot's address", href: "/project?new=1" } : fail > 0 && stepIdx >= 5 ? { t: `Fix ${fail} rule ${fail === 1 ? "issue" : "issues"}`, href: "/project?step=rules" } : { t: `Continue at ${STEP_LABEL[draft.step] ?? "your step"}`, href: `/project?step=${STEP_URL[draft.step] ?? "pin"}` };

  return (
    <div className="proj -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] min-h-[100svh] w-screen px-4 pb-20 md:px-8">
      <header className="mx-auto flex max-w-[1240px] items-center gap-3 py-4">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
          <Logo size={30} /> Prach
        </Link>
        <nav className="ml-6 hidden items-center gap-1 text-[13px] font-semibold text-[var(--p-muted)] md:flex">
          {[
            ["#overview", "Overview"],
            ["#applications", "Applications"],
            ["#documents", "Documents"],
            ["#samples", "Samples"],
          ].map(([h, t]) => (
            <a key={h} href={h} className="rounded-full px-3 py-1.5 hover:bg-white/70 hover:text-[var(--p-ink)]">
              {t}
            </a>
          ))}
        </nav>
        <Link href="/project?new=1" className="p-btn p-btn-primary ml-auto h-9 px-4 text-[13px]">
          <Plus size={14} /> New project
        </Link>
        <UserChip />
      </header>

      <div id="overview" className="mx-auto max-w-[1240px]">
        {fresh && !hideWelcome && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="mt-2 flex items-center gap-3 rounded-2xl bg-[#fff1e6] px-4 py-3 text-[13.5px] text-[#7a3a14] ring-1 ring-[#f6cfae]">
            <Sparkles size={16} /> <b>Your account is ready.</b> Start with the address — Prach takes it from there, one step at a time.
            <button onClick={() => setHideWelcome(true)} className="ml-auto opacity-60 hover:opacity-100" aria-label="Dismiss">
              <X size={15} />
            </button>
          </motion.div>
        )}

        {/* greeting + the one thing to do next */}
        <div className="mt-6 grid items-end gap-6 md:grid-cols-[1fr_auto]">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ ease: EASE }}>
            <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--p-muted)]">{today}</p>
            <h1 className="mt-2 font-serif text-[56px] leading-[0.95] tracking-[-0.01em]">Namaste, {first}.</h1>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[12px] font-semibold">
              {[s.org, pf.city ?? s.city, pf.building && { home: "Home for the family", rent: "Home + rental floor", flats: "Flats", extension: "Adding a floor" }[pf.building], pf.floors && (pf.floors === 1 ? "G" : `G+${pf.floors - 1}`), pf.guide && `Guide: ${pf.guide}`]
                .filter(Boolean)
                .map((x) => (
                  <span key={String(x)} className="rounded-full bg-white/70 px-2.5 py-1 ring-1 ring-black/5">
                    {x}
                  </span>
                ))}
            </div>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08, ease: EASE }}>
            <Link href={next.href} className="group flex items-center gap-4 rounded-full bg-[var(--p-ink)] py-2 pl-5 pr-2 text-white shadow-[0_18px_40px_-18px_rgba(20,13,7,.8)]">
              <span>
                <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-[#ffcfb8]">Next best step</span>
                <span className="block text-[15px] font-semibold">{next.t}</span>
              </span>
              <span className="grid h-11 w-11 place-items-center rounded-full bg-[var(--p-accent)] transition group-hover:translate-x-0.5">
                <ArrowRight size={17} />
              </span>
            </Link>
          </motion.div>
        </div>

        {/* project stage + readiness */}
        <div className="mt-6 grid gap-4 lg:grid-cols-12">
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05, ease: EASE }} className="relative overflow-hidden rounded-[28px] bg-[radial-gradient(120%_100%_at_80%_10%,#2a1d14,#120c08_70%)] text-white lg:col-span-8">
            <div className="grid min-h-[360px] md:grid-cols-[1fr_1.1fr]">
              <div className="relative z-10 flex flex-col p-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#ffcfb8]">{draft ? `Your project · at ${STEP_LABEL[draft.step] ?? draft.step}` : "No project yet"}</p>
                <h2 className="mt-2 font-serif text-[36px] leading-[1.02]">{draft ? (place?.title ?? "Your own plot") : "Your house starts with an address"}</h2>
                <p className="mt-2 flex items-start gap-1.5 text-[13px] text-white/70">
                  <MapPin size={14} className="mt-0.5 shrink-0" /> {draft ? draft.state.address : "Pin the plot on the satellite map, frame its four GPS corners, and the rest follows."}
                </p>
                {draft && d && (
                  <dl className="mt-5 grid grid-cols-3 gap-3">
                    {[
                      [`${Math.round(d.feas.plotM2 * 10.7639).toLocaleString("en-IN")}`, "sq ft plot"],
                      [draft.state.proposal.storeys === 1 ? "G" : `G+${draft.state.proposal.storeys - 1}`, `${d.feas.heightM.toFixed(1)} m high`],
                      [String(draft.state.proposal.units), draft.state.proposal.units === 1 ? "home" : "homes"],
                    ].map(([a, b]) => (
                      <div key={b}>
                        <dt className="font-serif text-[30px] leading-none">{a}</dt>
                        <dd className="mt-1 font-mono text-[10px] uppercase tracking-[0.14em] text-white/55">{b}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {/* the seven steps, live */}
                <ol className="mt-auto flex items-center gap-1 pt-6">
                  {ORDER.map((k, i) => (
                    <li key={k} className="flex flex-1 flex-col gap-1.5">
                      <span className={`h-1.5 rounded-full ${i < stepIdx ? "bg-[#7fd3a8]" : i === stepIdx ? "bg-[var(--p-accent)]" : "bg-white/15"}`} />
                      <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${i === stepIdx ? "text-white" : "text-white/45"}`}>{STEP_LABEL[k]}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-5 flex flex-wrap gap-2">
                  <Link href={draft ? `/project?step=${STEP_URL[draft.step] ?? "pin"}` : "/project?new=1"} className="p-btn h-10 bg-white text-[13px] text-[var(--p-ink)]">
                    {draft ? "Continue" : "Start a project"} <ArrowRight size={14} />
                  </Link>
                  {draft && (
                    <Link href="/project?step=3d" className="inline-flex h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-[13px] font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/20">
                      <Box size={14} /> Open in 3D
                    </Link>
                  )}
                </div>
              </div>
              <div className="relative min-h-[260px]">
                {draft && d && stepIdx >= 3 ? <LiveTwin state={draft.state} d={d} className="absolute inset-0" /> : <RealHouse built={draft ? Math.min(4, 1 + Math.ceil((stepIdx + 1) / 2)) : 1} className="absolute inset-0" />}
              </div>
            </div>
          </motion.section>

          <Block title="Permit readiness" icon={<FileCheck2 size={14} />} className="lg:col-span-4" delay={0.1} right={d && <span className="font-mono text-[10.5px] text-[var(--p-muted)]">{d.route.authority.short}</span>}>
            {d ? (
              <>
                <div className="flex items-center gap-5">
                  <div className="relative">
                    <Ring pct={ready} />
                    <span className="absolute inset-0 grid place-items-center font-serif text-[30px]">{ready}%</span>
                  </div>
                  <ul className="space-y-1.5 text-[13px]">
                    <li className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#23875c]" /> <b>{pass}</b> rules pass
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#d63c52]" /> <b>{fail}</b> would be rejected
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-[#c07f0c]" /> <b>{review}</b> to confirm
                    </li>
                  </ul>
                </div>
                <ul className="mt-4 space-y-1.5">
                  {checks
                    .filter((c) => c.status !== "pass")
                    .slice(0, 3)
                    .map((c) => (
                      <li key={c.id} className="flex items-start gap-2 text-[12.5px]">
                        <CircleAlert size={14} className={`mt-0.5 shrink-0 ${c.status === "fail" ? "text-[#d63c52]" : "text-[#c07f0c]"}`} />
                        <span>
                          <b>{c.title}</b> <span className="text-[var(--p-muted)]">· {c.proposed}</span>
                        </span>
                      </li>
                    ))}
                </ul>
                <Link href="/project?step=rules" className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--p-accent-2)]">
                  {fail ? `Fix ${fail} with one click` : "Review the rule check"} <ArrowRight size={14} />
                </Link>
              </>
            ) : (
              <p className="text-[13px] leading-relaxed text-[var(--p-muted)]">Once your plot is framed, every rule — height, open spaces, coverage, floor area, airport zone — is checked here live, with the fix for anything that fails.</p>
            )}
          </Block>

          {/* checklist */}
          <Block title={`Getting permit-ready · ${doneN}/${tasks.length}`} icon={<Check size={14} />} className="lg:col-span-4" delay={0.14}>
            <ol className="space-y-1">
              {tasks.map((t, k) => (
                <li key={t.t} className="flex items-center gap-3 py-1">
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full font-serif text-[12px] ${t.done ? "bg-[#23875c] text-white" : k === doneN ? "bg-[var(--p-accent)] text-white" : "bg-black/5 text-[var(--p-muted)]"}`}>{t.done ? <Check size={12} /> : k + 1}</span>
                  <span className={`text-[13.5px] ${t.done ? "text-[var(--p-muted)] line-through decoration-black/20" : k === doneN ? "font-semibold" : ""}`}>{t.t}</span>
                </li>
              ))}
            </ol>
          </Block>

          {/* applications */}
          <div id="applications" className="lg:col-span-5">
            <Block title="Applications" icon={<Clock size={14} />} delay={0.18} className="h-full">
              {filings.length === 0 ? (
                <>
                  <p className="text-[13px] text-[var(--p-muted)]">Nothing filed yet. When you file, every stage shows here as the officer moves it.</p>
                  <ol className="mt-4 grid grid-cols-4 gap-2">
                    {(d?.route.stages ?? [{ id: "a", title: "Submitted", days: 0 }, { id: "b", title: "Scrutiny", days: 2 }, { id: "c", title: "Site visit", days: 5 }, { id: "d", title: "Decision", days: 7 }]).slice(0, 4).map((st, k) => (
                      <li key={st.id} className="rounded-xl bg-white/70 p-2.5 ring-1 ring-black/5">
                        <span className="font-serif text-[22px] leading-none text-[var(--p-accent-2)]">{String(k + 1).padStart(2, "0")}</span>
                        <span className="mt-1 block text-[11.5px] font-semibold leading-tight">{st.title}</span>
                        <span className="block font-mono text-[10px] text-[var(--p-muted)]">{st.days ? `~${st.days} d` : "same day"}</span>
                      </li>
                    ))}
                  </ol>
                </>
              ) : (
                <ul className="divide-y divide-black/5">
                  {filings.map((f) => {
                    const [label, c] = STATUS[f.status];
                    const age = Math.max(0, Math.round((now - f.filedAt) / 864e5));
                    return (
                      <li key={f.id} className="py-3">
                        <div className="flex items-center gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-mono text-[12.5px] font-semibold">{f.id}</span>
                            <span className="block truncate text-[12px] text-[var(--p-muted)]">{f.decisions.slice(-1)[0]?.text ?? "Filed"}</span>
                          </span>
                          <span className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white" style={{ background: c }}>
                            {label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-2 font-mono text-[10.5px] text-[var(--p-muted)]">
                          <span>filed {age === 0 ? "today" : `${age} d ago`}</span>
                          <span>·</span>
                          <span>{f.decisions.length} updates</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Block>
          </div>

          {/* fees + site */}
          <Block title="Fees & time" icon={<IndianRupee size={14} />} className="lg:col-span-3" delay={0.22}>
            {d ? (
              <>
                <p className="font-serif text-[38px] leading-none">{fees ? inr(fees) : "—"}</p>
                <p className="mt-1 text-[12px] text-[var(--p-muted)]">estimated fees · {d.route.sla}</p>
                <ul className="mt-3 space-y-1 text-[12px]">
                  {d.route.fees.slice(0, 4).map((f) => (
                    <li key={f.title} className="flex justify-between gap-2">
                      <span className="truncate text-[var(--p-muted)]">{f.title}</span>
                      <span className="shrink-0 whitespace-nowrap font-mono">{f.amount == null ? "at filing" : inr(f.amount)}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-[13px] text-[var(--p-muted)]">Fees and the approval timeline appear once Prach knows the plot and the route.</p>
            )}
          </Block>

          {/* documents */}
          <div id="documents" className="lg:col-span-7">
            <Block title="Documents" icon={<FileCheck2 size={14} />} delay={0.26} className="h-full" right={d && <span className="font-mono text-[10.5px] text-[var(--p-muted)]">{d.route.documents.filter((x) => x.generated || docs[x.id]).length}/{d.route.documents.length} ready</span>}>
              {d ? (
                <ul className="grid gap-x-6 sm:grid-cols-2">
                  {d.route.documents.map((x) => {
                    const ok = x.generated || docs[x.id];
                    return (
                      <li key={x.id} className="flex items-start gap-3 border-b border-black/5 py-2">
                        <button disabled={x.generated} onClick={() => toggleDoc(x.id)} className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md transition ${ok ? "bg-[#23875c] text-white" : "ring-1 ring-black/20 hover:ring-[var(--p-accent)]"}`} aria-label={`Mark ${x.title} ready`}>
                          {ok && <Check size={12} />}
                        </button>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold leading-tight">
                            {x.title} {x.generated && <span className="ml-1 rounded-full bg-[#fff1e6] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--p-accent-2)]">Prach makes this</span>}
                          </span>
                          <span className="block text-[11.5px] leading-snug text-[var(--p-muted)]">{x.detail}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-[13px] text-[var(--p-muted)]">The exact list for your authority — deed, land record, ID, drawings — appears here. Prach generates the drawings, the rule report and the plot&apos;s GPS corners itself.</p>
              )}
            </Block>
          </div>

          <Block title="Your site" icon={<Ruler size={14} />} className="lg:col-span-5" delay={0.3}>
            {draft && d ? (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                {[
                  ["Plot", `${draft.state.proposal.plotWidthM.toFixed(1)} × ${draft.state.proposal.plotDepthM.toFixed(1)} m`],
                  ["Road in front", `${draft.state.proposal.roadWidthM.toFixed(1)} m`],
                  ["Max height", `${d.feas.envelope.maxHeightM} m`],
                  ["Open spaces", `front ${d.feas.envelope.front} · rear ${d.feas.envelope.rear} m`],
                  ["Coverage", `${Math.round(d.feas.coverage * 100)}%`],
                  ["Floor area ratio", d.feas.fsi.toFixed(2)],
                ].map(([a, b]) => (
                  <div key={a} className="border-b border-black/5 pb-2">
                    <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--p-muted)]">{a}</dt>
                    <dd className="mt-0.5 text-[15px] font-semibold">{b}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-[13px] text-[var(--p-muted)]">Road width, height limit, open spaces and the airport zone for your plot — read from the map and the rulebook.</p>
            )}
          </Block>
        </div>

        {/* samples */}
        <section id="samples" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="p-kicker">Try a sample project</p>
              <h2 className="mt-1 font-serif text-[34px] leading-none">Real streets, sample plots</h2>
            </div>
            <p className="max-w-[44ch] text-[13px] text-[var(--p-muted)]">Open one to see the whole flow on a plot that&apos;s already framed. Your own project stays as it is.</p>
          </div>
          <div className="-mx-4 mt-5 flex snap-x gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
            {PLACES.map((p, k) => (
              <motion.div key={p.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + k * 0.05 }} className="w-[78%] shrink-0 snap-start sm:w-[44%] lg:w-[24%]">
                <Link href={`/project?place=${p.id}&step=3d`} className="group relative block aspect-[4/5] overflow-hidden rounded-[22px] ring-1 ring-black/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.photo} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.05]" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#120c08]/90 via-[#120c08]/20 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#ffcfb8]">{p.area}</p>
                    <p className="mt-1 font-serif text-[24px] leading-[1.05]">{p.title}</p>
                    <p className="mt-2 flex items-center justify-between text-[11.5px] text-white/75">
                      {p.route} <ArrowUpRight size={14} className="transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </p>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        </section>

        <p className="mt-10 flex items-center justify-center gap-2 text-[11.5px] text-[var(--p-muted)]">
          <Icon3D name="logo" size={16} /> Prach keeps your project in this browser for the demo. In service it lives with your state account.
        </p>
      </div>
    </div>
  );
}
