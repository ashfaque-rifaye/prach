"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Leaf, LoaderCircle, ScanSearch } from "lucide-react";
import { AiMark } from "@/components/AiMark";
import type { Derived, ProjectState } from "@/lib/project/project";
import { comfortTips, MIN_CONFIDENCE, spotChecks, type SpotFeature } from "@/lib/rules/location";
import { Section } from "./kit";

type Scan = { summary: string; features: SpotFeature[]; model: string; source: string; image: string };
const memo = new Map<string, Scan>();
const keyOf = (s: ProjectState) => s.corners.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|");

/**
 * Checks for this exact spot: Gemini reads the satellite photo around the plot,
 * the rule engine maps each sighting to the clearance it triggers, and comfort
 * tips come from the plot's orientation and the city's climate.
 */
export function SpotScan({ state, d }: { state: ProjectState; d: Derived }) {
  const k = keyOf(state);
  const [fetched, setScan] = useState<Scan | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (memo.has(k)) return;
    let live = true;
    fetch("/api/ai/site-scan", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ corners: state.corners }) })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Scan failed");
        memo.set(k, j);
        if (live) setScan(j);
      })
      .catch((e) => live && setErr(e instanceof Error ? e.message : "Scan failed"));
    return () => {
      live = false;
    };
  }, [k, state.corners]);

  const scan = memo.get(k) ?? fetched;
  const tips = comfortTips(state.region, d.measure.bearing, d.feas.footprintM2);
  const found = scan ? spotChecks(scan.features, state.region) : null;

  return (
    <>
      <Section kicker={<span className="inline-flex items-center gap-1.5">This exact spot <AiMark size="xs" label="Gemini" /></span>} title="What is around the plot, and the rules it brings" right={<ScanSearch size={16} className="text-[var(--p-accent)]" />}>
        {!scan && !err && (
          <p data-coach="spotscan-busy" className="flex items-center gap-2 rounded-2xl bg-[var(--p-sunk)] px-3.5 py-3 text-[12.5px] text-[var(--p-muted)]">
            <LoaderCircle size={14} className="animate-spin" /> Gemini is reading the satellite photo 190 m around the plot…
          </p>
        )}
        {err && <p className="rounded-2xl bg-[var(--p-sunk)] px-3.5 py-3 text-[12px] text-[var(--p-muted)]">Spot scan unavailable ({err}). The drawing checks below still apply.</p>}
        {scan && found && (
          <div data-coach="spotscan" className="space-y-2">
            <div className="p-card overflow-hidden p-0">
              <SpotRadar image={scan.image} features={scan.features} counted={new Set(found.checks.map((c) => c.kind))} />
              <div className="p-3 text-[12px] leading-snug">
                <p className="font-semibold">{found.checks.length ? `${found.checks.length} thing${found.checks.length > 1 ? "s" : ""} here change what you can build` : "Nothing around the plot adds a rule"}</p>
                <p className="mt-1 text-[var(--p-muted)]">
                  <Hl text={scan.summary} />
                </p>
                <p className="mt-1 text-[10.5px] text-[var(--p-faint)]">
                  {scan.model} · {scan.source}. Only sightings at {Math.round(MIN_CONFIDENCE * 100)}%+ confidence become checks; confirm on site.
                </p>
              </div>
            </div>
            {found.checks.map((c) => (
              <div key={c.key} className="p-card p-3.5">
                <p className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <span className={`h-2 w-2 rounded-full ${c.status === "review" ? "bg-[var(--p-review)]" : "bg-[var(--p-accent)]"}`} /> {c.title}
                  <AiMark size="xs" label={`${Math.round(c.confidence * 100)}%`} className="ml-auto" />
                </p>
                <p className="mt-1 text-[12px] text-[var(--p-muted)]">
                  Gemini saw: <Hl text={c.seen} />
                </p>
                <p className="mt-1 text-[12px] leading-snug">
                  <Hl text={c.rule} />.
                </p>
                <p className="mt-2 rounded-xl bg-[rgba(224,115,74,.09)] px-3 py-2 text-[12.5px] leading-snug">
                  <b className="text-[var(--p-accent-2)]">Do this: </b>
                  {c.doThis}
                </p>
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-[var(--p-muted)]">
                  {c.source} <ArrowUpRight size={11} />
                </p>
              </div>
            ))}
            {found.maybe.length > 0 && (
              <p className="rounded-xl bg-[var(--p-sunk)] px-3 py-2 text-[11.5px] leading-snug text-[var(--p-muted)]">
                Worth a look, not counted: {found.maybe.map((m) => `${m.what} (${m.direction}, ${Math.round(m.confidence * 100)}%)`).join(" · ")}
              </p>
            )}
          </div>
        )}
      </Section>
      <Section kicker="Live better here" title="Comfort for this orientation and climate" right={<Leaf size={16} className="text-[var(--p-pass)]" />}>
        <div data-coach="comfort" className="grid grid-cols-2 gap-2">
          {tips.map((t) => (
            <div key={t.key} className="p-card p-3">
              <p className="text-[12.5px] font-semibold leading-tight">{t.title}</p>
              {t.figure && <p className="mt-1 font-mono text-[11.5px] text-[var(--p-accent-2)]">{t.figure}</p>}
              <p className="mt-1 text-[11.5px] leading-snug text-[var(--p-muted)]">{t.text}</p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

/** Words that carry the decision: distances, heights, the things seen and the rule words. */
const KEY =
  /(\d+(?:\.\d+)?\s?(?:m|metres|meters|km|%|storeys?|floors?)\b|power lines?|high[- ]tension|transmission|transformer|drains?|nala|nullah|canal|river|lake|pond|rail(?:way)?|highway|main road|monument|heritage|temple|mosque|church|school|hospital|fuel station|petrol pump|airport|tall neighbou?rs?|trees?|clearance|setback|no[- ]build|height limit|NOC|must|cannot|not allowed|required)/gi;

/** Highlights the words that show how Gemini reached its finding. */
export function Hl({ text }: { text: string }) {
  const parts = text.split(KEY);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 ? (
          <mark key={i} className="rounded-[4px] bg-[linear-gradient(transparent_55%,rgba(240,163,94,.55)_55%)] px-[1px] font-medium text-[var(--p-ink)]">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

const ANG: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

/**
 * What Gemini spotted, drawn where it is: the satellite photo with range rings around the plot and
 * a pin for every sighting (direction and distance from Gemini's answer). Counted ones glow orange.
 */
function SpotRadar({ image, features, counted }: { image: string; features: SpotFeature[]; counted: Set<string> }) {
  const R = 190; // the photo reaches about 190 m from the plot each way
  const pins = features.map((f, i) => {
    const on = f.direction === "on plot";
    const a = ((ANG[f.direction] ?? 0) * Math.PI) / 180;
    const r = on ? 0 : Math.min(0.92, Math.max(0.12, f.distance_m / R)) * 50;
    // Spread pins that share a direction a little so their labels do not stack.
    const j = features.slice(0, i).filter((g) => g.direction === f.direction).length;
    return { f, x: 50 + Math.sin(a) * r + j * 2.5, y: 50 - Math.cos(a) * r + j * 6, hot: counted.has(f.kind) && f.confidence >= MIN_CONFIDENCE };
  });
  return (
    <div className="relative aspect-square w-full overflow-hidden bg-[#222]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="Satellite photo around the plot" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,transparent_20%,rgba(10,8,6,.55)_75%)]" />
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        {[50, 100, 150].map((m) => (
          <g key={m}>
            <circle cx="50" cy="50" r={(m / R) * 50} fill="none" stroke="rgba(127,227,255,.55)" strokeWidth="0.3" strokeDasharray="1 1" />
            <text x={50 + (m / R) * 50 * 0.71 + 0.8} y={50 - (m / R) * 50 * 0.71} fontSize="2.6" fill="rgba(200,240,255,.9)" fontFamily="monospace">
              {m} m
            </text>
          </g>
        ))}
        <g className="origin-center animate-[spin_6s_linear_infinite]" style={{ transformOrigin: "50px 50px" }}>
          <path d="M50 50 L50 3 A47 47 0 0 1 83 17 Z" fill="url(#sweep)" />
        </g>
        <defs>
          <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="rgba(127,227,255,0)" />
            <stop offset="1" stopColor="rgba(127,227,255,.22)" />
          </linearGradient>
        </defs>
        <text x="50" y="5.5" textAnchor="middle" fontSize="3.2" fill="#fff" fontWeight="700">
          N
        </text>
        {pins.map(({ f, x, y, hot }, i) => (
          <g key={i}>
            <line x1="50" y1="50" x2={x} y2={y} stroke={hot ? "rgba(255,140,70,.7)" : "rgba(255,255,255,.35)"} strokeWidth="0.25" />
            <circle cx={x} cy={y} r={hot ? 1.8 : 1.2} fill={hot ? "#ff7a3c" : "rgba(255,255,255,.85)"} stroke="#fff" strokeWidth="0.35">
              {hot && <animate attributeName="r" values="1.6;2.4;1.6" dur="1.6s" repeatCount="indefinite" />}
            </circle>
          </g>
        ))}
      </svg>
      {pins.map(({ f, x, y, hot }, i) => (
        <span
          key={i}
          className={`absolute -translate-x-1/2 translate-y-2 whitespace-nowrap rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold shadow ${hot ? "bg-[#ff7a3c] text-white" : "bg-white/85 text-[#3a2c20]"}`}
          style={{ left: `${Math.min(86, Math.max(14, x))}%`, top: `${y}%` }}
        >
          {f.kind.replace(/_/g, " ")} · {f.direction === "on plot" ? "on plot" : `${Math.round(f.distance_m)} m ${f.direction}`}
        </span>
      ))}
      <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur">
        <AiMark size="xs" label="Gemini" /> spotted {features.length}
      </span>
    </div>
  );
}
