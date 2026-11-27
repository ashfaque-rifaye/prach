"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, ChevronDown, Download, ExternalLink, Fingerprint, MapPin, PenLine, Printer, ShieldAlert, Trash2 } from "lucide-react";
import { CountUp, Glass, Logo, Ring, StatusPill, fadeUp, stagger, statusColor } from "@/components/ui";
import { Envelope } from "@/components/Envelope";
import { BuildingTwin } from "@/components/BuildingTwin";
import { IllustrationCard } from "@/components/IllustrationCard";
import { deleteInspection, loadInspection, saveInspection } from "@/lib/store";
import { evaluate, summarize } from "@/lib/rules/engine";
import { PACKS } from "@/lib/rules/packs";
import { download, evidencePack } from "@/lib/evidence";
import type { Check, Inspection, Photo } from "@/lib/types";
import { useParams, useRouter } from "next/navigation";

const FIELD_FOR: Record<Check["category"], string | null> = {
  floors: "storeys",
  height: "storeys",
  use: "groundFloorUse",
  stilt: "stilt",
  rooftop: "rooftop",
  basement: "basement",
  setback: null,
};

const VERIF_LABEL = {
  gazette: { t: "Primary source", c: "var(--mint)" },
  "secondary-copy": { t: "Copy of rule text · verify vs gazette", c: "var(--amber)" },
  "secondary-summary": { t: "Secondary summary · verify", c: "var(--amber)" },
} as const;

function EvidenceThumb({ photo, boxes, tone }: { photo: Photo; boxes: { x: number; y: number; w: number; h: number; note: string }[]; tone: string }) {
  return (
    <div className="relative aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-2xl ring-1 ring-white/15">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.dataUrl} alt={photo.slot} className="h-full w-full object-cover" />
      {boxes.map((b, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, scale: 1.2 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2 + i * 0.1 }}
          className="absolute rounded-md"
          style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, boxShadow: `0 0 0 2px ${tone}, 0 0 18px ${tone}` }}
          title={b.note}
        />
      ))}
      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[9.5px] backdrop-blur">{photo.slot}</span>
    </div>
  );
}

