"use client";

import { getSession } from "@/lib/auth/session";
import { DocCheck } from "../DocCheck";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { ArrowUpRight, BadgeCheck, CircleDashed, Clock, CreditCard, Download, FastForward, FileCheck2, FileWarning, Landmark, LoaderCircle, MessageSquareWarning, Paperclip, PenLine, Play, Pause, Send, Smartphone, Sparkles } from "lucide-react";
import { formFields, newApplicationNo, stageAt, type Application } from "@/lib/project/approval";
import { decide, openQuery, removeFiling, saveFiling, useFiling } from "@/lib/project/filings";
import { measureFrame } from "@/lib/project/frame";
import { planToDxf } from "@/lib/project/dxf";
import type { Derived, ProjectState } from "@/lib/project/project";
import { proposalToPermit } from "@/lib/site/feasibility";
import { encodePermit } from "@/lib/site/handoff";
import { download, sha256 } from "@/lib/evidence";
import { FloorSvg, SiteSvg } from "../PlanSheet";
import { AsBuiltWatch } from "@/components/AsBuiltWatch";
import { Icon3D } from "@/components/Icon3D";
import { More, Pill, Section, inr } from "../kit";

type Update = (fn: (s: ProjectState) => ProjectState) => void;

type Status = { index: number; blocked: "query" | "payment" | null; officerQuery?: string; rejected?: string; byOfficer?: boolean };

function useStatus(state: ProjectState, d: Derived): Status | null {
  const app = state.application;
  const filing = useFiling(app?.id);
  if (!app) return null;
  if (filing?.status === "approved") return { index: d.route.stages.length, blocked: null, byOfficer: true };
  const rej = filing?.status === "rejected" ? [...filing.decisions].reverse().find((x) => x.action === "rejected") : null;
  const oq = openQuery(filing);
  const queryOpen = (!!app.query && !app.query.answered) || !!oq;
  const st = stageAt(d.route, app.day, app.paid, queryOpen);
  return { ...st, blocked: oq ? "query" : st.blocked, officerQuery: oq?.text, rejected: rej?.text };
}

