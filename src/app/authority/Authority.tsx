"use client";
import { LiveTwin } from "../projects/LiveTwin";

import { UserChip } from "@/components/UserChip";
import { getSession } from "@/lib/auth/session";
import { Icon3D } from "@/components/Icon3D";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, Box, CheckCheck, CircleX, ClipboardList, FileText, Inbox, LoaderCircle, MapPin, MessageSquareWarning, PenLine, Plus, Ruler, ScanSearch, Sparkles, Trash2 } from "lucide-react";
import { parseOverpass, readSite, type OsmData } from "@/lib/site/osm";
import { SQFT_PER_M2 } from "@/lib/site/geo";
import { PLACES } from "@/lib/project/places";
import { derive, initialProject, refreshPlans, type ProjectState } from "@/lib/project/project";
import { fixSite } from "@/lib/project/rules";
import { newApplicationNo, pickRoute, type Application } from "@/lib/project/approval";
import { decide, removeFiling, saveFiling, updateFiling, useFilings, type Filing, type FilingStatus } from "@/lib/project/filings";
import { useMedia } from "@/lib/media";
import { AsBuiltWatch } from "@/components/AsBuiltWatch";
import { CityWatch } from "@/components/CityWatch";
import { FloorSvg, SiteSvg } from "../project/PlanSheet";
import { TwinCanvas } from "../project/TwinCanvas";
import { ruleItems, rulePins } from "../project/panels/rules";
import { Pill, Seg, StatusDot, inr, sqft } from "../project/kit";

const STATUS: Record<FilingStatus, { label: string; tone: "muted" | "pass" | "fail" | "review" | "accent" }> = {
  submitted: { label: "New", tone: "accent" },
  "in-review": { label: "In review", tone: "review" },
  query: { label: "Query raised", tone: "review" },
  approved: { label: "Approved", tone: "pass" },
  rejected: { label: "Rejected", tone: "fail" },
};

const INSPECTION = [
  ["boundary", "Plot boundary stones match the survey sketch"],
  ["vacant", "No construction started before the permit"],
  ["existing", "Existing structure noted for demolition"],
  ["access", "Abutting road is a public road, open to traffic"],
  ["drain", "Storm-water drain and setback line marked"],
  ["photos", "Geo-tagged site photos taken"],
] as const;

