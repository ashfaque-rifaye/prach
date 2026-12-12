// Prach · street sharpening, on the visitor's own device.
// A fast pass, then a detailed pass, in ONNX Runtime Web:
// WebGPU when the browser has it, WebAssembly otherwise. No server, no key, nothing leaves the device.
//
// in:  { id, x0, y0, n, tileUrl, tier: "fast" | "best" }   n×n z19 tiles starting at (x0, y0)
// out: { id, type: "progress", p } … { id, type: "tile", z, x, y, blob } … { id, type: "done", ep }
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort.webgpu.min.mjs";

ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/";
ort.env.wasm.numThreads = Math.min(4, self.navigator.hardwareConcurrency || 2);

const UP = 4;
const WIN = 256; // every pass is a fixed 256 px window …
const PAD = 16; // … of which the outer 16 px only give context, so window edges never show
const CORE = WIN - 2 * PAD;
// two tiers. "fast": Real-ESRGAN general (BSD-3, 4.8 MB) — a sharp street in seconds, on any device.
// "best": 4xNomos2 RealPLKSR (CC BY 4.0, Helaman) — close to the big transformer models at a fraction
// of their cost; GPU only (on a CPU it would take minutes), so CPU-only browsers stop after "fast".
const MODELS = {
  fast: { webgpu: "/models/realesr-general-x4v3.onnx", wasm: "/models/realesr-general-x4v3.onnx" },
  best: { webgpu: "/models/nomos2-realplksr-x4.onnx" },
};
const sessions = {};

async function getSession(tier) {
  if (sessions[tier]) return sessions[tier];
  for (const prov of self.navigator.gpu ? ["webgpu", "wasm"] : ["wasm"]) {
    const url = MODELS[tier][prov];
    if (!url) continue;
    try {
      const session = await ort.InferenceSession.create(url, { executionProviders: [prov] });
      // a quick dry run: some ops only fail at run time
      const probe = new ort.Tensor("float32", new Float32Array(3 * WIN * WIN), [1, 3, WIN, WIN]);
      await session.run({ [session.inputNames[0]]: probe });
      sessions[tier] = { session, ep: prov };
      return sessions[tier];
    } catch {
      /* try the next provider */
    }
  }
  return null;
}

async function loadTile(url) {
  const r = await fetch(url, { mode: "cors" });
  if (!r.ok) throw new Error("tile " + r.status);
  return createImageBitmap(await r.blob());
}

async function run(msg) {
  const { id, x0, y0, n, tileUrl, tier = "fast" } = msg;
  const post = (m) => self.postMessage({ id, ...m });
  const W = n * 256;

  // 1 · stitch the z19 photos into one seamless image
  const src = new OffscreenCanvas(W, W);
  const sg = src.getContext("2d", { willReadFrequently: true });
  await Promise.all(
    Array.from({ length: n * n }, async (_, k) => {
      const i = k % n, j = Math.floor(k / n);
      const bmp = await loadTile(tileUrl.replace("{z}", "19").replace("{x}", String(x0 + i)).replace("{y}", String(y0 + j)));
      sg.drawImage(bmp, i * 256, j * 256);
      bmp.close();
    }),
  );
  post({ type: "progress", p: 0.05 });
  const px = sg.getImageData(0, 0, W, W).data;

  // 2 · the AI model over fixed, overlapping windows (edge pixels repeat at the borders)
  const got = await getSession(tier);
  if (!got) return post({ type: "done", skipped: true });
  const { session: s, ep } = got;
  post({ type: "progress", p: 0.1, ep });
  const inName = s.inputNames[0], outName = s.outputNames[0];
  const OW = W * UP;
  const out = new Uint8ClampedArray(OW * OW * 4);
  const steps = Math.ceil(W / CORE);
  const clamp = (v) => (v < 0 ? 0 : v >= W ? W - 1 : v);
  const plane = WIN * WIN;
  const W4 = WIN * UP, P4 = W4 * W4;
  let done = 0;
  for (let cy = 0; cy < W; cy += CORE) {
    for (let cx = 0; cx < W; cx += CORE) {
      const ax = cx - PAD, ay = cy - PAD;
      const inp = new Float32Array(3 * plane);
      for (let y = 0; y < WIN; y++) {
        const sy = clamp(ay + y) * W;
        for (let x = 0; x < WIN; x++) {
          const o = (sy + clamp(ax + x)) * 4;
          const t = y * WIN + x;
          inp[t] = px[o] / 255;
          inp[plane + t] = px[o + 1] / 255;
          inp[2 * plane + t] = px[o + 2] / 255;
        }
      }
      const res = await s.run({ [inName]: new ort.Tensor("float32", inp, [1, 3, WIN, WIN]) });
      const y4 = res[outName].data;
      const cw = Math.min(CORE, W - cx) * UP, ch = Math.min(CORE, W - cy) * UP;
      const off = PAD * UP;
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          const t = (off + y) * W4 + (off + x);
          const o = ((cy * UP + y) * OW + (cx * UP + x)) * 4;
          out[o] = y4[t] * 255;
          out[o + 1] = y4[P4 + t] * 255;
          out[o + 2] = y4[2 * P4 + t] * 255;
          out[o + 3] = 255;
        }
      done++;
      post({ type: "progress", p: 0.1 + 0.75 * (done / (steps * steps)) });
    }
  }

  // 3 · blend a little of the original back in, so it stays a photograph
  const big = new OffscreenCanvas(OW, OW);
  const bg = big.getContext("2d");
  bg.imageSmoothingEnabled = true;
  bg.imageSmoothingQuality = "high";
  bg.drawImage(src, 0, 0, OW, OW);
  const ai = new OffscreenCanvas(OW, OW);
  ai.getContext("2d").putImageData(new ImageData(out, OW, OW), 0, 0);
  bg.globalAlpha = 0.8;
  bg.drawImage(ai, 0, 0);
  bg.globalAlpha = 1;

  // 4 · cut map tiles: z20 at 512 px (sharp on retina), z21 at 256 px
  const cut = new OffscreenCanvas(512, 512);
  const cg = cut.getContext("2d");
  const total = n * n * 4 + n * n * 16;
  let made = 0;
  for (const [z, step, size] of [[20, 512, 512], [21, 256, 256]]) {
    const k = 1 << (z - 19);
    cut.width = cut.height = size;
    for (let ty = 0; ty < n * k; ty++)
      for (let tx = 0; tx < n * k; tx++) {
        cg.drawImage(big, tx * step, ty * step, step, step, 0, 0, size, size);
        const blob = await cut.convertToBlob({ type: "image/jpeg", quality: 0.82 });
        post({ type: "tile", z, x: x0 * k + tx, y: y0 * k + ty, blob });
        made++;
        if (made % 8 === 0) post({ type: "progress", p: 0.85 + 0.15 * (made / total) });
      }
  }
  post({ type: "done", ep, tier });
}

self.onmessage = (e) => {
  run(e.data).catch((err) => self.postMessage({ id: e.data.id, type: "error", message: String(err?.message ?? err) }));
};
