"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { LoaderCircle, Lock, RefreshCw } from "lucide-react";
import { Glass, Logo } from "@/components/ui";
import { OPT_OUT } from "@/lib/analytics/track";

type Count = Record<string, string | number | null>;
interface Visit {
  session: string;
  visitor: string;
  start: number;
  end: number;
  timeMs: number;
  pages: number;
  entry: string;
  paths: string[];
  ref: string | null;
  where: string | null;
  device: string;
  env: string;
  furthest: string | null;
  place: string | null;
  did: string[];
}
interface Report {
  range: { days: number; env: string };
  totals: { visitors: number; sessions: number; views: number; newVisitors: number; avgTimeMs: number };
  daily: { day: string; visitors: number; sessions: number; views: number }[];
  funnel: { step: string; sessions: number }[];
  outcomes: Record<string, number>;
  pages: Count[];
  refs: Count[];
  places: Count[];
  devices: Count[];
  browsers: Count[];
  envs: Count[];
  visits: Visit[];
}

const RANGES = [
  [1, "24 h"],
  [7, "7 days"],
  [30, "30 days"],
  [90, "90 days"],
  [0, "All time"],
] as const;
const ENVS = [
  ["production", "Live site"],
  ["local", "Local dev"],
  ["preview", "Preview"],
  ["all", "All"],
] as const;
const STEP_LABEL: Record<string, string> = { pin: "1 · Pin", frame: "2 · Frame", site: "3 · Site", plan: "4 · Plan", "3d": "5 · 3D", rules: "6 · Rules", approval: "7 · Submit" };
const KEY = "prach-analytics-key";

const n = (v: unknown) => Number(v ?? 0);
const fmtMs = (ms: number) => {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
};
const fmtTime = (ts: number) => new Date(ts).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function useStored(kind: "local" | "session", k: string) {
  const subscribe = useCallback((cb: () => void) => {
    window.addEventListener("storage", cb);
    window.addEventListener("prach-analytics-store", cb);
    return () => {
      window.removeEventListener("storage", cb);
      window.removeEventListener("prach-analytics-store", cb);
    };
  }, []);
  const get = () => {
    try {
      return (kind === "local" ? localStorage : sessionStorage).getItem(k) ?? "";
    } catch {
      return "";
    }
  };
  const value = useSyncExternalStore(subscribe, get, () => "");
  const set = (v: string) => {
    try {
      const st = kind === "local" ? localStorage : sessionStorage;
      if (v) st.setItem(k, v);
      else st.removeItem(k);
    } catch {}
    window.dispatchEvent(new Event("prach-analytics-store"));
  };
  return [value, set] as const;
}

type Result = { q: string; data?: Report; err?: string; needKey?: boolean };

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [env, setEnv] = useState<string>("production");
  const [key, setKey] = useStored("session", KEY);
  const [optOutRaw, setOptOut] = useStored("local", OPT_OUT);
  const optOut = optOutRaw === "1";
  const [nonce, setNonce] = useState(0);
  const q = `${days}|${env}|${key}|${nonce}`;
  const [result, setResult] = useState<Result | null>(null);
  const busy = result?.q !== q;

  useEffect(() => {
    let alive = true;
    (async () => {
      let next: Result;
      try {
        const r = await fetch(`/api/analytics?days=${days}&env=${env}`, { headers: key ? { "x-analytics-key": key } : {}, cache: "no-store" });
        const j = await r.json();
        if (r.status === 401) next = { q, needKey: true };
        else if (!r.ok) next = { q, err: j.error ?? `Error ${r.status}` };
        else next = { q, data: j };
      } catch (e) {
        next = { q, err: (e as Error).message };
      }
      if (alive) setResult(next);
    })();
    return () => {
      alive = false;
    };
  }, [q, days, env, key]);

  const load = () => setNonce((x) => x + 1);
  const toggleOptOut = () => setOptOut(optOut ? "" : "1");
  const needKey = !!result?.needKey;
  const err = result?.err ?? null;
  const data = result?.data ?? null;

  return (
    <div className="proj space-y-5" style={{ background: "transparent" }}>
      <header className="pt-2">
        <Logo />
      </header>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Visits</h1>
          <p className="mt-1 max-w-[62ch] text-sm text-muted">Who came, what they opened and how far they got. Read-only. No IP addresses or typed text are stored; times are IST.</p>
        </div>
        <button onClick={load} className="p-btn h-9 text-[12.5px]" disabled={busy}>
          {busy ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Segmented value={days} options={RANGES} onChange={(v) => setDays(v)} />
        <Segmented value={env} options={ENVS} onChange={(v) => setEnv(v)} />
        <label className="ml-auto flex cursor-pointer items-center gap-2 text-[12.5px] text-muted">
          <input type="checkbox" checked={optOut} onChange={toggleOptOut} className="accent-[var(--p-accent)]" />
          Don&apos;t count this browser
        </label>
      </div>

      {needKey && (
        <Glass className="max-w-md p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = new FormData(e.currentTarget).get("key")?.toString() ?? "";
              setKey(v);
            }}
            className="space-y-3"
          >
            <p className="flex items-center gap-2 font-semibold">
              <Lock size={15} /> Passcode
            </p>
            <p className="text-[13px] text-muted">Enter the ANALYTICS_KEY set on this server.</p>
            <input name="key" type="password" autoComplete="current-password" className="p-input h-10 w-full px-3" placeholder="Passcode" />
            <button className="p-btn p-btn-primary h-9 text-[13px]">Open</button>
          </form>
        </Glass>
      )}

      {err && <Glass className="p-4 text-[13px] text-[var(--p-fail)]">{err}</Glass>}

      {data && <Report data={data} />}
    </div>
  );
}