async function makeSamples(): Promise<number> {
  let n = 0;
  for (const place of PLACES) {
    const raw = await fetch(place.osm).then((r) => r.json());
    const site = readSite(place.at, parseOverpass(raw), place.plot);
    let s: ProjectState = initialProject({ place, address: place.address, pin: place.at, site });
    const fixed = fixSite(s.region, s.proposal, s.form, s.pin);
    s = refreshPlans({ ...s, proposal: fixed.proposal, confirmed: true });
    const d = derive(s);
    const route = pickRoute(s.region, d.feas, s.proposal);
    const id = newApplicationNo(route).replace(/\d{6}$/, (m) => String((+m + n * 7919) % 1_000_000).padStart(6, "0"));
    const docs = Object.fromEntries(route.documents.filter((x) => !x.generated).map((x) => [x.id, `Sample ${x.title.toLowerCase()}.pdf`]));
    const app: Application = { id, routeId: route.id, authority: route.authority.id, submittedAt: Date.now() - (n + 1) * 3_600_000, day: 0, signedBy: s.owner, paid: false, docs, log: [{ day: 0, text: "Filed (sample)" }] };
    const filing: Filing = { id, filedAt: app.submittedAt, state: { ...s, docs, application: app }, status: "submitted", inspection: {}, decisions: [{ at: app.submittedAt, by: s.owner, action: "note", text: `Filed with ${route.authority.short} · ${route.title}` }], sample: true };
    saveFiling(filing);
    n++;
  }
  return n;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

export default function Authority() {
  const filings = useFilings();
  const [desk, setDesk] = useState<"all" | "gcc" | "cmda" | "dtcp" | "imc">(() => (getSession()?.city === "Indore" ? "imc" : "all"));
  const [sel, setSel] = useState<string | null>(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("app")));
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<"inbox" | "watch">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("view") === "watch" ? "watch" : "inbox"));
  const list = filings.filter((f) => desk === "all" || f.state.application?.authority === desk);
  const current = filings.find((f) => f.id === sel) ?? list[0] ?? null;

  // Opening a new file moves it into review.
  const opened = useRef(new Set<string>());
  useEffect(() => {
    if (!current || current.status !== "submitted" || opened.current.has(current.id)) return;
    opened.current.add(current.id);
    decide(current.id, { by: officerName(), action: "opened", text: "File opened for scrutiny" }, "in-review");
  }, [current]);

  return (
    <div className="proj fixed inset-0 z-40 flex flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--p-line)] px-4">
        <Icon3D name="authority" size={36} className="-my-1" />
        <div className="min-w-0">
          <p className="text-[14px] font-semibold leading-tight">Building Permission Desk</p>
          <p className="text-[10.5px] text-[var(--p-muted)]">Prach for authorities · scrutiny, site inspection and decision</p>
        </div>
        <div className="ml-auto flex items-center gap-1 rounded-full bg-[var(--p-sunk)] p-1" role="tablist" aria-label="Desk view">
          {([["inbox", "Inbox"], ["watch", "City watch"]] as const).map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={`h-8 rounded-full px-3.5 text-[12px] font-semibold transition ${view === k ? "bg-[var(--p-ink)] text-white" : "text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
              {l}
              {k === "watch" && <span className="ml-1.5 rounded-full bg-[#ff6a3d] px-1.5 text-[10px] text-white">23</span>}
            </button>
          ))}
        </div>
        <div className="hidden md:block">
          <Seg small value={desk} options={[["all", "All desks"], ["gcc", "GCC"], ["cmda", "CMDA"], ["dtcp", "DTCP"], ["imc", "IMC Indore"]]} onChange={setDesk} />
        </div>
        <UserChip />
      </header>

      {view === "watch" ? <CityWatch /> : (
      <main className="p-scroll flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="p-scroll flex max-h-[34vh] shrink-0 flex-col overflow-y-auto border-b border-[var(--p-line)] bg-[#f6f1e8] lg:max-h-none lg:w-[320px] lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-2 px-4 pb-2 pt-4">
            <Inbox size={15} className="text-[var(--p-accent)]" />
            <p className="text-[13px] font-semibold">Inbox · {list.length}</p>
            <button
              className="p-btn ml-auto h-8 px-3 text-[11.5px]"
              disabled={loading}
              onClick={async () => {
                setLoading(true);
                try {
                  await makeSamples();
                } finally {
                  setLoading(false);
                }
              }}
            >
              {loading ? <LoaderCircle size={13} className="animate-spin" /> : <Plus size={13} />} Sample files
            </button>
          </div>
          {list.length === 0 && <p className="px-4 py-6 text-[12.5px] leading-snug text-[var(--p-muted)]">No applications yet. File one from the applicant view (step 7), or add the three sample files.</p>}
          <ul className="space-y-1.5 px-3 pb-4">
            {list.map((f) => {
              const st = STATUS[f.status];
              const on = current?.id === f.id;
              return (
                <li key={f.id}>
                  <button onClick={() => setSel(f.id)} className={`w-full rounded-2xl p-3 text-left transition ${on ? "bg-white shadow-md ring-1 ring-[var(--p-line)]" : "hover:bg-white/60"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[11px] text-[var(--p-muted)]">{f.id}</span>
                      <Pill tone={st.tone}>{st.label}</Pill>
                    </div>
                    <p className="mt-1 truncate text-[13.5px] font-semibold">{f.state.owner || "Applicant"}</p>
                    <p className="truncate text-[11.5px] text-[var(--p-muted)]">{f.state.address}</p>
                    <p className="mt-1 text-[10.5px] text-[var(--p-faint)]">
                      {f.state.application?.authority.toUpperCase()} · filed {ago(f.filedAt)}
                      {f.sample ? " · sample" : ""}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
        {current ? <Review key={current.id} f={current} /> : <div className="grid flex-1 place-items-center text-[13px] text-[var(--p-muted)]">Select an application.</div>}
      </main>
      )}
    </div>
  );
}

