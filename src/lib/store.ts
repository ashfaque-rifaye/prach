"use client";

import { del, get, keys, set } from "idb-keyval";
import type { Inspection } from "./types";

// Inspections live on the device (IndexedDB). Nothing is uploaded except the
// photos sent for analysis. Every call is guarded: private windows can block it.

const KEY = (id: string) => `inspection:${id}`;

export async function saveInspection(i: Inspection) {
  try {
    await set(KEY(i.id), i);
  } catch {
    /* storage unavailable: the session still works in memory */
  }
}

export async function loadInspection(id: string): Promise<Inspection | undefined> {
  try {
    return await get<Inspection>(KEY(id));
  } catch {
    return undefined;
  }
}

export async function listInspections(): Promise<Inspection[]> {
  try {
    const ks = (await keys()).filter((k) => typeof k === "string" && k.startsWith("inspection:"));
    const all = await Promise.all(ks.map((k) => get<Inspection>(k)));
    return all.filter((x): x is Inspection => !!x).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch {
    return [];
  }
}

export async function deleteInspection(id: string) {
  try {
    await del(KEY(id));
  } catch {
    /* ignore */
  }
}

export const newId = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