function Segmented<T extends string | number>({ value, options, onChange }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full border border-[var(--p-line)] bg-[var(--p-card)] p-0.5">
      {options.map(([v, label]) => (
        <button key={String(v)} onClick={() => onChange(v)} className={`h-8 rounded-full px-3 text-[12.5px] font-medium ${v === value ? "bg-[var(--p-ink)] text-[var(--p-bg)]" : "text-[var(--p-muted)] hover:text-[var(--p-ink)]"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Report({ data }: { data: Report }) {
  const t = data.totals;
  const o = data.outcomes;
  const top = data.funnel[0]?.sessions || 0;
  const envCounts = data.envs.map((e) => `${e.env}: ${n(e.n).toLocaleString("en-IN")}`).join(" · ");
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Visitors" value={n(t.visitors)} sub={`${n(t.newVisitors)} new`} />
        <Stat label="Visits" value={n(t.sessions)} sub="sessions" />
        <Stat label="Page views" value={n(t.views)} sub={t.sessions ? `${(n(t.views) / n(t.sessions)).toFixed(1)} per visit` : ""} />
        <Stat label="Time per visit" text={fmtMs(n(t.avgTimeMs))} sub="visible tab, average" />
        <Stat label="Filed" value={o.filed} sub={`${o.approved} approved`} />
        <Stat label="Asked Prach" value={o.asks} sub={`${o.asksAi} answered by AI`} />
      </div>

      <Glass className="p-5">
        <div className="mb-3 flex items-baseline justify-between">
          <p className="font-semibold">Visitors per day</p>
          <p className="text-[12px] text-faint">{data.daily.length ? `${data.daily[0].day} → ${data.daily.at(-1)!.day}` : ""}</p>
        </div>
        <DailyBars rows={data.daily} />
      </Glass>

      <div className="grid gap-4 lg:grid-cols-2">
        <Glass className="p-5">
          <p className="mb-1 font-semibold">How far visits got in /project</p>
          <p className="mb-3 text-[12px] text-faint">Visits that reached each step at least once</p>
          <div className="space-y-2">
            {data.funnel.map((f) => (
              <Bar key={f.step} label={STEP_LABEL[f.step] ?? f.step} value={f.sessions} max={top} note={top ? `${Math.round((f.sessions / top) * 100)}%` : ""} />
            ))}
          </div>
        </Glass>
        <Glass className="p-5">
          <p className="mb-3 font-semibold">What visitors did</p>
          <table className="w-full text-[13px]">
            <tbody className="[&_td]:border-t [&_td]:border-[var(--p-line)] [&_td]:py-2">
              <Row k="AI frame checks" v={o.frameChecks} d={`${o.frameAligned} sat on one plot, ${o.frameChecks - o.frameAligned} needed a nudge`} />
              <Row k="AI document checks" v={o.docChecks} d={`${o.docClean} clean, ${o.docChecks - o.docClean} with problems`} />
              <Row k="Questions to Ask Prach" v={o.asks} d={`${o.asksAi} by Claude, ${o.asks - o.asksAi} by the rule engine`} />
              <Row k="Applications filed" v={o.filed} d="" />
              <Row k="Officer decisions" v={o.approved + o.queries + o.rejected} d={`${o.approved} approved, ${o.queries} queries, ${o.rejected} rejected`} />
            </tbody>
          </table>
        </Glass>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <List title="Pages" rows={data.pages.map((p) => [String(p.path), n(p.views), `${n(p.visitors)} visitors`])} />
        <List title="Came from" rows={data.refs.map((r) => [String(r.ref), n(r.sessions), "visits"])} />
        <List title="Where" rows={data.places.map((p) => [p.city !== "—" ? `${p.city}, ${p.country}` : String(p.country === "—" ? "Unknown (local or no geo)" : p.country), n(p.visitors), "visitors"])} />
        <List title="Devices and browsers" rows={[...data.devices.map((d) => [String(d.k), n(d.n), "visitors"] as [string, number, string]), ...data.browsers.map((b) => [String(b.k), n(b.n), "visitors"] as [string, number, string])]} />
      </div>

      <Glass className="overflow-hidden p-0">
        <div className="flex items-baseline justify-between px-5 pt-5">
          <p className="font-semibold">Recent visits</p>
          <p className="text-[12px] text-faint">Last {data.visits.length}</p>
        </div>
        <div className="overflow-x-auto px-2 pb-3">
          <table className="mt-3 w-full min-w-[860px] text-left text-[12.5px]">
            <thead className="text-[11px] uppercase tracking-wide text-faint">
              <tr className="[&_th]:px-3 [&_th]:pb-2 [&_th]:font-medium">
                <th>When</th>
                <th>Visitor</th>
                <th>From</th>
                <th>Device</th>
                <th>Pages</th>
                <th>Time</th>
                <th>Furthest step</th>
                <th>Did</th>
              </tr>
            </thead>
            <tbody className="[&_td]:border-t [&_td]:border-[var(--p-line)] [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">
              {data.visits.map((v) => (
                <tr key={v.session}>
                  <td className="whitespace-nowrap">
                    {fmtTime(v.start)}
                    {data.range.env === "all" && <span className="ml-1 text-faint">({v.env})</span>}
                  </td>
                  <td className="font-mono text-[11.5px] text-muted">{v.visitor}</td>
                  <td>
                    <div>{v.where ?? <span className="text-faint">—</span>}</div>
                    <div className="text-faint">{v.ref ?? "Direct"}</div>
                  </td>
                  <td className="text-muted">{v.device}</td>
                  <td>
                    <div>{v.pages}</div>
                    <div className="max-w-[220px] truncate text-faint" title={v.paths.join("  ")}>
                      {v.entry}
                    </div>
                  </td>
                  <td>{fmtMs(v.timeMs)}</td>
                  <td>
                    {v.furthest ? STEP_LABEL[v.furthest] : <span className="text-faint">—</span>}
                    {v.place && <div className="text-faint">{v.place}</div>}
                  </td>
                  <td className="text-muted">{v.did.join(", ") || <span className="text-faint">browsed</span>}</td>
                </tr>
              ))}
              {!data.visits.length && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-faint">
                    No visits in this range yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Glass>
      <p className="text-[11.5px] text-faint">Stored events by environment, all time: {envCounts || "none"}. Bots and automated browsers are not counted.</p>
    </div>
  );
}

function Stat({ label, value, text, sub }: { label: string; value?: number; text?: string; sub?: string }) {
  return (
    <Glass className="p-4">
      <p className="text-[11.5px] font-medium uppercase tracking-wide text-faint">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{text ?? (value ?? 0).toLocaleString("en-IN")}</p>
      {sub && <p className="mt-0.5 text-[12px] text-muted">{sub}</p>}
    </Glass>
  );
}

function Row({ k, v, d }: { k: string; v: number; d: string }) {
  return (
    <tr>
      <td className="pr-3">{k}</td>
      <td className="pr-3 text-right font-semibold tabular-nums">{v}</td>
      <td className="text-muted">{v ? d : ""}</td>
    </tr>
  );
}

function Bar({ label, value, max, note }: { label: string; value: number; max: number; note?: string }) {
  const w = max ? Math.max(value ? 2 : 0, (value / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[96px_1fr_64px] items-center gap-3 text-[12.5px]" title={`${label}: ${value}`}>
      <span className="truncate text-muted">{label}</span>
      <span className="h-2.5 rounded-full bg-[var(--p-sunk)]">
        <span className="block h-full rounded-full bg-[var(--p-accent)]" style={{ width: `${w}%` }} />
      </span>
      <span className="text-right tabular-nums">
        {value} <span className="text-faint">{note}</span>
      </span>
    </div>
  );
}

function List({ title, rows }: { title: string; rows: [string, number, string][] }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Glass className="p-5">
      <p className="mb-3 font-semibold">{title}</p>
      <div className="space-y-2">
        {rows.length ? (
          rows.map(([k, v, unit]) => (
            <div key={k} className="text-[12.5px]" title={`${k}: ${v} ${unit}`}>
              <div className="flex justify-between gap-3">
                <span className="truncate">{k}</span>
                <span className="tabular-nums text-muted">{v.toLocaleString("en-IN")}</span>
              </div>
              <span className="mt-1 block h-1.5 rounded-full bg-[var(--p-sunk)]">
                <span className="block h-full rounded-full bg-[var(--p-accent)] opacity-70" style={{ width: `${(v / max) * 100}%` }} />
              </span>
            </div>
          ))
        ) : (
          <p className="text-[12.5px] text-faint">Nothing yet.</p>
        )}
      </div>
    </Glass>
  );
}

function DailyBars({ rows }: { rows: Report["daily"] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!rows.length) return <p className="py-10 text-center text-[13px] text-faint">No visits in this range yet.</p>;
  const H = 160;
  const max = Math.max(1, ...rows.map((r) => n(r.visitors)));
  const step = Math.ceil(max / 4) || 1;
  const ticks = [0, step, step * 2, step * 3, step * 4].filter((v) => v <= Math.max(max, step));
  const top = ticks.at(-1)!;
  const h = rows[hover ?? -1];
  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="relative w-7 shrink-0 text-right text-[10.5px] text-faint" style={{ height: H }}>
          {ticks.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2 tabular-nums" style={{ top: H - (v / top) * H }}>
              {v}
            </span>
          ))}
        </div>
        <div className="relative flex-1" style={{ height: H }} onMouseLeave={() => setHover(null)}>
          {ticks.map((v) => (
            <span key={v} className="absolute inset-x-0 border-t border-[var(--p-line)] opacity-60" style={{ top: H - (v / top) * H }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {rows.map((r, i) => (
              <div key={r.day} className="flex h-full flex-1 items-end justify-center" onMouseEnter={() => setHover(i)}>
                <div className={`w-full max-w-[28px] rounded-t-[4px] ${hover === i ? "bg-[var(--p-ink)]" : "bg-[var(--p-accent)]"}`} style={{ height: `${(n(r.visitors) / top) * 100}%`, minHeight: n(r.visitors) ? 2 : 0 }} />
              </div>
            ))}
          </div>
          {h && (
            <div className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-[var(--p-line)] bg-[var(--p-card)] px-3 py-2 text-[12px] shadow-lg" style={{ left: `${((hover! + 0.5) / rows.length) * 100}%` }}>
              <p className="font-semibold">{h.day}</p>
              <p className="tabular-nums text-muted">
                {n(h.visitors)} visitors · {n(h.sessions)} visits · {n(h.views)} views
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="ml-9 mt-1 flex justify-between text-[10.5px] text-faint">
        <span>{rows[0].day.slice(5)}</span>
        {rows.length > 2 && <span>{rows[Math.floor(rows.length / 2)].day.slice(5)}</span>}
        {rows.length > 1 && <span>{rows.at(-1)!.day.slice(5)}</span>}
      </div>
    </div>
  );
}
