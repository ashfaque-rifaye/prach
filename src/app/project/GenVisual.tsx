"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { Check, ImageIcon, LoaderCircle, X } from "lucide-react";
import { AiMark } from "@/components/AiMark";
import type { VisualSpec } from "@/lib/ai/assistReply";

const PALETTE = ["#e8743b", "#f0a35e", "#6a8caf", "#7aa37a", "#c9a227", "#a26ea8", "#5aa5a0", "#b0786a"];
const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-IN") : String(Math.round(v * 10) / 10));

/**
 * Generative UI for Ask Prach: the model picks a kind of visual and fills in numbers from the
 * project's facts; the app draws it with its own components. Pictures ("image") are only made
 * when the user taps Show me.
 */
export function GenVisual({ v, facts, model }: { v: VisualSpec; facts?: string; model?: string }) {
  const items = v.items ?? [];
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-2 overflow-hidden rounded-2xl border border-[var(--p-line)] bg-white/80 p-3 shadow-[0_6px_20px_-12px_rgba(60,40,20,.35)]">
      <p className="mb-2 flex items-center gap-1.5 text-[11.5px] font-semibold">
        {v.title}
        <AiMark size="xs" label={model?.startsWith("gemini") ? "Gemini" : "AI"} className="ml-auto" />
      </p>
      {v.kind === "bars" && <Bars items={items} unit={v.unit} />}
      {v.kind === "checklist" && (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-start gap-2 text-[12px] leading-snug">
              <span className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full ${it.ok === false ? "bg-[var(--p-fail,#d4583b)]" : "bg-[var(--p-pass,#4f9a5b)]"} text-white`}>{it.ok === false ? <X size={10} strokeWidth={3} /> : <Check size={10} strokeWidth={3} />}</span>
              <span>
                <b className="font-medium">{it.label}</b>
                {it.note && <span className="text-[var(--p-muted)]"> · {it.note}</span>}
              </span>
            </motion.li>
          ))}
        </ul>
      )}
      {v.kind === "split" && <Split items={items} unit={v.unit} />}
      {v.kind === "steps" && (
        <ol className="relative ml-2 border-l-2 border-dashed border-[var(--p-line)] pl-4">
          {items.map((it, i) => (
            <motion.li key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="relative mb-2 text-[12px] leading-snug last:mb-0">
              <span className="absolute -left-[23px] top-0.5 grid size-[14px] place-items-center rounded-full bg-[var(--p-accent)] text-[8px] font-bold text-white">{i + 1}</span>
              <b className="font-medium">{it.label}</b>
              {it.note && <span className="block text-[11px] text-[var(--p-muted)]">{it.note}</span>}
            </motion.li>
          ))}
        </ol>
      )}
      {v.kind === "image" && <Picture prompt={v.prompt ?? v.title} facts={facts} />}
    </motion.div>
  );
}

function Bars({ items, unit }: { items: NonNullable<VisualSpec["items"]>; unit?: string }) {
  const max = Math.max(1, ...items.flatMap((i) => [i.value ?? 0, i.limit ?? 0])) * 1.08;
  return (
    <div className="space-y-2">
      {items.map((it, i) => {
        const v = it.value ?? 0;
        const over = it.limit != null && it.ok !== true && (it.ok === false || v > it.limit);
        return (
          <div key={i} className="text-[11.5px]">
            <div className="mb-0.5 flex justify-between gap-2">
              <span className="truncate">{it.label}</span>
              <span className="font-mono tabular-nums text-[var(--p-muted)]">
                {fmt(v)}
                {it.limit != null && <> / {fmt(it.limit)}</>} {unit}
              </span>
            </div>
            <div className="relative h-2.5 rounded-full bg-[var(--p-sunk)]">
              <motion.div initial={{ width: 0 }} animate={{ width: `${(v / max) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.08, ease: "easeOut" }} className={`h-full rounded-full ${over ? "bg-[#d4583b]" : "bg-gradient-to-r from-[#e8743b] to-[#f0a35e]"}`} />
              {it.limit != null && <span title="Limit" className="absolute -top-1 h-[18px] w-[2px] rounded bg-[var(--p-ink)]" style={{ left: `${(it.limit / max) * 100}%` }} />}
            </div>
          </div>
        );
      })}
      {items.some((i) => i.limit != null) && <p className="text-[10px] text-[var(--p-faint)]">Dark tick = the limit in the rules</p>}
    </div>
  );
}

function Split({ items, unit }: { items: NonNullable<VisualSpec["items"]>; unit?: string }) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value ?? 0), 0) || 1;
  // each slice's share, and where it starts (the sum of the shares before it), worked out before render
  const share = items.map((it) => Math.max(0, it.value ?? 0) / total);
  const start = share.map((_, i) => share.slice(0, i).reduce((s, f) => s + f, 0));
  const R = 34,
    C = 2 * Math.PI * R;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 90 90" className="size-[88px] shrink-0 -rotate-90">
        <circle cx="45" cy="45" r={R} fill="none" stroke="var(--p-sunk)" strokeWidth="14" />
        {items.map((_, i) => (
          <motion.circle key={i} cx="45" cy="45" r={R} fill="none" stroke={PALETTE[i % PALETTE.length]} strokeWidth="14" strokeDasharray={`${share[i] * C} ${C}`} strokeDashoffset={-start[i] * C} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.1 }} />
        ))}
      </svg>
      <ul className="min-w-0 space-y-1 text-[11.5px]">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-1.5">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="truncate">{it.label}</span>
            <span className="ml-auto pl-2 font-mono tabular-nums text-[var(--p-muted)]">
              {fmt(it.value ?? 0)} {unit}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Picture({ prompt, facts }: { prompt: string; facts?: string }) {
  const [img, setImg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const make = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/ai/visualize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, facts }) });
      const j = (await r.json()) as { image?: string; error?: string };
      if (!r.ok || !j.image) throw new Error(j.error ?? "No picture");
      setImg(j.image);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No picture");
    } finally {
      setBusy(false);
    }
  };
  if (img)
    return (
      <figure>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={img} alt={prompt} className="w-full rounded-xl" />
        <figcaption className="mt-1 text-[10px] text-[var(--p-faint)]">AI picture · Gemini 2.5 Flash Image · an impression, not the drawing</figcaption>
      </figure>
    );
  return (
    <div className="rounded-xl bg-[var(--p-sunk)] p-2.5">
      <p className="text-[11.5px] leading-snug text-[var(--p-muted)]">{prompt}</p>
      <button onClick={make} disabled={busy} className="p-btn p-btn-primary mt-2 h-8 text-[12px]">
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ImageIcon size={14} />} {busy ? "Gemini is drawing…" : "Show me"}
      </button>
      {err && <p className="mt-1 text-[11px] text-[#b4472e]">{err}</p>}
    </div>
  );
}
