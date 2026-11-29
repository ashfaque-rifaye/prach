"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, MoveRight } from "lucide-react";
import type { PlotFrame } from "@/lib/project/frame";
import type { LatLng } from "@/lib/site/geo";
import { AiMark } from "@/components/AiMark";
import { track } from "@/lib/analytics/track";

/**
 * The AI looks at the satellite photo with your frame drawn on it, says whether
 * it sits on one real plot, and offers a nudge you can apply with one tap.
 */
type Result = { aligned: boolean; confidence: number; summary: string; inside: string; issues: string[]; move_north_m: number; move_east_m: number; rotate_deg: number; model: string; source: string; image: string };

const M = 111_320;
// Results per frame position: re-mounting the panel (guide, step changes) never re-spends.
const memo = new Map<string, Result>();
const keyOf = (c: PlotFrame["corners"]) => c.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join("|");
function nudge(c: PlotFrame["corners"], north: number, east: number, rot: number): PlotFrame["corners"] {
  const lat0 = c.reduce((s, p) => s + p.lat, 0) / 4,
    lng0 = c.reduce((s, p) => s + p.lng, 0) / 4;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const a = (rot * Math.PI) / 180;
  return c.map((p) => {
    const e = (p.lng - lng0) * M * k,
      n = (p.lat - lat0) * M;
    const e2 = e * Math.cos(a) + n * Math.sin(a),
      n2 = -e * Math.sin(a) + n * Math.cos(a);
    return { lat: lat0 + (n2 + north) / M, lng: lng0 + (e2 + east) / (M * k) };
  }) as PlotFrame["corners"];
}

export function FrameCheck({ corners, pin, onApply }: { corners: PlotFrame["corners"]; pin: LatLng; onApply: (c: PlotFrame["corners"]) => void }) {
  const [ai, setAi] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(() => memo.get(keyOf(corners)) ?? null);
  const [err, setErr] = useState<string | null>(null);
  const ran = useRef(false);

  const run = useCallback(async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch("/api/ai/frame-check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ corners, pin }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Frame check failed");
      setRes(j);
      memo.set(keyOf(corners), j);
      track("frame_check", { aligned: !!j.aligned, confidence: Math.round(Number(j.confidence ?? 0) * 100) });
      const move = Math.hypot(j.move_north_m, j.move_east_m);
      const fine = !j.aligned && move < 1 && Math.abs(j.rotate_deg) <= 3;
      const text = j.aligned ? `The frame sits on one plot. Inside: ${j.inside}` : fine ? `The frame fits the plot; the AI suggests an optional ${move.toFixed(1)} m fine-tune.` : `Check the frame: ${j.issues[0] ?? j.summary}${move > 0.3 ? ` I can nudge it about ${move.toFixed(1)} m for you.` : ""}`;
      window.dispatchEvent(new CustomEvent("prach-hint", { detail: { text, speak: true } }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [corners, pin]);

  useEffect(() => {
    fetch("/api/ai/plan")
      .then((r) => r.json())
      .then((j) => setAi(!!j.ai))
      .catch(() => setAi(false));
  }, []);
  // run once, on its own, the first time the frame step opens
  useEffect(() => {
    if (!ai || ran.current) return;
    ran.current = true;
    if (memo.has(keyOf(corners))) return;
    const t = window.setTimeout(run, 400);
    return () => window.clearTimeout(t);
  }, [ai, run]);

  if (ai === false) return null;
  const move = res ? Math.hypot(res.move_north_m, res.move_east_m) : 0;
  const fine = !!res && !res.aligned && move < 1 && Math.abs(res.rotate_deg) <= 3;
  const dir = res ? `${Math.abs(res.move_north_m) >= 0.1 ? `${Math.abs(res.move_north_m).toFixed(1)} m ${res.move_north_m > 0 ? "north" : "south"}` : ""}${Math.abs(res.move_north_m) >= 0.1 && Math.abs(res.move_east_m) >= 0.1 ? ", " : ""}${Math.abs(res.move_east_m) >= 0.1 ? `${Math.abs(res.move_east_m).toFixed(1)} m ${res.move_east_m > 0 ? "east" : "west"}` : ""}${Math.abs(res.rotate_deg) >= 0.5 ? `, rotate ${res.rotate_deg.toFixed(0)}°` : ""}` : "";
  return (
    <div data-coach="framecheck" className="overflow-hidden rounded-[20px] border border-[rgba(224,115,74,.35)] bg-gradient-to-br from-[#fff6ea] to-[#fbe9d6]">
      <div className="flex items-center gap-2 px-4 pt-3.5">
        <AiMark />
        <p className="text-[13px] font-semibold">AI frame check</p>
        <button onClick={run} disabled={busy} className="ml-auto rounded-full bg-white/80 px-2.5 py-1 text-[11px] font-semibold ring-1 ring-[var(--p-line)] disabled:opacity-50">
          {busy ? "Checking…" : res ? "Check again" : "Check now"}
        </button>
      </div>
      {busy && !res && (
        <p className="flex items-center gap-2 px-4 pb-4 pt-2 text-[12.5px] text-[var(--p-muted)]">
          <LoaderCircle size={14} className="animate-spin text-[var(--p-accent)]" /> Gemini is reading the satellite photo around your frame…
        </p>
      )}
      {err && <p className="px-4 pb-3 pt-2 text-[12px] text-[var(--p-fail)]">{err}</p>}
      {res && (
        <div className="grid grid-cols-[112px_1fr] gap-3 p-4 pt-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={res.image} alt="What the AI saw: the satellite photo with your frame" className="h-28 w-28 rounded-xl object-cover ring-1 ring-black/10" />
          <div className="min-w-0 text-[12px] leading-snug">
            <span className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold ${res.aligned || fine ? "bg-[rgba(47,158,111,.15)] text-[var(--p-pass)]" : "bg-[rgba(201,138,23,.16)] text-[#8a5d0c]"}`}>
              {res.aligned ? "Sits on one plot" : fine ? "Fits the plot" : "Needs a nudge"} · {Math.round(res.confidence * 100)}%
            </span>
            <p className="mt-1.5 text-[#3d2e21]">{res.summary}</p>
            {res.issues.length > 0 && (
              <ul className="mt-1 list-disc pl-4 text-[var(--p-muted)]">
                {res.issues.slice(0, 3).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          {!res.aligned && move > 0.3 && (
            <button onClick={() => onApply(nudge(corners, res.move_north_m, res.move_east_m, res.rotate_deg))} className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-[var(--p-ink)] py-2.5 text-[12.5px] font-semibold text-white">
              <MoveRight size={14} /> {fine ? "Optional fine-tune" : "Apply the AI’s nudge"} ({dir})
            </button>
          )}
          <p className="col-span-2 text-[10.5px] text-[var(--p-faint)]">
            {res.source} · {res.model}. The AI advises; you confirm the boundary.
          </p>
        </div>
      )}
    </div>
  );
}
