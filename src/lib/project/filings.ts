"use client";

import { useSyncExternalStore } from "react";
import type { ProjectState } from "./project";
import { track } from "@/lib/analytics/track";

/**
 * Filed applications, shared between the applicant's screen and the
 * authority's review desk. Kept in this browser (localStorage) and synced
 * live across tabs with the storage event — a stand-in for the authority's
 * back office, which Prach cannot write to.
 */

export type FilingStatus = "submitted" | "in-review" | "query" | "approved" | "rejected";

export interface Decision {
  at: number;
  by: string;
  action: "opened" | "checked" | "query" | "reply" | "approved" | "rejected" | "inspected" | "note";
  text: string;
}

export interface Filing {
  id: string; // application number
  filedAt: number;
  state: ProjectState;
  status: FilingStatus;
  inspection: Record<string, boolean>;
  measuredRoadM?: number;
  decisions: Decision[];
  sample?: boolean;
  /** Who filed it (demo session id). */
  userId?: string;
}

const KEY = "prach-filings-v1";
const EVT = "prach-filings";

let cacheRaw: string | null = null;
let cache: Filing[] = [];

function read(): Filing[] {
  if (typeof window === "undefined") return [];
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw === cacheRaw) return cache;
  cacheRaw = raw;
  try {
    cache = raw ? (JSON.parse(raw) as Filing[]) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: Filing[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: the in-memory copy still works this session */
  }
  cacheRaw = null;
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

export function useFilings(): Filing[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

export function useFiling(id: string | null | undefined): Filing | null {
  const all = useFilings();
  return id ? (all.find((f) => f.id === id) ?? null) : null;
}

export function saveFiling(f: Filing) {
  const isNew = !read().some((x) => x.id === f.id);
  write([f, ...read().filter((x) => x.id !== f.id)]);
  // The application number starts with the portal and authority, e.g. ABPAS/IMC.
  if (isNew) track("filed", { authority: f.id.split("/").slice(0, 2).join("/"), place: f.state.placeId ?? "own", sample: !!f.sample });
}

export function updateFiling(id: string, fn: (f: Filing) => Filing) {
  write(read().map((f) => (f.id === id ? fn(f) : f)));
}

export function removeFiling(id: string) {
  write(read().filter((f) => f.id !== id));
}

export function decide(id: string, d: Omit<Decision, "at">, status?: FilingStatus) {
  updateFiling(id, (f) => ({ ...f, status: status ?? f.status, decisions: [...f.decisions, { ...d, at: Date.now() }] }));
  if (status === "approved" || status === "rejected" || status === "query") track("decision", { status });
}

/** The officer's open query, if the applicant has not answered it yet. */
export function openQuery(f: Filing | null) {
  if (!f || f.status !== "query") return null;
  const q = [...f.decisions].reverse().find((d) => d.action === "query");
  return q ?? null;
}
