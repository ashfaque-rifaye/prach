"use client";

import { useState } from "react";
import { CheckCircle2, CircleAlert, LoaderCircle } from "lucide-react";
import { AiMark } from "@/components/AiMark";
import { track } from "@/lib/analytics/track";
import type { Derived, ProjectState } from "@/lib/project/project";

/** AI document check: Gemini reads the attached papers and cross-checks them with the project. */
export function DocCheck({ docs, state, d }: { docs: Record<string, string>; state: ProjectState; d: Derived }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ summary: string; checks: { doc: string; ok: boolean; note: string }[]; model: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const ids = Object.entries(docs)
    .filter(([, v]) => v.startsWith("sample:"))
    .map(([k]) => k);
  if (!ids.length) return null;
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/ai/doc-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ docs: ids, facts: { owner: state.owner, survey: state.surveyNo, areaSqft: d.measure.areaSqft, widthM: d.measure.widthM, depthM: d.measure.depthM, address: state.address } }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Document check failed");
      setRes(j);
      const bad = (j.checks as { ok: boolean }[]).filter((x) => !x.ok).length;
      track("doc_check", { docs: (j.checks as unknown[]).length, problems: bad });
      window.dispatchEvent(new CustomEvent("prach-hint", { detail: { text: bad ? `I read the documents: ${bad} thing${bad > 1 ? "s" : ""} to fix before filing. ${j.summary}` : `I read the documents and they match the project. ${j.summary}`, speak: true } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-[rgba(224,115,74,.35)] bg-gradient-to-br from-[#fff6ea] to-[#fbe9d6] p-3">
      <button onClick={run} disabled={busy} className="flex w-full items-center gap-2 text-left text-[12.5px] font-semibold">
        <AiMark /> {busy ? "Reading your documents…" : res ? "Check the documents again" : "Check the documents with AI"}
        {busy && <LoaderCircle size={14} className="ml-auto animate-spin text-[var(--p-accent)]" />}
      </button>
      {err && <p className="mt-2 text-[12px] text-[var(--p-fail)]">{err}</p>}
      {res && (
        <div className="mt-2 space-y-1.5 text-[12px]">
          <p className="text-[#3d2e21]">{res.summary}</p>
          {res.checks.map((c) => (
            <p key={c.doc + c.note} className="flex items-start gap-2 rounded-lg bg-white/70 px-2.5 py-1.5">
              {c.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-[var(--p-pass)]" /> : <CircleAlert size={14} className="mt-0.5 shrink-0 text-[var(--p-review)]" />}
              <span>
                <b className="capitalize">{c.doc}</b> · {c.note}
              </span>
            </p>
          ))}
          <p className="text-[10.5px] text-[var(--p-faint)]">{res.model} · the officer still verifies the originals.</p>
        </div>
      )}
    </div>
  );
}
