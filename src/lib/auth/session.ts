"use client";

import { useSyncExternalStore } from "react";

/**
 * Demo sign-in. Two roles work end to end: the applicant (owner or their
 * architect) and the municipal building officer. A mobile number and any
 * six-digit OTP sign in; the session lives in this browser only. In
 * production this is the state's single sign-on (MP e-Nagarpalika / ABPAS
 * login, or Aadhaar OTP through DigiLocker) — never a password Prach keeps.
 */

export type Role = "applicant" | "officer";

export interface Session {
  id: string;
  role: Role;
  name: string;
  phone: string;
  org: string;
  city: string;
  at: number;
  /** false until a new user finishes onboarding */
  onboarded?: boolean;
  profile?: Profile;
}

/** What a new user tells Prach in onboarding; it shapes their dashboard and the guide. */
export interface Profile {
  email?: string;
  as?: "owner" | "architect" | "builder";
  building?: "home" | "rent" | "flats" | "extension";
  city?: string;
  floors?: number;
  household?: string;
  hasPlot?: "yes" | "buying" | "exploring";
  guide?: "voice" | "chat" | "quiet";
  zone?: string;
  employeeId?: string;
}

export interface RoleInfo {
  role: Role | "engineer" | "inspector" | "noc";
  title: string;
  who: string;
  lands: string;
  live: boolean;
}

/** Everyone who touches a building permit. Two are live in this prototype. */
export const ROLES: RoleInfo[] = [
  { role: "applicant", title: "Owner or architect", who: "Plan the house, fix every rule, file and track the permit.", lands: "/projects", live: true },
  { role: "officer", title: "Building officer", who: "Scrutinise files, inspect the site, approve, query or reject.", lands: "/authority", live: true },
  { role: "engineer", title: "Structural engineer", who: "Sign the structural stability certificate.", lands: "", live: false },
  { role: "inspector", title: "Site inspector", who: "Run the as-built walk-around against the permit.", lands: "", live: false },
  { role: "noc", title: "NOC desk (AAI · Fire)", who: "Clear airport height and fire NOCs.", lands: "", live: false },
];

/** Demo people behind the two live roles, so names on files and decisions read naturally. */
export const DEMO_USERS: Record<Role, Omit<Session, "phone" | "at">> = {
  applicant: { id: "u-sharma", role: "applicant", name: "Rohit Sharma", org: "Owner · Scheme 54, Vijay Nagar", city: "Indore" },
  officer: { id: "o-imc-z7", role: "officer", name: "Er. Kavita Joshi", org: "Building Officer · IMC Zone 7", city: "Indore" },
};

const KEY = "prach-session-v1";
const EVT = "prach-session";

/*
 * Sessions are per tab, so the owner and the officer desk can run side by side
 * (the stage demo uses two tabs). A sign-in is kept in this tab's sessionStorage
 * and also in localStorage as "the last sign-in", which a new tab or a tab that
 * never signed in falls back to.
 */
function tabRaw(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

let cacheRaw: string | null | undefined;
let cache: Session | null = null;

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = tabRaw();
  if (raw === null) {
    try {
      raw = localStorage.getItem(KEY);
    } catch {}
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    cache = null;
  }
  return cache;
}

// ── accounts (demo: kept in this browser; in service, the state's identity provider) ──
const ACCOUNTS = "prach-accounts-v1";
const DEMO_PHONES: Record<string, Role> = { "9826012345": "applicant", "9425000007": "officer" };

function readAccounts(): Record<string, Session> {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS) || "{}") as Record<string, Session>;
  } catch {
    return {};
  }
}
function writeAccounts(a: Record<string, Session>) {
  try {
    localStorage.setItem(ACCOUNTS, JSON.stringify(a));
  } catch {}
}
const digits = (p: string) => p.replace(/\D/g, "").slice(-10);

/** The account registered to this mobile number, if any (the two demo people always exist). */
export function findAccount(phone: string): Session | null {
  const d = digits(phone);
  const a = readAccounts()[d];
  if (a) return a;
  const r = DEMO_PHONES[d];
  return r ? { ...DEMO_USERS[r], phone: d, at: Date.now(), onboarded: true } : null;
}

function setSession(s: Session) {
  const raw = JSON.stringify(s);
  try {
    sessionStorage.setItem(KEY, raw);
  } catch {}
  try {
    localStorage.setItem(KEY, raw);
  } catch {}
  cacheRaw = undefined;
  window.dispatchEvent(new Event(EVT));
}

export function signIn(role: Role, phone: string, name?: string): Session {
  const found = findAccount(phone);
  const base = found && found.role === role ? found : { ...DEMO_USERS[role], onboarded: true };
  const s: Session = { ...base, name: name?.trim() || base.name, phone: digits(phone), at: Date.now() };
  setSession(s);
  return s;
}

/** Create a new account and sign in; onboarding follows. */
export function signUp(role: Role, phone: string, name: string, extra: Partial<Session> = {}): Session {
  const d = digits(phone);
  const s: Session = {
    id: `${role === "officer" ? "o" : "u"}-${d}`,
    role,
    name: name.trim(),
    phone: d,
    org: role === "officer" ? "Building Officer" : "Owner",
    city: "Indore",
    at: Date.now(),
    onboarded: false,
    profile: {},
    ...extra,
  };
  const all = readAccounts();
  all[d] = s;
  writeAccounts(all);
  setSession(s);
  return s;
}

/** Save onboarding answers (and anything else about the person) to the account and session. */
export function updateProfile(patch: Partial<Session> & { profile?: Profile }) {
  const s = getSession();
  if (!s) return;
  const next: Session = { ...s, ...patch, profile: { ...s.profile, ...patch.profile } };
  if (!DEMO_PHONES[s.phone]) {
    const all = readAccounts();
    all[s.phone] = next;
    writeAccounts(all);
  }
  setSession(next);
}

export function signOut() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {}
  try {
    localStorage.removeItem(KEY);
  } catch {}
  cacheRaw = undefined;
  window.dispatchEvent(new Event(EVT));
}

/**
 * Make the session this tab is showing its own, so a sign-in in another tab
 * cannot switch it (used once a desk has let this tab in).
 */
export function pinSession() {
  if (typeof window === "undefined" || tabRaw() !== null) return;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) sessionStorage.setItem(KEY, raw);
  } catch {}
}

function subscribe(cb: () => void) {
  // Only a tab without its own sign-in follows sign-ins and sign-outs in other tabs.
  const onStorage = (e: StorageEvent) => e.key === KEY && tabRaw() === null && cb();
  window.addEventListener("storage", onStorage);
  window.addEventListener(EVT, cb);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(EVT, cb);
  };
}

/** Current session; `undefined` during server render / before hydration. */
export function useSession(): Session | null | undefined {
  return useSyncExternalStore(subscribe, getSession, () => undefined);
}

/** A storage key that belongs to the user signed in on this tab. */
export function userKey(base: string): string {
  const s = getSession();
  return s ? `${base}:${s.id}` : base;
}

/** Any six digits pass in the demo. */
export function otpOk(code: string) {
  return /^\d{6}$/.test(code);
}

export function initials(name: string) {
  return name
    .replace(/^(Er|Ar|Dr)\.\s*/i, "")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
