"use client";

import type { Check, Inspection } from "./types";

/** SHA-256 hex of a string (photo data URLs, the memo). */
export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Downscale a camera photo to max 1600 px JPEG so two model calls stay fast. */
export async function compressImage(file: File, max = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Rasterise any data URL (including the synthetic SVG facades) to JPEG for the API. */
export async function toJpegDataUrl(dataUrl: string, max = 1600): Promise<string> {
  if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/png") || dataUrl.startsWith("data:image/webp")) return dataUrl;
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w = img.naturalWidth || 800;
  const h = img.naturalHeight || 640;
  const scale = Math.min(1, max / Math.max(w, h)) * (w < 800 ? 2 : 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export function getPosition(): Promise<GeolocationPosition | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { enableHighAccuracy: true, timeout: 8000 }),
  );
}

/** The canonical, hashable evidence pack: what a lender or officer receives. */
export function evidencePack(i: Inspection, checks: Check[]) {
  return {
    schema: "prach.evidence/1",
    inspectionId: i.id,
    mode: i.mode,
    createdAt: i.createdAt,
    permit: i.permit,
    photos: i.photos.map((p) => ({ id: p.id, slot: p.slot, sha256: p.sha256, capturedAt: p.capturedAt, lat: p.lat, lng: p.lng, accuracyM: p.accuracyM, synthetic: !!p.synthetic })),
    models: i.verdicts ? { proposer: i.verdicts.proposer, verifier: i.verdicts.verifier } : null,
    observation: i.observation,
    checks: checks.map((c) => ({ id: c.id, status: c.status, sanctioned: c.sanctioned, statutory: c.statutory, observed: c.observed, rules: c.rules.map((r) => r.code), evidence: c.evidence })),
    approvedBy: i.approvedBy ?? null,
    approvedAt: i.approvedAt ?? null,
  };
}

export function download(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
