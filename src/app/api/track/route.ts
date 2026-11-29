import { z } from "zod";
import { analyticsReady, db } from "@/lib/analytics/db";

/**
 * Visit beacon: POST one event (a page view, the time spent on it, or a step
 * in the flow). Stores no IP address and no typed text. Bots and automated
 * browsers are dropped. Always answers 204 so a failure never shows to a visitor.
 */

const Body = z.object({
  v: z.string().min(8).max(40),
  s: z.string().min(8).max(40),
  kind: z.enum(["view", "leave", "event"]),
  name: z.string().max(40).optional(),
  path: z.string().max(200),
  query: z.string().max(200).optional(),
  ref: z.string().max(120).optional(),
  screen: z.string().max(20).optional(),
  lang: z.string().max(20).optional(),
  ms: z.number().int().min(0).max(6 * 3600_000).optional(),
  props: z.record(z.string(), z.union([z.string().max(80), z.number(), z.boolean()])).optional(),
});

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|node-fetch|axios|vercel-screenshot/i;

// Per-IP cap (in memory, per instance) so a script cannot flood the table.
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 120;
}

function client(ua: string) {
  const device = /ipad|tablet/i.test(ua) ? "tablet" : /mobi|android|iphone/i.test(ua) ? "mobile" : "desktop";
  const browser = /edg\//i.test(ua) ? "Edge" : /opr\/|opera/i.test(ua) ? "Opera" : /samsungbrowser/i.test(ua) ? "Samsung" : /firefox|fxios/i.test(ua) ? "Firefox" : /chrome|crios/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "Other";
  const os = /windows/i.test(ua) ? "Windows" : /iphone|ipad|ios/i.test(ua) ? "iOS" : /android/i.test(ua) ? "Android" : /mac os/i.test(ua) ? "macOS" : /linux/i.test(ua) ? "Linux" : "Other";
  return { device, browser, os };
}

const header = (h: Headers, k: string) => {
  const v = h.get(k);
  if (!v) return null;
  try {
    return decodeURIComponent(v).slice(0, 60);
  } catch {
    return v.slice(0, 60);
  }
};

export async function POST(req: Request) {
  const none = new Response(null, { status: 204 });
  if (!analyticsReady()) return none;
  const ua = req.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return none;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return none;
  let raw: unknown;
  try {
    raw = JSON.parse(await req.text());
  } catch {
    return none;
  }
  const p = Body.safeParse(raw);
  if (!p.success) return none;
  const b = p.data;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const env = /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(host) ? "local" : process.env.VERCEL_ENV === "preview" ? "preview" : "production";
  const c = client(ua);
  try {
    await (await db()).execute({
      sql: `INSERT INTO prach_events (ts, env, visitor, session, kind, name, path, query, ref, country, region, city, device, browser, os, screen, lang, ms, props)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        Date.now(),
        env,
        b.v,
        b.s,
        b.kind,
        b.name ?? null,
        b.path,
        b.query ?? null,
        b.ref ?? null,
        header(req.headers, "x-vercel-ip-country"),
        header(req.headers, "x-vercel-ip-country-region"),
        header(req.headers, "x-vercel-ip-city"),
        c.device,
        c.browser,
        c.os,
        b.screen ?? null,
        b.lang ?? null,
        b.ms ?? null,
        b.props ? JSON.stringify(b.props) : null,
      ],
    });
  } catch (e) {
    console.warn("[analytics] insert failed", (e as Error).message.slice(0, 160));
  }
  return none;
}