function CheckCard({ c, inspection, open, onToggle }: { c: Check; inspection: Inspection; open: boolean; onToggle: () => void }) {
  const tone = statusColor(c.status);
  const field = FIELD_FOR[c.category];
  const v = inspection.verdicts;
  const evidence: { photo: Photo; boxes: { x: number; y: number; w: number; h: number; note: string }[] }[] = [];
  if (field && v) {
    const byPhoto = new Map<number, { x: number; y: number; w: number; h: number; note: string }[]>();
    for (const e of [...v.proposer.evidence, ...v.verifier.evidence].filter((e) => e.field === field)) {
      const list = byPhoto.get(e.photo) ?? [];
      if (e.box) list.push({ ...e.box, note: e.note });
      byPhoto.set(e.photo, list);
    }
    for (const [idx, boxes] of byPhoto) if (inspection.photos[idx]) evidence.push({ photo: inspection.photos[idx], boxes });
  }
  const notes = v && field ? [...v.proposer.evidence, ...v.verifier.evidence].filter((e) => e.field === field).map((e) => e.note) : [];

  return (
    <motion.div variants={fadeUp} layout id={`check-${c.id}`} className="scroll-mt-24">
      <Glass className="overflow-hidden">
        <button onClick={onToggle} className="flex w-full items-center gap-4 p-4 text-left sm:p-5">
          <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: tone, boxShadow: `0 0 14px ${tone}` }} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[15.5px] font-semibold tracking-tight">{c.title}</p>
              <StatusPill status={c.status} small />
              {c.status === "deviation" && c.severity === "critical" && <span className="rounded-full bg-rose/15 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-rose">critical</span>}
            </div>
            <p className="mt-1 text-[13px] leading-snug text-muted">{c.explanation}</p>
          </div>
          <motion.span animate={{ rotate: open ? 180 : 0 }}>
            <ChevronDown size={18} className="text-faint" />
          </motion.span>
        </button>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 260, damping: 30 }}>
              <div className="space-y-4 border-t border-white/10 px-4 pb-5 pt-4 sm:px-5">
                <div className="grid grid-cols-3 gap-2">
                  {[
                    ["Sanctioned", c.sanctioned, "var(--cyan)"],
                    ["Rule allows", c.statutory, "var(--violet)"],
                    ["Observed", c.observed, tone],
                  ].map(([k, val, col]) => (
                    <div key={k} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
                      <p className="text-[10.5px] uppercase tracking-wider text-faint">{k}</p>
                      <p className="num mt-1 text-[13.5px] font-semibold" style={{ color: col }}>
                        {val}
                      </p>
                    </div>
                  ))}
                </div>
                {evidence.length > 0 && (
                  <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                    {evidence.map((e) => (
                      <EvidenceThumb key={e.photo.id} photo={e.photo} boxes={e.boxes} tone={tone} />
                    ))}
                  </div>
                )}
                {notes.length > 0 && (
                  <ul className="space-y-1 text-[12.5px] text-muted">
                    {notes.map((n, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-faint">{i < (v?.proposer.evidence.filter((e) => e.field === field).length ?? 0) ? "A" : "B"}</span>
                        {n}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="space-y-2">
                  {c.rules.map((r) => (
                    <div key={r.id} className="rounded-2xl bg-white/[0.035] p-3 ring-1 ring-white/[0.06]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11.5px] font-semibold text-ink">{r.code}</span>
                        <span className="text-[11px]" style={{ color: VERIF_LABEL[r.verification].c }}>
                          · {r.id === "sanction" ? "This permit" : VERIF_LABEL[r.verification].t}
                        </span>
                        {r.source && (
                          <a href={r.source} target="_blank" rel="noreferrer" className="ml-auto text-faint hover:text-ink" aria-label="Open source">
                            <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{r.text}</p>
                    </div>
                  ))}
                </div>
                <p className="font-mono text-[10.5px] text-faint">
                  source: {c.source} · models: {c.agreement}
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Glass>
    </motion.div>
  );
}

export function MemoFromParams() {
  const { id } = useParams<{ id: string }>();
  return <MemoView id={id} />;
}

export function MemoView({ id }: { id: string }) {
  const router = useRouter();
  const [i, setI] = useState<Inspection | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    loadInspection(id).then((x) => {
      setI(x ?? null);
      const first = x?.checks?.find((c) => c.status === "deviation");
      if (first) setOpen(first.id);
    });
  }, [id]);

  if (i === undefined) return <div className="flex h-[60vh] items-center justify-center"><div className="shimmer h-40 w-full max-w-xl rounded-3xl bg-white/5" /></div>;
  if (i === null)
    return (
      <Glass className="mx-auto mt-16 max-w-md p-8 text-center">
        <p className="text-lg font-semibold">Memo not found on this device</p>
        <p className="mt-2 text-sm text-muted">Memos are stored only in the browser that created them.</p>
        <Link href="/inspect?demo=1" className="btn-primary mt-6">Run the demo</Link>
      </Glass>
    );

  const checks = i.checks ?? (i.observation ? evaluate(i.permit, i.observation) : []);
  const s = summarize(checks);
  const pack = PACKS[i.permit.jurisdiction];
  const order = { deviation: 0, needs_human: 1, pass: 2 } as const;
  const sorted = [...checks].sort((a, b) => order[a.status] - order[b.status]);
  const obs = i.observation;
  const reqFront = Math.max(i.permit.setbacks.front, pack.status === "ready" ? pack.frontSetbackM(i.permit.areaClass, i.permit.roadWidthM) : 0);
  const headline =
    s.status === "deviations" ? `${s.deviations} deviation${s.deviations > 1 ? "s" : ""} from the sanction` : s.status === "review" ? "No deviations confirmed yet" : "Built as sanctioned";
  const heroTone = s.status === "deviations" ? "rose" : s.status === "review" ? "amber" : "mint";

  async function approve() {
    if (!i || !name.trim()) return;
    const next = { ...i, approvedBy: name.trim(), approvedAt: new Date().toISOString() };
    await saveInspection(next);
    setI(next);
  }

  return (
    <motion.div variants={stagger(0.06)} initial="hidden" animate="show" className="print-sheet space-y-4">
      <motion.header variants={fadeUp} className="no-print flex items-center justify-between gap-2 pt-2">
        <Link href="/memos" className="btn-ghost h-11 w-11 !px-0" aria-label="Back">
          <ArrowLeft size={18} />
        </Link>
        <Logo size={26} />
        <div className="flex gap-2">
          <button className="btn-ghost h-11 w-11 !px-0" onClick={() => window.print()} aria-label="Print or save as PDF">
            <Printer size={17} />
          </button>
          <button className="btn-ghost h-11 w-11 !px-0" onClick={() => download(`prach-evidence-${i.id}.json`, JSON.stringify(evidencePack(i, checks), null, 2))} aria-label="Download evidence pack">
            <Download size={17} />
          </button>
        </div>
      </motion.header>

      {/* Verdict hero */}
      <motion.section variants={fadeUp}>
        <Glass strong className="overflow-hidden p-6 sm:p-8">
          <div className="pointer-events-none absolute -left-20 -top-28 h-80 w-80 rounded-full opacity-50 blur-3xl" style={{ background: `radial-gradient(circle, var(--${heroTone === "rose" ? "rose" : heroTone === "amber" ? "amber" : "mint"}), transparent 65%)` }} />
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
            <Ring
              value={s.score / 100}
              tone={heroTone as "rose" | "amber" | "mint"}
              size={140}
              label={<span className="text-[34px] font-semibold tracking-tight"><CountUp to={s.score} />%</span>}
              sub={<span className="text-[10.5px] text-muted">checks match</span>}
            />
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Permit-match memo {i.mode === "demo" && <span className="text-amber">· synthetic demo</span>}</p>
              <h1 className="mt-2 text-[28px] font-semibold leading-tight tracking-[-0.025em] sm:text-[36px]">{headline}</h1>
              <p className="mt-1.5 truncate text-[14px] text-muted">{i.permit.address || "Site address not given"}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-[12px]">
                <span className="rounded-full bg-rose/15 px-3 py-1 font-medium text-rose">{s.deviations} deviations</span>
                <span className="rounded-full bg-amber/15 px-3 py-1 font-medium text-amber">{s.review} for a person</span>
                <span className="rounded-full bg-mint/15 px-3 py-1 font-medium text-mint">{s.passed} match</span>
              </div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Permit", i.permit.permitNo || "—"],
              ["Route", `${i.permit.route} · ${pack.short}`],
              ["Sanction", `${i.permit.sanctionedStoreys} floors · ${i.permit.sanctionedHeightM} m`],
              ["Inspected", new Date(i.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
                <p className="text-[10.5px] uppercase tracking-wider text-faint">{k}</p>
                <p className="mt-0.5 truncate text-[13px] font-medium">{v}</p>
              </div>
            ))}
          </div>
        </Glass>
      </motion.section>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.25fr]">
        <motion.section variants={fadeUp} className="min-w-0 space-y-4">
          <Glass className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Sanctioned envelope vs built</p>
              <span className="font-mono text-[10.5px] text-faint">
                <span className="no-print">3D twin</span>
                <span className="hidden print:inline">side section</span>
              </span>
            </div>
            <div className="no-print mt-3">
              <BuildingTwin
                permit={i.permit}
                obs={obs}
                checks={checks}
                focus={open}
                onPick={(id) => {
                  setOpen(id);
                  setTimeout(() => document.getElementById(`check-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
                }}
                className="h-[360px] sm:h-[420px]"
              />
            </div>
            <div className="mt-3 hidden print:block">
              <Envelope
                sanctionedHeightM={i.permit.sanctionedHeightM}
                sanctionedStoreys={i.permit.sanctionedStoreys}
                observedStoreys={obs?.storeys.agreement === "agree" ? obs.storeys.value : null}
                observedHeightM={obs?.heightM.value ?? null}
                reqFrontM={reqFront}
                obsFrontM={obs?.setbacks.front.value ?? null}
                terraceRoom={obs?.rooftop.value === "room" || obs?.rooftop.value === "partial_floor"}
              />
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-muted">
              <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t-2 border-dashed border-cyan" /> Sanctioned</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose/60" /> Outside sanction</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-amber" /> Needs a person</span>
            </div>
          </Glass>

          {i.mode === "demo" && <IllustrationCard />}

          {/* Evidence */}
          <Glass className="p-5">
            <p className="text-sm font-semibold">Sealed evidence</p>
            <p className="text-[12px] text-muted">Each photo is fingerprinted with SHA-256 at capture.</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {i.photos.map((p) => (
                <div key={p.id} className="overflow-hidden rounded-2xl ring-1 ring-white/10">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.dataUrl} alt={p.slot} className="aspect-square w-full object-cover" />
                  <div className="space-y-0.5 bg-white/[0.04] px-2 py-1.5">
                    <p className="flex items-center gap-1 font-mono text-[9.5px] text-muted"><Fingerprint size={10} /> {p.sha256.slice(0, 10)}</p>
                    <p className="flex items-center gap-1 font-mono text-[9.5px] text-faint"><MapPin size={10} /> {p.lat ? `${p.lat.toFixed(4)},${p.lng?.toFixed(4)}` : "no GPS"}</p>
                  </div>
                </div>
              ))}
            </div>
            {i.memoHash && <p className="mt-3 break-all font-mono text-[10.5px] text-faint">memo sha256 {i.memoHash}</p>}
          </Glass>
        </motion.section>

        <motion.section variants={stagger(0.05)} className="min-w-0 space-y-3">
          {sorted.map((c) => (
            <CheckCard key={c.id} c={c} inspection={i} open={open === c.id} onToggle={() => setOpen(open === c.id ? null : c.id)} />
          ))}
        </motion.section>
      </div>

      {/* Sign-off */}
      <motion.section variants={fadeUp}>
        <Glass strong className="p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="flex-1">
              <p className="flex items-center gap-2 text-[15px] font-semibold">
                {i.approvedBy ? <BadgeCheck size={18} className="text-mint" /> : <PenLine size={18} className="text-violet" />}
                {i.approvedBy ? "Reviewed and signed" : "Human review"}
              </p>
              <p className="mt-1 text-[13px] text-muted">
                {i.approvedBy
                  ? `${i.approvedBy} · ${new Date(i.approvedAt!).toLocaleString("en-IN")}`
                  : `${s.review} check${s.review === 1 ? "" : "s"} need a person. The memo is triage evidence for a valuer, officer or buyer, not an enforcement order.`}
              </p>
            </div>
            {!i.approvedBy && (
              <div className="no-print flex w-full gap-2 sm:w-auto">
                <input className="field sm:w-56" placeholder="Reviewer name" value={name} onChange={(e) => setName(e.target.value)} />
                <button className="btn-primary shrink-0" disabled={!name.trim()} onClick={approve}>
                  Sign
                </button>
              </div>
            )}
          </div>
        </Glass>
      </motion.section>

      <motion.div variants={fadeUp} className="no-print flex items-center justify-between px-1">
        <p className="flex items-center gap-2 text-[11.5px] text-faint">
          <ShieldAlert size={13} /> {pack.statusNote}
        </p>
        <button
          className="ml-4 shrink-0 text-[12px] text-faint hover:text-rose"
          onClick={async () => {
            await deleteInspection(i.id);
            router.push("/memos");
          }}
        >
          <Trash2 size={14} className="inline" /> Delete
        </button>
      </motion.div>
    </motion.div>
  );
}
