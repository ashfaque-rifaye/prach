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
  city: "Indore" | "Chennai";
  at: number;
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

let cacheRaw: string | null | undefined;
let cache: Session | null = null;

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    cache = null;
  }
  return cache;
}

export function signIn(role: Role, phone: string, name?: string): Session {
  const base = DEMO_USERS[role];
  const s: Session = { ...base, name: name?.trim() || base.name, phone, at: Date.now() };
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
  cacheRaw = undefined;
  window.dispatchEvent(new Event(EVT));
  return s;
}

export function signOut() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
  cacheRaw = undefined;
  window.dispatchEvent(new Event(EVT));
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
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

/** A storage key that belongs to the signed-in user. */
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