// ── canvas: the application file, then the tracker ──
export function ApprovalBoard({ state, d, origin }: { state: ProjectState; d: Derived; origin: { u: number; v: number } }) {
  const app = state.application;
  const fields = formFields(d.route, d.feas, state.proposal, { owner: state.owner || "—", address: state.address, surveyNo: state.surveyNo, pattaNo: state.pattaNo, plotSqft: measureFrame(state.corners).areaSqft, plotW: state.proposal.plotWidthM, plotD: state.proposal.plotDepthM, roadW: state.proposal.roadWidthM, roadName: state.road?.name });
  const st = useStatus(state, d);
  const groups = [...new Set(fields.map((f) => f.group))];
  return (
    <div className="paper-grid p-scroll absolute inset-0 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-3xl space-y-4">
        {app && st ? <Tracker state={state} d={d} app={app} st={st} /> : null}

        <div className="p-card overflow-hidden">
          <div className="flex items-center gap-3 border-b border-[var(--p-line)] bg-[#fffdf8] px-5 py-4">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--p-ink)] text-white">
              <Landmark size={18} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--p-muted)]">{d.route.authority.portal.name}</p>
              <p className="truncate text-[16px] font-semibold">Application for {d.route.id === "tn-self" ? "self-certified building permit" : d.route.authority.id === "imc" ? "building permission" : "planning permission and building permit"}</p>
            </div>
            <span className="ml-auto">{app ? <Pill tone="accent">{app.id}</Pill> : <Pill>Draft</Pill>}</span>
          </div>
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            {groups.map((g) => (
              <div key={g} className={g === "Building" ? "sm:col-span-2" : ""}>
                <p className="p-kicker mb-2">{g}</p>
                <dl className={`grid gap-x-4 gap-y-2 ${g === "Building" ? "sm:grid-cols-2" : ""}`}>
                  {fields
                    .filter((f) => f.group === g)
                    .map((f) => (
                      <div key={f.id} className="border-b border-dashed border-[var(--p-line)] pb-1.5">
                        <dt className="flex items-center justify-between text-[11px] text-[var(--p-muted)]">
                          {f.label}
                          <span className="text-[9.5px] uppercase tracking-wider text-[var(--p-faint)]">{f.from === "map" ? "from map" : f.from === "plan" ? "from plan" : f.from === "rules" ? "computed" : "entered"}</span>
                        </dt>
                        <dd className="text-[13px] font-medium">{f.value}</dd>
                      </div>
                    ))}
                </dl>
              </div>
            ))}
          </div>
        </div>

        <div className="p-card p-5">
          <p className="p-kicker mb-3">Drawings generated by Prach</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <figure className="rounded-xl bg-[#f6f1e8] p-2">
              <SiteSvg p={state.proposal} planW={d.plan.w} planD={d.plan.d} origin={origin} className="h-40 w-full" />
              <figcaption className="mt-1 text-center text-[11px] text-[var(--p-muted)]">Site plan</figcaption>
            </figure>
            {d.plan.floors.map((f) => (
              <figure key={f.level} className="rounded-xl bg-[#f6f1e8] p-2">
                <FloorSvg plan={d.plan} floor={f} compact className="h-40 w-full" />
                <figcaption className="mt-1 text-center text-[11px] text-[var(--p-muted)]">{f.label} plan</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function permitFor(state: ProjectState, d: Derived) {
  return proposalToPermit(state.proposal, d.feas, { at: state.pin, address: state.address, bearing: d.measure.bearing, groundM: 0 });
}
function permitLink(state: ProjectState, d: Derived, app: Application) {
  if (typeof window === "undefined") return "";
  const permit = permitFor(state, d);
  return `${window.location.origin}/inspect?permit=${encodePermit({ ...permit, permitNo: app.id.replace(/^(TNSW|ABPAS)/, "PERMIT"), ownerLabel: state.owner || permit.ownerLabel, jurisdiction: state.region === "indore" ? "MP-BVN-2012" : "TN-CDBR-2019" })}`;
}

/** Footer link: once the permit is issued, the as-built check opens with that permit loaded. */
export function AsBuiltLink({ state, d, className, children }: { state: ProjectState; d: Derived; className?: string; children: ReactNode }) {
  const st = useStatus(state, d);
  const app = state.application;
  const issued = !!app && !!st && st.index >= d.route.stages.length && !st.rejected;
  return (
    <a href={issued && app ? permitLink(state, d, app) : "/inspect"} className={className}>
      {children}
    </a>
  );
}

/** While it is built: the stage check-ins Prach asks for, each compared with the sanctioned plan. */
function BuildWatch({ permit }: { permit: NonNullable<ReturnType<typeof permitFor>> }) {
  const floors = Math.max(1, permit.sanctionedStoreys);
  const stages = [
    { t: "Plinth", what: `Footprint and setbacks: front ${permit.setbacks.front} m, sides ${permit.setbacks.side1} and ${permit.setbacks.side2} m`, now: true },
    ...Array.from({ length: floors }, (_, i) => ({ t: `Slab ${i + 1}`, what: i === floors - 1 ? `Last slab allowed. Height up to ${permit.sanctionedHeightM} m` : "Floor height and the stair core", now: false })),
    { t: "Completion", what: "The full as-built walk-around, then the completion certificate", now: false },
  ];
  return (
    <div data-coach="build-watch" className="border-t border-[var(--p-line)] bg-[#fbf7f0] p-5">
      <div className="flex items-center gap-2">
        <Icon3D name="asbuilt" size={26} className="-my-1" />
        <p className="text-[14.5px] font-semibold">While it&apos;s built</p>
        <span className="ml-auto rounded-full bg-[#eaf8ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#1d6b40]">Watching</span>
      </div>
      <p className="mt-1 text-[12.5px] leading-snug text-[var(--p-muted)]">At each stage, take four photos in Prach, standing on the plot. They carry the place and time. Gemini compares them with this permit, and the officer only hears about it if something is off.</p>
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map((x, i) => (
          <li key={x.t} className={`rounded-xl p-3 ${x.now ? "bg-white shadow-sm ring-1 ring-[#f3b79c]" : "bg-white/60 ring-1 ring-[var(--p-line)]"}`}>
            <p className="flex items-center gap-1.5 text-[12.5px] font-semibold">
              <span className={`grid size-5 place-items-center rounded-full text-[10px] ${x.now ? "bg-[var(--p-accent)] text-white" : "bg-[var(--p-sunk)] text-[var(--p-muted)]"}`}>{i + 1}</span>
              {x.t}
              {x.now && <span className="ml-auto text-[10.5px] font-medium text-[var(--p-accent-2)]">next</span>}
            </p>
            <p className="mt-1 text-[11.5px] leading-snug text-[var(--p-muted)]">{x.what}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Tracker({ state, d, app, st }: { state: ProjectState; d: Derived; app: Application; st: Status }) {
  const done = st.index >= d.route.stages.length;
  const [qr, setQr] = useState("");
  const permit = done ? permitFor(state, d) : null;
  const link = permit ? permitLink(state, d, app) : "";
  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { margin: 1, width: 300, color: { dark: "#1b1a17", light: "#fbf8f2" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [link]);
  return (
    <div className="p-card overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <div>
          <p className="p-kicker">{d.route.authority.short} · {d.route.title}</p>
          <p className="text-[18px] font-semibold">{st.rejected ? "Rejected by the authority" : done ? (st.byOfficer ? "Approved by the officer · permit issued" : "Permit issued") : st.blocked === "payment" ? "Waiting for your fee payment" : st.blocked === "query" ? "Query raised — your reply needed" : d.route.stages[st.index]?.title}</p>
          {st.rejected && <p className="mt-1 text-[12.5px] text-[var(--p-fail)]">Reason: {st.rejected}</p>}
        </div>
        <span className="ml-auto flex items-center gap-1.5 text-[12px] text-[var(--p-muted)]">
          <Clock size={13} /> {app.day === 0 ? (done ? "Filed and decided today" : "Filed today") : `Working day ${app.day}`} · {d.route.sla.replace(/^Target /, "target ")}
        </span>
      </div>
      <ol className="relative mx-5 mb-5 border-l-2 border-[var(--p-sunk)] pl-5">
        {d.route.stages.map((s, i) => {
          const state2 = i < st.index ? "done" : i === st.index && !done ? (st.blocked ? "blocked" : "now") : "wait";
          return (
            <li key={s.id} className="relative pb-4 last:pb-0">
              <span className={`absolute -left-[31px] top-0.5 grid h-5 w-5 place-items-center rounded-full ring-4 ring-[var(--p-card)] ${state2 === "done" ? "bg-[var(--p-pass)] text-white" : state2 === "now" ? "bg-[var(--p-accent)] text-white" : state2 === "blocked" ? "bg-[var(--p-review)] text-white" : "bg-[var(--p-sunk)]"}`}>
                {state2 === "done" ? <BadgeCheck size={12} /> : state2 === "now" ? <LoaderCircle size={11} className="animate-spin" /> : state2 === "blocked" ? <MessageSquareWarning size={11} /> : <CircleDashed size={11} className="text-[var(--p-faint)]" />}
              </span>
              <p className={`text-[13.5px] font-semibold ${state2 === "wait" ? "text-[var(--p-faint)]" : ""}`}>{s.title}</p>
              <p className="text-[11.5px] text-[var(--p-muted)]">
                {s.who}
                {s.days ? ` · ~${s.days} working day${s.days > 1 ? "s" : ""}` : " · same day"}
              </p>
              {state2 !== "wait" && <p className="mt-0.5 text-[12px] leading-snug">{s.detail}</p>}
            </li>
          );
        })}
      </ol>
      {done && permit && (
        <div className="grid gap-4 border-t border-[var(--p-line)] bg-[#fffdf8] p-5 sm:grid-cols-[1fr_auto]">
          <div className="space-y-1 text-[13px]">
            <p className="p-kicker">Sanction record (simulated)</p>
            <p className="text-[17px] font-semibold">{app.id.replace(/^(TNSW|ABPAS)/, "PERMIT")}</p>
            <p className="text-[var(--p-muted)]">
              {permit.sanctionedStilt ? "Stilt + " : "G"}
              {permit.sanctionedStilt ? permit.sanctionedStoreys : permit.sanctionedStoreys > 1 ? ` + ${permit.sanctionedStoreys - 1}` : ""} · {permit.sanctionedHeightM} m · {permit.builtUpSqft.toLocaleString("en-IN")} sq ft · {permit.dwellingUnits} unit{permit.dwellingUnits > 1 ? "s" : ""}
            </p>
            <p className="text-[var(--p-muted)]">Setbacks F {permit.setbacks.front} · R {permit.setbacks.rear} · L {permit.setbacks.side1} · R {permit.setbacks.side2} m</p>
            <a href={link} className="inline-flex items-center gap-1 pt-2 text-[12.5px] font-semibold text-[var(--p-accent-2)]">
              <Smartphone size={13} /> Open the site walk-around for this permit <ArrowUpRight size={12} />
            </a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR code to the site walk-around" className="h-36 w-36 rounded-xl" />}
        </div>
      )}
      {done && permit && <BuildWatch permit={permit} />}
      {done && (
        <div className="border-t border-[var(--p-line)] p-4">
          <AsBuiltWatch href={link || undefined} />
        </div>
      )}
      <ul className="border-t border-[var(--p-line)] px-5 py-3 text-[11.5px] text-[var(--p-muted)]">
        {[...app.log].reverse().slice(0, 5).map((l, i) => (
          <li key={i}>
            Day {l.day}: {l.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── panel ──
export function ApprovalPanel({ state, d, update, say }: { state: ProjectState; d: Derived; update: Update; say: (t: string) => void }) {
  const r = d.route;
  const app = state.application;
  const st = useStatus(state, d);
  const [signer, setSigner] = useState(state.owner);
  const [agree, setAgree] = useState(false);
  const [auto, setAuto] = useState(false);
  const [filedPop, setFiledPop] = useState<{ id: string; hash: string } | null>(null);
  const fileFor = useRef<string | null>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  const docs = state.docs ?? {};
  const fees = r.fees.reduce((s, f) => s + (f.amount ?? 0), 0);
  const blocked = d.feas.verdict === "not-approvable";
  const reviews = d.feas.checks.filter((c) => c.status === "review");
  const missing = r.documents.filter((x) => x.required && !x.generated && !docs[x.id]);
  const done = st ? st.index >= r.stages.length : false;

  const advance = (n = 1) =>
    update((s) => {
      if (!s.application) return s;
      const a = s.application;
      const before = stageAt(r, a.day, a.paid, !!a.query && !a.query.answered);
      if (before.blocked || before.index >= r.stages.length) return s;
      const day = a.day + n;
      const after = stageAt(r, day, a.paid, !!a.query && !a.query.answered);
      const log = [...a.log];
      if (after.index !== before.index || after.blocked) {
        if (after.blocked === "query") log.push({ day, text: `Query raised: ${a.query?.text}` });
        else if (after.blocked === "payment") log.push({ day, text: "Fee demand issued" });
        else if (after.index >= r.stages.length) log.push({ day, text: "Permit issued and signed digitally" });
        else log.push({ day, text: `${r.stages[before.index].title} complete` });
      }
      return { ...s, application: { ...a, day, log } };
    });

  useEffect(() => {
    if (!auto || !st || st.blocked || done) return;
    const t = window.setTimeout(() => advance(1), 450);
    return () => window.clearTimeout(t);
  });

  const submit = async () => {
    const id = newApplicationNo(r);
    const queryText = reviews[0] ? (reviews[0].id === "aai" ? "Attach the AAI NOCAS permissible top elevation for this site." : reviews[0].id === "crz" ? "Attach a CRZ map extract showing the plot outside 500 m of the high-tide line." : reviews[0].id === "sides" ? "Confirm side setbacks for a plot wider than 12 m." : `Clarify: ${reviews[0].title}.`) : undefined;
    const hash = (await sha256(JSON.stringify({ p: state.proposal, plan: d.plan.floors.map((f) => f.rooms) }))).slice(0, 12);
    const a: Application = { id, routeId: r.id, authority: r.authority.id, submittedAt: Date.now(), day: 0, signedBy: signer, paid: false, query: queryText && r.id !== "tn-self" ? { answered: false, text: queryText } : undefined, docs, log: [{ day: 0, text: `Filed on ${r.authority.portal.name} · e-signed by ${signer} · drawing hash ${hash}` }] };
    update((s) => ({ ...s, application: a }));
    saveFiling({ id, userId: getSession()?.id, filedAt: Date.now(), state: { ...state, application: a }, status: "submitted", inspection: {}, decisions: [{ at: Date.now(), by: signer, action: "note", text: `Filed with ${r.authority.short} · ${r.title}` }] });
    say(`Application ${id} filed. It is now on the ${r.authority.short} review desk.`);
    setFiledPop({ id, hash });
  };

  return (
    <>
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {filedPop && <FiledPopup id={filedPop.id} hash={filedPop.hash} authority={r.authority.name} short={r.authority.short} portal={r.authority.portal.name} onClose={() => setFiledPop(null)} />}
          </AnimatePresence>,
          document.body,
        )}
      <div className="p-card overflow-hidden">
        <div className="bg-[var(--p-ink)] p-4 text-[#fbf8f2]">
          <p className="text-[11px] font-semibold uppercase tracking-[.12em] opacity-70">{r.authority.state} · {r.authority.short}</p>
          <p className="mt-0.5 text-[17px] font-semibold leading-tight">{r.title}</p>
          <p className="mt-1 text-[12.5px] opacity-80">{r.authority.name}</p>
        </div>
        <div className="space-y-2 p-4 text-[12.5px] leading-snug">
          <p>{r.why}</p>
          <p className="flex items-center gap-1.5 font-medium">
            <Clock size={13} /> {r.sla}
          </p>
          <a href={r.authority.portal.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[var(--p-accent-2)]">
            {r.authority.portal.name} <ArrowUpRight size={12} />
          </a>
        </div>
      </div>

      {!app && (
        <>
          <Section kicker={`${r.documents.length} documents`} title={missing.length ? `${r.documents.length - missing.length} of ${r.documents.length} ready` : "All documents ready"}>
            <More icon={<Paperclip size={16} />} title="See and attach each document" summary={missing.length ? `To attach: ${missing.map((m) => m.title).slice(0, 3).join(", ")}${missing.length > 3 ? ` +${missing.length - 3} more` : ""}` : "Drawings generated by Prach · the rest attached"}>
            <ul className="space-y-1.5">
              {r.documents.map((doc) => (
                <li key={doc.id} className="flex items-start gap-2.5 rounded-xl bg-[var(--p-card)] px-3 py-2 ring-1 ring-[var(--p-line)]">
                  {doc.generated || docs[doc.id] ? <FileCheck2 size={16} className="mt-0.5 shrink-0 text-[var(--p-pass)]" /> : doc.required ? <FileWarning size={16} className="mt-0.5 shrink-0 text-[var(--p-review)]" /> : <CircleDashed size={16} className="mt-0.5 shrink-0 text-[var(--p-faint)]" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold">
                      {doc.title} {!doc.required && <span className="font-normal text-[var(--p-faint)]">(if applicable)</span>}
                    </p>
                    <p className="truncate text-[11.5px] text-[var(--p-muted)]">{doc.generated ? "Generated by Prach from your plan" : docs[doc.id] ? docs[doc.id].replace(/^sample:\S+ · /, "") : doc.detail}</p>
                  </div>
                  {docs[doc.id]?.startsWith("sample:") && (
                    <a href={docs[doc.id].slice(7).split(" · ")[0]} target="_blank" rel="noreferrer" className="shrink-0 rounded-full bg-[var(--p-sunk)] px-2.5 py-1 text-[11px] font-semibold" title="Open the specimen">
                      View
                    </a>
                  )}
                  {!doc.generated && (
                    <button
                      className="shrink-0 rounded-full bg-[var(--p-sunk)] p-1.5"
                      title="Attach"
                      onClick={() => {
                        fileFor.current = doc.id;
                        fileIn.current?.click();
                      }}
                    >
                      <Paperclip size={13} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <input
              ref={fileIn}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f || !fileFor.current) return;
                const id = fileFor.current;
                update((s) => ({ ...s, docs: { ...(s.docs ?? {}), [id]: `${f.name} · ${(f.size / 1024).toFixed(0)} KB · kept on this device` } }));
              }}
            />
            </More>
            <button
              className={`p-btn h-9 w-full justify-center text-[12.5px] ${missing.length ? "p-btn-primary" : ""}`}
              onClick={() => {
                // Specimen documents (watermarked, fictional) so a demo filing can be completed end to end.
                const SAMPLES = ["deed", "patta", "ec", "fmb", "tax", "photo", "struct", "lic", "own", "khasra", "aff", "supv"];
                const all = Object.fromEntries(
                  r.documents
                    .filter((x) => !x.generated)
                    .map((x) => [x.id, docs[x.id] ?? (SAMPLES.includes(x.id) ? `sample:/docs/samples/${x.id}.png · Specimen ${x.title.toLowerCase()} (demo, watermarked)` : `Specimen ${x.title.toLowerCase()} (demo)`)]),
                );
                update((s) => ({ ...s, docs: all }));
              }}
            >
              <Sparkles size={13} /> Fill with sample documents (demo)
            </button>
            <DocCheck docs={docs} state={state} d={d} />
            <button className="p-btn h-9 w-full justify-center text-[12.5px]" onClick={() => download(`prach-${r.authority.id}-drawings.dxf`, planToDxf(d.plan), "application/dxf")}>
              <Download size={13} /> Download drawings (DXF)
            </button>
          </Section>

          <More icon={<CreditCard size={16} />} title={fees ? `Fees: about ${inr(fees)} known now` : "Fees: set by the demand notice"} summary={r.fees.map((f) => f.title.split(" (")[0]).slice(0, 3).join(" · ")}>
            <div className="divide-y divide-[var(--p-line)]">
              {r.fees.map((f) => (
                <div key={f.title} className="px-4 py-2.5 text-[12.5px]">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-medium">{f.title}</span>
                    <span className="font-mono font-semibold">{f.amount === null ? "—" : inr(f.amount)}</span>
                  </div>
                  <p className="text-[11px] text-[var(--p-muted)]">{f.basis}</p>
                </div>
              ))}
            </div>
          </More>

          <Section kicker="Declare and sign" title="E-sign the application">
            <input className="p-input" placeholder="Full name of the applicant" value={signer} onChange={(e) => setSigner(e.target.value)} />
            <label className="flex items-start gap-2 text-[12px] leading-snug text-[var(--p-muted)]">
              <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              I declare the plan follows {state.region === "indore" ? "the MP Bhumi Vikas Rules 2012" : "TN CDBR 2019"} and the documents are true. On the real portal this is an Aadhaar e-sign; Prach never asks for Aadhaar.
            </label>
            {blocked && <p className="rounded-xl bg-[rgba(214,60,82,.1)] px-3 py-2 text-[12.5px] font-medium text-[var(--p-fail)]">The rule check still has failures. Fix them in step 6 first — the authority would reject this.</p>}
            {missing.length > 0 && !blocked && <p className="text-[12px] text-[var(--p-review)]">Missing: {missing.map((m) => m.title).join(", ")}.</p>}
            {!blocked && missing.length === 0 && (signer.trim().length < 3 || !agree) && (
              <p className="text-[12px] text-[var(--p-muted)]">To sign: {[signer.trim().length < 3 && "type the applicant's full name", !agree && "tick the declaration"].filter(Boolean).join(" and ")}.</p>
            )}
            <button onClick={submit} disabled={blocked || !agree || signer.trim().length < 3 || missing.length > 0} className="p-btn p-btn-accent w-full justify-center">
              <PenLine size={15} /> Sign and file with {r.authority.short}
            </button>
            <p className="text-[11px] leading-snug text-[var(--p-faint)]">A rehearsal: Prach builds the same form, drawings and fee sheet, then tracks a simulated review. Government portals do not accept filings from outside apps.</p>
          </Section>
        </>
      )}

      {app && st && (
        <Section kicker={app.id} title={done ? "Permit issued" : "Your application is moving"}>
          {!done && (
            <div className="flex flex-wrap gap-2">
              <button className="p-btn h-9 text-[12.5px]" onClick={() => advance(1)} disabled={!!st.blocked}>
                <FastForward size={14} /> Next working day
              </button>
              <button className="p-btn h-9 text-[12.5px]" onClick={() => setAuto((a) => !a)} disabled={!!st.blocked}>
                {auto ? <Pause size={14} /> : <Play size={14} />} {auto ? "Pause" : "Auto-run"}
              </button>
            </div>
          )}
          {st.blocked === "payment" && (
            <button
              className="p-btn p-btn-primary w-full justify-center"
              onClick={() => {
                update((s) => (s.application ? { ...s, application: { ...s.application, paid: true, log: [...s.application.log, { day: s.application.day, text: `Fees paid${fees ? ` (${inr(fees)} known items)` : ""} — simulated` }] } } : s));
                setAuto(true);
              }}
            >
              <CreditCard size={15} /> Pay the fees (simulated)
            </button>
          )}
          {st.blocked === "query" && (app.query || st.officerQuery) && (
            <div className="p-card space-y-2 p-4">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--p-review)]">
                <MessageSquareWarning size={15} /> Query from {r.authority.short}
              </p>
              <p className="text-[12.5px]">{st.officerQuery ?? app.query?.text}</p>
              <button
                className="p-btn h-9 text-[12.5px]"
                onClick={() => {
                  if (st.officerQuery) decide(app.id, { by: state.owner || "Applicant", action: "reply", text: "Reply filed with the requested document" }, "in-review");
                  update((s) => (s.application ? { ...s, application: { ...s.application, query: s.application.query ? { ...s.application.query, answered: true } : undefined, log: [...s.application.log, { day: s.application.day, text: "Reply filed with the requested document" }] } } : s));
                  setAuto(true);
                }}
              >
                <Send size={14} /> Reply with the document
              </button>
            </div>
          )}
          {done && <p className="text-[12.5px] text-[var(--p-muted)]">The QR on the permit opens the phone walk-around with this permit loaded, for the as-built check once construction starts.</p>}
          <a href={`/authority?app=${encodeURIComponent(app.id)}`} target="_blank" rel="noreferrer" className="p-card flex items-center gap-3 p-3.5 text-[12.5px] hover:-translate-y-0.5">
            <Landmark size={16} className="shrink-0 text-[var(--p-accent)]" />
            <span>
              <b>Open the authority&apos;s review desk</b>
              <span className="block text-[var(--p-muted)]">See this file as the {r.authority.short} officer does, and act on it. Both screens update live.</span>
            </span>
          </a>
          <button
            className="p-btn h-9 w-full justify-center text-[12px]"
            onClick={() => {
              removeFiling(app.id);
              update((s) => ({ ...s, application: null }));
            }}
          >
            Withdraw and edit the design
          </button>
        </Section>
      )}

      <More icon={<ArrowUpRight size={16} />} title="How this process was researched" summary={`${r.sources.length} sources · ${r.authority.portal.name}`}>
        <ul className="space-y-1">
          {r.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                {s.label} <ArrowUpRight size={11} />
              </a>
            </li>
          ))}
        </ul>
      </More>
    </>
  );
}

/** The moment of filing: a clear confirmation that the application reached the corporation, and what happens next. */
function FiledPopup({ id, hash, authority, short, portal, onClose }: { id: string; hash: string; authority: string; short: string; portal: string; onClose: () => void }) {
  const next = [
    ["Auto-scrutiny", "The rule engine re-checks every clause on the corporation's side"],
    ["Officer review", `A ${short} building officer reads the file and the AI notes`],
    ["Permit + QR", "Signed digitally; anyone can verify it with the QR"],
  ];
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Application filed" data-coach="filed-popup" className="fixed inset-0 z-[90] grid place-items-center bg-[rgba(20,14,10,.45)] p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div onClick={(e) => e.stopPropagation()} initial={{ y: 30, scale: 0.94, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 20, opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 24 }} className="relative w-full max-w-[460px] overflow-hidden rounded-[28px] bg-[#fbf8f2] shadow-[0_40px_120px_-30px_rgba(0,0,0,.6)]">
        <div className="relative overflow-hidden bg-[linear-gradient(135deg,#2a211b,#4a372a)] px-6 pb-6 pt-7 text-[#fbf8f2]">
          {[...Array(14)].map((_, i) => (
            <motion.span key={i} className="absolute size-1.5 rounded-full" style={{ left: `${8 + ((i * 53) % 84)}%`, top: "60%", background: i % 2 ? "#f0a35e" : "#7fe3ff" }} initial={{ y: 0, opacity: 1 }} animate={{ y: -90 - (i % 5) * 18, opacity: 0 }} transition={{ duration: 1.4, delay: 0.25 + (i % 7) * 0.05, ease: "easeOut" }} />
          ))}
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 16, delay: 0.1 }} className="grid size-14 place-items-center rounded-full bg-[linear-gradient(135deg,#4fbf7a,#2f9e6f)] shadow-[0_0_0_8px_rgba(79,191,122,.18)]">
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5, delay: 0.35 }} />
            </svg>
          </motion.div>
          <p className="mt-4 font-mono text-[10.5px] uppercase tracking-[0.18em] text-[#f0a35e]">Filed · {portal}</p>
          <h3 className="mt-1 text-[24px] font-semibold leading-tight tracking-tight">Your application is with {authority}</h3>
          <p className="mt-2 font-mono text-[12px] text-white/70">
            {id} · drawing hash {hash}
          </p>
        </div>
        <div className="px-6 py-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--p-muted)]">What happens next</p>
          <ol className="mt-3 space-y-3">
            {next.map(([t, x], i) => (
              <motion.li key={t} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.5 + i * 0.12 }} className="flex gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[rgba(232,116,59,.12)] text-[11px] font-bold text-[var(--p-accent-2)]">{i + 1}</span>
                <span className="text-[13px] leading-snug">
                  <b className="font-semibold">{t}</b>
                  <span className="block text-[12px] text-[var(--p-muted)]">{x}</span>
                </span>
              </motion.li>
            ))}
          </ol>
          <p className="mt-4 rounded-2xl bg-[var(--p-sunk)] px-3.5 py-2.5 text-[12px] leading-snug text-[var(--p-muted)]">You will get an SMS at every stage. Track it here or under My projects.</p>
          <button onClick={onClose} className="p-btn p-btn-primary mt-4 h-11 w-full justify-center text-[14px]">
            Track my application
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