type Tab = "overview" | "drawings" | "3d" | "scrutiny" | "docs" | "site" | "timeline";

function Review({ f }: { f: Filing }) {
  const s = f.state;
  const d = useMemo(() => derive(s), [s]);
  const route = d.route;
  const items = useMemo(() => ruleItems(s, d), [s, d]);
  const fails = items.filter((i) => i.status === "fail");
  const reviews = items.filter((i) => i.status === "review");
  const total = d.feas.checks.length + d.rooms.length;
  const pct = Math.round(((total - items.length) / Math.max(1, total)) * 100);
  const [tab, setTab] = useState<Tab>("overview");
  const [note, setNote] = useState("");
  const [override, setOverride] = useState(false);
  const origin = d.plan.source === "suggested" ? { u: s.proposal.setbacks.side1, v: s.proposal.setbacks.front } : { u: s.placement.left, v: s.placement.front };
  const done = f.status === "approved" || f.status === "rejected";
  const lastReply = [...f.decisions].reverse().find((x) => x.action === "reply");
  const inspected = INSPECTION.filter(([k]) => f.inspection[k]).length;

  return (
    <section className="flex shrink-0 flex-col lg:min-h-0 lg:flex-1 lg:shrink lg:flex-row">
      <div className="flex flex-col lg:min-h-0 lg:flex-1">
        <div className="border-b border-[var(--p-line)] px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-[12px] text-[var(--p-muted)]">{f.id}</p>
            <Pill tone={STATUS[f.status].tone}>{STATUS[f.status].label}</Pill>
            <Pill tone="muted">{route.title}</Pill>
            <span className="ml-auto text-[11.5px] text-[var(--p-muted)]">Target: {route.sla.replace(/^Target /, "")}</span>
          </div>
          <h2 className="mt-1 text-[20px] font-semibold tracking-tight">{s.owner || "Applicant"}</h2>
          <p className="flex items-center gap-1 text-[12.5px] text-[var(--p-muted)]">
            <MapPin size={12} /> {s.address}
          </p>
          <div className="no-scrollbar mt-3 flex gap-1 overflow-x-auto">
            {(
              [
                ["overview", "Overview"],
                ["drawings", "Drawings"],
                ["3d", "3D model"],
                ["scrutiny", `Auto-scrutiny · ${pct}%`],
                ["docs", "Documents"],
                ["site", `Site inspection · ${inspected}/${INSPECTION.length}`],
                ["timeline", "Timeline"],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`h-8 shrink-0 rounded-full px-3 text-[12px] font-medium ${tab === k ? "bg-[var(--p-ink)] text-white" : "bg-[var(--p-sunk)] text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="p-scroll relative min-h-[50vh] lg:flex-1 lg:overflow-y-auto">
          {tab === "overview" && <Overview f={f} d={d} pct={pct} fails={fails.length} reviews={reviews.length} />}
          {tab === "drawings" && (
            <div className="paper-grid grid gap-4 p-5 md:grid-cols-2">
              <figure className="p-card p-3">
                <SiteSvg p={s.proposal} planW={d.plan.w} planD={d.plan.d} origin={origin} roadName={s.road?.name} className="h-[360px] w-full" />
                <figcaption className="mt-1 text-center text-[12px] font-medium">Site plan</figcaption>
              </figure>
              {d.plan.floors.map((fl) => (
                <figure key={fl.level} className="p-card p-3">
                  <FloorSvg plan={d.plan} floor={fl} className="h-[360px] w-full" />
                  <figcaption className="mt-1 text-center text-[12px] font-medium">{fl.label} plan</figcaption>
                </figure>
              ))}
            </div>
          )}
          {tab === "3d" && <Model s={s} d={d} />}
          {tab === "scrutiny" && (
            <div className="space-y-3 p-5">
              <p className="flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
                <ScanSearch size={15} className="text-[var(--p-accent)]" /> Automated drawing scrutiny against {s.region === "indore" ? "MP Bhumi Vikas Rules 2012" : "TN CDBR 2019"} and room-size norms. {total - items.length} of {total} checks pass.
              </p>
              {items.length === 0 && <p className="p-card p-4 text-[13px] font-medium text-[var(--p-pass)]">Every automated check passes.</p>}
              {items.map((it) => (
                <div key={it.key} className="p-card flex items-start gap-3 p-3.5">
                  <StatusDot s={it.status} />
                  <div className="min-w-0 flex-1 text-[12.5px]">
                    <p className="font-semibold">{it.title}</p>
                    <p className="font-mono text-[11.5px] text-[var(--p-muted)]">
                      Drawn: {it.proposed} · Allowed: {it.required}
                    </p>
                    <a href={it.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                      {it.source} <ArrowUpRight size={10} />
                    </a>
                  </div>
                </div>
              ))}
              <details className="p-card p-3.5 text-[12.5px]">
                <summary className="cursor-pointer font-semibold">Checks that pass ({d.feas.checks.filter((c) => c.status === "pass").length} site rules)</summary>
                <ul className="mt-2 space-y-1">
                  {d.feas.checks
                    .filter((c) => c.status === "pass")
                    .map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <StatusDot s="pass" /> {c.title}: <span className="font-mono text-[11.5px]">{c.proposed}</span>
                      </li>
                    ))}
                </ul>
              </details>
            </div>
          )}
          {tab === "docs" && (
            <ul className="space-y-2 p-5">
              {route.documents.map((doc) => {
                const name = doc.generated ? "Generated from the plan (Prach)" : s.docs?.[doc.id];
                const ok = !!f.inspection[`doc:${doc.id}`];
                return (
                  <li key={doc.id} className="p-card flex items-center gap-3 p-3.5 text-[12.5px]">
                    <FileText size={16} className={name ? "text-[var(--p-pass)]" : "text-[var(--p-review)]"} />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{doc.title}</p>
                      <p className="truncate text-[11.5px] text-[var(--p-muted)]">{name ?? (doc.required ? "Missing" : "Not applicable")}</p>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11.5px]">
                      <input type="checkbox" checked={ok} disabled={done} onChange={(e) => updateFiling(f.id, (x) => ({ ...x, inspection: { ...x.inspection, [`doc:${doc.id}`]: e.target.checked } }))} /> Verified
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {tab === "site" && (
            <div className="space-y-2 p-5">
              {INSPECTION.map(([k, label]) => (
                <label key={k} className="p-card flex items-center gap-3 p-3.5 text-[13px]">
                  <input
                    type="checkbox"
                    checked={!!f.inspection[k]}
                    disabled={done}
                    onChange={(e) => {
                      updateFiling(f.id, (x) => ({ ...x, inspection: { ...x.inspection, [k]: e.target.checked } }));
                      if (e.target.checked) decide(f.id, { by: officerName(), action: "inspected", text: label });
                    }}
                  />
                  {label}
                </label>
              ))}
              <label className="p-card flex items-center gap-3 p-3.5 text-[13px]">
                <Ruler size={15} className="text-[var(--p-accent)]" /> Road width measured on site (m)
                <input
                  className="p-input ml-auto h-9 w-24 font-mono"
                  type="number"
                  step="0.1"
                  disabled={done}
                  value={f.measuredRoadM ?? ""}
                  placeholder={s.proposal.roadWidthM.toFixed(1)}
                  onChange={(e) => updateFiling(f.id, (x) => ({ ...x, measuredRoadM: e.target.value ? +e.target.value : undefined }))}
                />
              </label>
              {f.measuredRoadM !== undefined && Math.abs(f.measuredRoadM - s.proposal.roadWidthM) > 0.5 && (
                <p className="rounded-xl bg-[rgba(201,138,23,.12)] px-3 py-2 text-[12.5px] text-[var(--p-review)]">The measured road ({f.measuredRoadM} m) differs from the application ({s.proposal.roadWidthM} m). The front setback and route may change; raise a query.</p>
              )}
            </div>
          )}
          {tab === "timeline" && (
            <ol className="space-y-2 p-5">
              {[...f.decisions].reverse().map((x, i) => (
                <li key={i} className="p-card p-3.5 text-[12.5px]">
                  <p className="flex items-center justify-between gap-2">
                    <b className="capitalize">{x.action}</b>
                    <span className="text-[11px] text-[var(--p-muted)]">{new Date(x.at).toLocaleString("en-IN")}</span>
                  </p>
                  <p className="text-[var(--p-muted)]">
                    {x.by} · {x.text}
                  </p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>

      {/* decision */}
      <aside className="p-scroll w-full shrink-0 space-y-4 border-t border-[var(--p-line)] bg-[#f6f1e8] p-5 lg:w-[340px] lg:overflow-y-auto lg:border-l lg:border-t-0">
        <div className="p-card p-4">
          <p className="p-kicker">Officer&apos;s decision</p>
          <p className="mt-1 text-[13px] leading-snug text-[var(--p-muted)]">
            {fails.length ? `${fails.length} automated check${fails.length > 1 ? "s" : ""} fail. Raise a query or reject, or approve with a recorded override.` : reviews.length ? `${reviews.length} item${reviews.length > 1 ? "s need" : " needs"} confirmation: ${[...new Set(reviews.map((r) => r.title.replace(/ · .*$/, "")))].join(", ")}.` : "All automated checks pass."}
          </p>
          {lastReply && f.status === "in-review" && <p className="mt-2 rounded-xl bg-[rgba(47,158,111,.1)] px-3 py-2 text-[12px] text-[var(--p-pass)]">Applicant replied: {lastReply.text}</p>}
        </div>
        {done ? (
          <div className={`p-card flex items-center gap-3 p-4 text-[13px] font-semibold ${f.status === "approved" ? "text-[var(--p-pass)]" : "text-[var(--p-fail)]"}`}>
            {f.status === "approved" ? <BadgeCheck size={18} /> : <CircleX size={18} />} {f.status === "approved" ? "Permit issued and signed" : "Application rejected"}
          </div>
        ) : (
          <>
            <textarea className="p-input h-28 resize-none py-2" placeholder="Note to the applicant (needed for a query or rejection)…" value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-1.5">
              {[...reviews, ...fails].slice(0, 4).map((it) => (
                <button key={it.key} className="rounded-full bg-[var(--p-sunk)] px-2.5 py-1 text-[11px] hover:bg-white" onClick={() => setNote((n) => (n ? `${n}\n` : "") + `${it.title}: ${it.instead || "please clarify."}`)}>
                  + {it.title}
                </button>
              ))}
            </div>
            <button
              className="p-btn w-full justify-center"
              disabled={!note.trim()}
              onClick={() => {
                decide(f.id, { by: officerName(), action: "query", text: note.trim() }, "query");
                setNote("");
              }}
            >
              <MessageSquareWarning size={15} /> Raise a query
            </button>
            {fails.length > 0 && (
              <label className="flex items-start gap-2 text-[11.5px] text-[var(--p-muted)]">
                <input type="checkbox" checked={override} onChange={(e) => setOverride(e.target.checked)} className="mt-0.5" /> Approve despite failing checks (recorded as an officer override)
              </label>
            )}
            <button
              className="p-btn p-btn-primary w-full justify-center"
              disabled={fails.length > 0 && !override}
              onClick={() => decide(f.id, { by: officerName(), action: "approved", text: `Planning permission and building permit issued${override ? " (officer override recorded)" : ""}. Fees: ${inr(route.fees.reduce((a, x) => a + (x.amount ?? 0), 0))} known items.` }, "approved")}
            >
              <PenLine size={15} /> Approve and sign the permit
            </button>
            <button className="p-btn w-full justify-center text-[var(--p-fail)]" disabled={!note.trim()} onClick={() => decide(f.id, { by: officerName(), action: "rejected", text: note.trim() }, "rejected")}>
              <CircleX size={15} /> Reject
            </button>
          </>
        )}
        <div className="p-card space-y-1.5 p-4 text-[12px]">
          <p className="flex items-center gap-2 font-semibold">
            <ClipboardList size={14} /> At a glance
          </p>
          <p className="flex justify-between">
            <span className="text-[var(--p-muted)]">Plot</span>
            {Math.round(d.measure.areaSqft).toLocaleString("en-IN")} sq ft
          </p>
          <p className="flex justify-between">
            <span className="text-[var(--p-muted)]">Built-up</span>
            {sqft(d.feas.builtUpM2)}
          </p>
          <p className="flex justify-between">
            <span className="text-[var(--p-muted)]">Height</span>
            {d.feas.heightM.toFixed(2)} m
          </p>
          <p className="flex justify-between">
            <span className="text-[var(--p-muted)]">{s.region === "indore" ? "FAR" : "FSI"}</span>
            {d.feas.fsi.toFixed(2)}
          </p>
          <p className="flex justify-between">
            <span className="text-[var(--p-muted)]">Documents</span>
            {route.documents.filter((x) => x.generated || s.docs?.[x.id]).length}/{route.documents.length}
          </p>
        </div>
        <button
          className="flex w-full items-center justify-center gap-1.5 text-[11.5px] text-[var(--p-faint)] hover:text-[var(--p-fail)]"
          onClick={() => {
            if (window.confirm(`Remove ${f.id} from this desk? This cannot be undone.`)) removeFiling(f.id);
          }}
        >
          <Trash2 size={12} /> Remove from desk
        </button>
      </aside>
    </section>
  );
}

function Overview({ f, d, pct, fails, reviews }: { f: Filing; d: ReturnType<typeof derive>; pct: number; fails: number; reviews: number }) {
  const s = f.state;
  const p = s.proposal;
  const rows: [string, string][] = [
    ["Plot", `${Math.round(d.measure.areaSqft).toLocaleString("en-IN")} sq ft · ${p.plotWidthM.toFixed(2)} × ${p.plotDepthM.toFixed(2)} m`],
    ["Survey / patta", `${s.surveyNo || "—"} · ${s.pattaNo || "—"}`],
    ["Abutting road", `${p.roadWidthM.toFixed(1)} m${s.road?.name ? ` · ${s.road.name}` : ""}`],
    ["Use", p.use === "residential" ? "Residential" : p.use === "commercial" ? "Commercial" : "Mixed"],
    ["Floors", `${p.stilt ? "Stilt + " : ""}${p.storeys} floor${p.storeys > 1 ? "s" : ""}${p.rooftop === "stair_head" ? " + stair head" : ""}`],
    ["Dwelling units", String(p.units)],
    ["Height", `${d.feas.heightM.toFixed(2)} m (limit ${d.feas.envelope.maxHeightM} m)`],
    ["Built-up", `${Math.round(d.feas.builtUpM2 * SQFT_PER_M2).toLocaleString("en-IN")} sq ft`],
    [s.region === "indore" ? "FAR / coverage" : "FSI / coverage", `${d.feas.fsi.toFixed(2)} / ${Math.round(d.feas.coverage * 100)}%`],
    ["Setbacks F/R/L/R", `${p.setbacks.front} / ${p.setbacks.rear} / ${p.setbacks.side1} / ${p.setbacks.side2} m`],
    ["Plan", `${d.plan.name} (${d.plan.source})`],
  ];
  return (
    <div className="grid gap-4 p-5 xl:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        <div className="p-card flex items-center gap-4 p-4">
          <div className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${fails ? "var(--p-fail)" : "var(--p-pass)"} ${pct * 3.6}deg, var(--p-sunk) 0)` }}>
            <div className="grid h-16 w-16 place-items-center rounded-full bg-[var(--p-card)] font-mono text-[18px] font-semibold">{pct}%</div>
          </div>
          <div className="text-[12.5px]">
            <p className="text-[15px] font-semibold">{fails ? `${fails} failing check${fails > 1 ? "s" : ""}` : reviews ? "Approvable, with checks" : "Clean file"}</p>
            <p className="text-[var(--p-muted)]">
              Automated pre-check, {d.route.authority.name}. {reviews} item{reviews === 1 ? "" : "s"} to confirm.
            </p>
          </div>
        </div>
        <dl className="p-card divide-y divide-[var(--p-line)]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 px-4 py-2 text-[12.5px]">
              <dt className="text-[var(--p-muted)]">{k}</dt>
              <dd className="text-right font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="space-y-4">
        <figure className="p-card overflow-hidden">
          <LiveTwin state={s} d={d} className="relative h-[300px] bg-[#120c08]" />
          <figcaption className="flex items-center gap-1.5 px-3 py-2 text-[11px] text-[var(--p-muted)]">
            <Box size={12} /> The filed model, live on its real street (the same 3D the applicant saw)
          </figcaption>
        </figure>
        {f.status === "approved" && <AsBuiltWatch />}
        <div className="p-card p-4 text-[12.5px]">
          <p className="mb-1 flex items-center gap-2 font-semibold">
            <CheckCheck size={14} /> Applicant&apos;s declarations
          </p>
          <p className="text-[var(--p-muted)]">
            E-signed by {s.application?.signedBy || s.owner}. The plan follows {s.region === "indore" ? "the MP Bhumi Vikas Rules 2012" : "TN CDBR 2019"}; documents attached are true copies; construction will follow the sanctioned plan, which Prach will check again after construction (as-built walk-around).
          </p>
        </div>
      </div>
    </div>
  );
}

function Model({ s, d }: { s: ProjectState; d: ReturnType<typeof derive> }) {
  const [osm, setOsm] = useState<OsmData | null>(null);
  const [focus, setFocus] = useState<number | "all">("all");
  useEffect(() => {
    let live = true;
    const place = PLACES.find((p) => p.id === s.placeId);
    const url = place?.osm ?? `/api/osm?lat=${s.pin.lat.toFixed(6)}&lng=${s.pin.lng.toFixed(6)}`;
    fetch(url)
      .then((r) => r.json())
      .then((j) => live && setOsm(parseOverpass(j)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [s.placeId, s.pin]);
  const origin = d.plan.source === "suggested" ? { u: s.proposal.setbacks.side1, v: s.proposal.setbacks.front } : { u: s.placement.left, v: s.placement.front };
  return (
    <div className="absolute inset-0 min-h-[420px]">
      <TwinCanvas measure={d.measure} osm={osm} proposal={s.proposal} pin={s.pin} plan={d.plan} origin={origin} focus={focus} labels envelope={null} setbacks={d.feas.envelope} existing={false} pins={rulePins(s, d)} hour={15} progress={null} initialView="aerial" />
      <div className="absolute left-3 top-3 flex flex-wrap gap-1 rounded-2xl bg-[#fbf8f2]/92 p-1 shadow-lg">
        {[...d.plan.floors.map((fl) => [fl.level, fl.label] as [number, string]), ["all", "Whole building"] as ["all", string]].map(([k, l]) => (
          <button key={String(k)} onClick={() => setFocus(k)} className={`h-8 rounded-xl px-3 text-[12px] font-medium ${focus === k ? "bg-[var(--p-ink)] text-white" : "hover:bg-[var(--p-sunk)]"}`}>
            {l}
          </button>
        ))}
      </div>
      {!osm && (
        <div className="absolute inset-0 grid place-items-center">
          <LoaderCircle className="animate-spin text-[var(--p-muted)]" />
        </div>
      )}
    </div>
  );
}

/** The signed-in officer, for the file's decision log. */
function officerName() {
  const s = getSession();
  return s ? `${s.name}, ${s.org.split(" · ")[0]}` : "Scrutiny officer";
}
