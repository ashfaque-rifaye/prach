import { timingSafeEqual } from "node:crypto";
import { all, analyticsReady } from "@/lib/analytics/db";

/**
 * Read-only visit report for /analytics. Only SELECTs. In production it needs
 * the ANALYTICS_KEY passcode (header x-analytics-key); in local dev it is open.
 * GET ?days=1|7|30|90|0 (0 = all time) &env=production|local|preview|all
 */

const STEPS = ["pin", "frame", "site", "plan", "3d", "rules", "approval"];
const IST = "'+330 minutes'";

function allowed(req: Request) {
  if (process.env.NODE_ENV !== "production") return true;
  const want = process.env.ANALYTICS_KEY ?? "";
  const got = req.headers.get("x-analytics-key") ?? "";
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

type Ev = { ts: number; session: string; visitor: string; kind: string; name: string | null; path: string | null; query: string | null; ref: string | null; country: string | null; city: string | null; device: string | null; browser: string | null; os: string | null; ms: number | null; props: string | null; env: string };

export async function GET(req: Request) {
  if (!allowed(req)) return Response.json({ error: "Passcode needed" }, { status: 401 });
  if (!analyticsReady()) return Response.json({ error: "Analytics is not configured (TURSO_DATABASE_URL, TURSO_AUTH_TOKEN)" }, { status: 503 });
  const u = new URL(req.url);
  const days = Math.max(0, Math.min(365, Number(u.searchParams.get("days") ?? "30") || 0));
  const envParam = u.searchParams.get("env") ?? "production";
  const env = ["production", "local", "preview", "all"].includes(envParam) ? envParam : "production";
  const since = days ? Date.now() - days * 86_400_000 : 0;
  const where = `ts >= ?${env === "all" ? "" : " AND env = ?"}`;
  const args = env === "all" ? [since] : [since, env];

  try {
    const [totals, daily, pages, refs, places, devices, browsers, steps, events, firstSeen, timeRow, envs] = await Promise.all([
      all(`SELECT COUNT(DISTINCT visitor) visitors, COUNT(DISTINCT session) sessions, SUM(kind = 'view') views FROM prach_events WHERE ${where}`, args),
      all(`SELECT date(ts / 1000, 'unixepoch', ${IST}) day, COUNT(DISTINCT visitor) visitors, COUNT(DISTINCT session) sessions, SUM(kind = 'view') views FROM prach_events WHERE ${where} GROUP BY day ORDER BY day`, args),
      all(`SELECT path, COUNT(*) views, COUNT(DISTINCT visitor) visitors FROM prach_events WHERE kind = 'view' AND ${where} GROUP BY path ORDER BY views DESC LIMIT 12`, args),
      all(`SELECT COALESCE(ref, 'Direct') ref, COUNT(DISTINCT session) sessions FROM prach_events WHERE kind = 'view' AND ${where} GROUP BY 1 ORDER BY sessions DESC LIMIT 10`, args),
      all(`SELECT COALESCE(country, '—') country, COALESCE(city, '—') city, COUNT(DISTINCT visitor) visitors FROM prach_events WHERE ${where} GROUP BY 1, 2 ORDER BY visitors DESC LIMIT 12`, args),
      all(`SELECT COALESCE(device, 'unknown') k, COUNT(DISTINCT visitor) n FROM prach_events WHERE ${where} GROUP BY 1 ORDER BY n DESC`, args),
      all(`SELECT COALESCE(browser, 'Other') || ' · ' || COALESCE(os, 'Other') k, COUNT(DISTINCT visitor) n FROM prach_events WHERE ${where} GROUP BY 1 ORDER BY n DESC LIMIT 8`, args),
      all(`SELECT json_extract(props, '$.step') step, COUNT(DISTINCT session) sessions FROM prach_events WHERE kind = 'event' AND name = 'step' AND ${where} GROUP BY 1`, args),
      all(`SELECT name, props FROM prach_events WHERE kind = 'event' AND name != 'step' AND ${where}`, args),
      all(`SELECT visitor, MIN(ts) first FROM prach_events GROUP BY visitor HAVING visitor IN (SELECT DISTINCT visitor FROM prach_events WHERE ${where})`, args),
      all(`SELECT AVG(t) avgMs FROM (SELECT session, SUM(ms) t FROM prach_events WHERE kind = 'leave' AND ${where} GROUP BY session)`, args),
      all(`SELECT env, COUNT(*) n FROM prach_events GROUP BY env`),
    ]);

    // Outcomes from flow events.
    const count = (name: string, test: (p: Record<string, unknown>) => boolean = () => true) =>
      events.filter((e) => e.name === name && test(JSON.parse(String(e.props ?? "{}")))).length;
    const outcomes = {
      frameChecks: count("frame_check"),
      frameAligned: count("frame_check", (p) => p.aligned === true),
      docChecks: count("doc_check"),
      docClean: count("doc_check", (p) => p.problems === 0),
      asks: count("ask_prach"),
      asksAi: count("ask_prach", (p) => p.ai === true),
      filed: count("filed"),
      approved: count("decision", (p) => p.status === "approved"),
      queries: count("decision", (p) => p.status === "query"),
      rejected: count("decision", (p) => p.status === "rejected"),
    };
    const newVisitors = firstSeen.filter((r) => Number(r.first) >= since).length;
    const stepMap = Object.fromEntries(steps.map((s) => [String(s.step), Number(s.sessions)]));

    // Recent visits: the last 40 sessions with what each one did.
    const recentIds = await all<{ session: string }>(`SELECT session FROM prach_events WHERE ${where} GROUP BY session ORDER BY MAX(ts) DESC LIMIT 40`, args);
    const ids = recentIds.map((r) => r.session);
    const rows = ids.length ? await all<Ev>(`SELECT ts, session, visitor, kind, name, path, query, ref, country, city, device, browser, os, ms, props, env FROM prach_events WHERE session IN (${ids.map(() => "?").join(",")}) ORDER BY ts`, ids) : [];
    const visits = ids.map((id) => {
      const ev = rows.filter((r) => r.session === id);
      const first = ev[0];
      const views = ev.filter((e) => e.kind === "view");
      const stepsHit = ev.filter((e) => e.name === "step").map((e) => String(JSON.parse(e.props ?? "{}").step));
      const furthest = STEPS.filter((s) => stepsHit.includes(s)).pop() ?? null;
      const place = ev.map((e) => (e.name === "step" ? JSON.parse(e.props ?? "{}").place : null)).filter((p) => p && p !== "none").pop() ?? null;
      const did: string[] = [];
      if (views.some((v) => (v.query ?? "").includes("demo=1"))) did.push("watched demo");
      if (ev.some((e) => e.name === "frame_check")) did.push("frame check");
      if (ev.some((e) => e.name === "ask_prach")) did.push(`asked Prach ×${ev.filter((e) => e.name === "ask_prach").length}`);
      if (ev.some((e) => e.name === "doc_check")) did.push("doc check");
      if (ev.some((e) => e.name === "filed")) did.push("filed");
      if (ev.some((e) => e.name === "decision" && JSON.parse(e.props ?? "{}").status === "approved")) did.push("approved");
      return {
        session: id.slice(0, 8),
        visitor: first?.visitor.slice(0, 8) ?? "",
        start: first?.ts ?? 0,
        end: ev.at(-1)?.ts ?? 0,
        timeMs: ev.filter((e) => e.kind === "leave").reduce((s, e) => s + (e.ms ?? 0), 0),
        pages: views.length,
        entry: views[0] ? `${views[0].path}${views[0].query ? `?${views[0].query}` : ""}` : first?.path ?? "",
        paths: [...new Set(views.map((v) => v.path))].slice(0, 8),
        ref: views.find((v) => v.ref)?.ref ?? null,
        where: [first?.city, first?.country].filter(Boolean).join(", ") || null,
        device: [first?.device, first?.browser, first?.os].filter(Boolean).join(" · "),
        env: first?.env ?? "",
        furthest,
        place,
        did,
      };
    });

    return Response.json({
      range: { days, env },
      totals: { ...totals[0], newVisitors, avgTimeMs: Number(timeRow[0]?.avgMs ?? 0) },
      daily,
      funnel: STEPS.map((s) => ({ step: s, sessions: stepMap[s] ?? 0 })),
      outcomes,
      pages,
      refs,
      places,
      devices,
      browsers,
      envs,
      visits,
    });
  } catch (e) {
    return Response.json({ error: `Database error: ${(e as Error).message.slice(0, 160)}` }, { status: 500 });
  }
}
