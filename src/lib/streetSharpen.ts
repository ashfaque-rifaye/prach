/**
 * Sharpen the satellite close-up around a searched plot, on the visitor's own device.
 *
 * The nine z19 photos around the plot (about 210 m across) go through Real-ESRGAN
 * in a Web Worker (public/sharpen-worker.mjs: WebGPU, or WebAssembly as a fallback).
 * The result is cut into zoom-20/21 tiles that the map layer swaps in as they arrive,
 * and kept in the browser's Cache Storage, so the next visit to the plot is instant.
 * Free: no server, no API key, and the photos never leave the device.
 */
import { addDeviceTile, ENHANCED, hasDeviceTile, SHARP_TILE_URL, tileKey } from "./sharpImagery";

export type SharpState =
  | { phase: "idle" }
  | { phase: "working"; p: number; ep?: string; tier: "fast" | "best" | "hd" }
  | { phase: "done"; ep: string; cached: boolean }
  | { phase: "error"; message: string };

const CACHE = "prach-sharp-v2";
const N = 3;
const running = new Map<string, Promise<SharpState>>();
let worker: Worker | null = null;
let seq = 0;

function z19(lat: number, lng: number) {
  const n = 1 << 19;
  const x = Math.floor(((lng + 180) / 360) * n);
  const r = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { x, y };
}

function keysFor(x0: number, y0: number) {
  const out: string[] = [];
  for (const z of [20, 21]) {
    const k = 1 << (z - 19);
    for (let ty = 0; ty < N * k; ty++) for (let tx = 0; tx < N * k; tx++) out.push(tileKey(z, x0 * k + tx, y0 * k + ty));
  }
  return out;
}
const cacheUrl = (key: string) => `/__sharp/${key}.jpg`;

/** Is this plot inside an area we already ship enhanced tiles for? */
function shipped(x: number, y: number) {
  return ENHANCED.some((e) => x >= e.x[0] && x <= e.x[1] && y >= e.y[0] && y <= e.y[1]);
}

async function fromCache(keys: string[]) {
  if (typeof caches === "undefined") return false;
  const c = await caches.open(CACHE);
  const hits = await Promise.all(keys.map((k) => c.match(cacheUrl(k))));
  if (hits.some((h) => !h)) return false;
  await Promise.all(
    hits.map(async (h, i) => {
      if (!hasDeviceTile(keys[i])) addDeviceTile(keys[i], URL.createObjectURL(await h!.blob()));
    }),
  );
  return true;
}

let hdOn: Promise<boolean> | null = null;
/** Sharpen the n×n z19 area with the heavy cloud model; cut the 4× result into z20/z21 tiles. */
async function cloudHD(x0: number, y0: number, cache: Cache | null | undefined): Promise<boolean> {
  hdOn ??= fetch("/api/sharpen-hd")
    .then((r) => r.json())
    .then((j) => !!j.hd)
    .catch(() => false);
  if (!(await hdOn)) return false;
  const r = await fetch("/api/sharpen-hd", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ x0, y0, n: N }), signal: AbortSignal.timeout(100_000) });
  if (!r.ok) return false;
  const bmp = await createImageBitmap(await r.blob());
  const px = bmp.width / (N * 256); // 4
  for (const z of [20, 21]) {
    const k = 1 << (z - 19);
    const src = (256 * px) / k; // source pixels per output tile
    const outSize = z === 20 ? 512 : 256;
    const cv = new OffscreenCanvas(outSize, outSize);
    const g = cv.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    for (let ty = 0; ty < N * k; ty++)
      for (let tx = 0; tx < N * k; tx++) {
        g.drawImage(bmp, tx * src, ty * src, src, src, 0, 0, outSize, outSize);
        const blob = await cv.convertToBlob({ type: "image/jpeg", quality: 0.86 });
        const key = tileKey(z, x0 * k + tx, y0 * k + ty);
        addDeviceTile(key, URL.createObjectURL(blob));
        cache?.put(cacheUrl(key), new Response(blob, { headers: { "content-type": "image/jpeg" } })).catch(() => {});
      }
  }
  bmp.close();
  return true;
}

export function sharpenAround(lat: number, lng: number, onState: (s: SharpState) => void): Promise<SharpState> {
  const { x, y } = z19(lat, lng);
  if (shipped(x, y)) {
    const s: SharpState = { phase: "done", ep: "shipped", cached: true };
    onState(s);
    return Promise.resolve(s);
  }
  const x0 = x - 1, y0 = y - 1;
  const area = `${x0}_${y0}`;
  const existing = running.get(area);
  if (existing) {
    existing.then(onState);
    return existing;
  }
  const keys = keysFor(x0, y0);
  const job = (async (): Promise<SharpState> => {
    const cache = typeof caches !== "undefined" ? await caches.open(CACHE).catch(() => null) : null;
    const bestDone = !!(await cache?.match(`/__sharp/area/${area}/best`)) || !!(await cache?.match(`/__sharp/area/${area}/hd`));
    const haveFast = await fromCache(keys).catch(() => false);
    if (bestDone && haveFast) return { phase: "done", ep: "cache", cached: true };
    if (typeof Worker === "undefined") return haveFast ? { phase: "done", ep: "cache", cached: true } : { phase: "error", message: "no workers" };
    worker ??= new Worker("/sharpen-worker.mjs", { type: "module" });
    const w = worker;
    // one pass of the worker; tiles stream in and replace what the map shows
    const pass = (tier: "fast" | "best") =>
      new Promise<{ ok: boolean; ep?: string; skipped?: boolean; message?: string }>((resolve) => {
        const id = ++seq;
        const onMsg = (e: MessageEvent) => {
          const m = e.data;
          if (m.id !== id) return;
          if (m.type === "progress") onState({ phase: "working", p: m.p, ep: m.ep, tier });
          else if (m.type === "tile") {
            const key = tileKey(m.z, m.x, m.y);
            addDeviceTile(key, URL.createObjectURL(m.blob));
            cache?.put(cacheUrl(key), new Response(m.blob, { headers: { "content-type": "image/jpeg" } })).catch(() => {});
          } else if (m.type === "done" || m.type === "error") {
            w.removeEventListener("message", onMsg);
            resolve(m.type === "done" ? { ok: true, ep: m.ep, skipped: m.skipped } : { ok: false, message: m.message });
          }
        };
        w.addEventListener("message", onMsg);
        w.postMessage({ id, x0, y0, n: N, tileUrl: SHARP_TILE_URL, tier });
      });
    if (!haveFast) {
      onState({ phase: "working", p: 0, tier: "fast" });
      const f = await pass("fast");
      if (!f.ok) return { phase: "error", message: f.message ?? "failed" };
    }
    // then the heavy model on a free cloud GPU (Hugging Face ZeroGPU) …
    onState({ phase: "working", p: 0.3, tier: "hd" });
    if (await cloudHD(x0, y0, cache).catch(() => false)) {
      await cache?.put(`/__sharp/area/${area}/hd`, new Response("1")).catch(() => {});
      return { phase: "done", ep: "cloud", cached: false };
    }
    // … or, if the cloud is off or out of quota, the detailed model on this device's GPU
    onState({ phase: "working", p: 0, tier: "best" });
    const b = await pass("best");
    if (b.ok && !b.skipped) await cache?.put(`/__sharp/area/${area}/best`, new Response("1")).catch(() => {});
    return { phase: "done", ep: b.ep ?? "wasm", cached: false };
  })();
  running.set(area, job);
  job.then((s) => {
    onState(s);
    if (s.phase === "error") running.delete(area);
  });
  return job;
}
