/**
 * Browser side of visit analytics. A random visitor id lives in localStorage,
 * a session id in sessionStorage (new after 30 minutes idle). Nothing typed by
 * the visitor is sent. Automated browsers (navigator.webdriver) and browsers
 * that opted out on /analytics are not counted.
 */

export const OPT_OUT = "prach-no-track";
const VID = "prach-vid";
const SID = "prach-sid";
const IDLE_MS = 30 * 60_000;

type Props = Record<string, string | number | boolean>;

function id() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function off() {
  if (typeof window === "undefined" || navigator.webdriver) return true;
  try {
    return localStorage.getItem(OPT_OUT) === "1";
  } catch {
    return false;
  }
}

function ids() {
  let v = "";
  let s = "";
  try {
    v = localStorage.getItem(VID) ?? "";
    if (!v) localStorage.setItem(VID, (v = id()));
    const raw = sessionStorage.getItem(SID);
    const [sid, last] = (raw ?? "").split("|");
    s = sid && Date.now() - Number(last) < IDLE_MS ? sid : id();
    sessionStorage.setItem(SID, `${s}|${Date.now()}`);
  } catch {
    v ||= id();
    s ||= v;
  }
  return { v, s };
}

/** Only the referring site (no path), and nothing for links inside Prach. */
function referrer() {
  try {
    if (!document.referrer) return undefined;
    const u = new URL(document.referrer);
    return u.host === location.host ? undefined : u.host;
  } catch {
    return undefined;
  }
}

/** Keep only the query keys that describe the visit, never free text. */
function cleanQuery(search: string) {
  const q = new URLSearchParams(search);
  const keep = new URLSearchParams();
  for (const k of ["place", "step", "demo", "new", "utm_source", "utm_medium", "utm_campaign"]) {
    const val = q.get(k);
    if (val) keep.set(k, val.slice(0, 40));
  }
  const s = keep.toString();
  return s || undefined;
}

function send(body: object) {
  const json = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.("/api/track", new Blob([json], { type: "text/plain" }))) return;
  } catch {
    /* fall through */
  }
  fetch("/api/track", { method: "POST", body: json, keepalive: true }).catch(() => {});
}

export function trackView(path: string, search: string) {
  if (off() || path.startsWith("/analytics")) return;
  send({ ...ids(), kind: "view", path, query: cleanQuery(search), ref: referrer(), screen: `${screen.width}x${screen.height}`, lang: navigator.language?.slice(0, 20) });
}

export function trackLeave(path: string, ms: number) {
  if (off() || path.startsWith("/analytics") || ms < 500) return;
  send({ ...ids(), kind: "leave", path, ms: Math.min(Math.round(ms), 6 * 3600_000) });
}

/** A step or outcome in the flow, e.g. track("filed", { route: "imc-fast" }). */
export function track(name: string, props?: Props) {
  if (off()) return;
  send({ ...ids(), kind: "event", name, path: location.pathname, props });
}
