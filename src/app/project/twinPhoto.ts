import * as THREE from "three";
import type { LatLng } from "@/lib/site/geo";
import { ENHANCED, SHARP_TILE_URL } from "@/lib/sharpImagery";

/**
 * The "Real" look of the site twin, drawn on the visitor's own GPU:
 * the satellite photo on the ground and on every roof, painted Indian house
 * facades (windows, sunshades, floor bands) on the walls.
 */

// ── facades ──
const BAY_M = 6; // one texture tile = a 6 m bay …
const FLOOR_M = 3.2; // … of one floor
const PAINTS = [
  { wall: "#e3d2b1", trim: "#c7ad84" }, // cream
  { wall: "#e8c97f", trim: "#c9a45a" }, // yellow ochre
  { wall: "#dcb2a2", trim: "#bd8b78" }, // dusty pink
  { wall: "#c4cfc6", trim: "#a1aea4" }, // sage
  { wall: "#e6e0d4", trim: "#c8bfae" }, // off-white
  { wall: "#cf9670", trim: "#ad7551" }, // terracotta
  { wall: "#b9d0d9", trim: "#93afba" }, // pale blue
  { wall: "#d8c2df", trim: "#b8a0c0" }, // lilac
];

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

let facadeCache: THREE.CanvasTexture[] | null = null;
export function facadeTextures(maxAniso = 4): THREE.CanvasTexture[] {
  if (facadeCache) return facadeCache;
  facadeCache = PAINTS.map((p, i) => {
    const W = 384,
      H = 205; // 64 px per metre
    const k = W / BAY_M;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    const R = rand(97 + i * 31);
    g.fillStyle = p.wall;
    g.fillRect(0, 0, W, H);
    // weathering: soft blotches and rain streaks
    for (let n = 0; n < 60; n++) {
      g.fillStyle = `rgba(${R() < 0.5 ? "90,70,50" : "255,255,255"},${0.025 + R() * 0.04})`;
      g.beginPath();
      g.ellipse(R() * W, R() * H, 6 + R() * 30, 4 + R() * 18, 0, 0, Math.PI * 2);
      g.fill();
    }
    // floor band at slab level (top of the tile, v=1 is the ceiling)
    g.fillStyle = p.trim;
    g.fillRect(0, 0, W, 0.22 * k);
    g.fillStyle = "rgba(0,0,0,.12)";
    g.fillRect(0, 0.22 * k, W, 2);
    // two windows per bay, with a sunshade (chajja) and its shadow
    for (const cx of [1.6, 4.4]) {
      const ww = 1.4 * k,
        wh = 1.35 * k;
      const x = cx * k - ww / 2,
        y = H - (0.9 * k + wh); // sill at 0.9 m
      // chajja shadow + slab
      g.fillStyle = "rgba(40,30,20,.28)";
      g.fillRect(x - 0.25 * k, y - 0.12 * k, ww + 0.5 * k, 0.5 * k);
      g.fillStyle = p.trim;
      g.fillRect(x - 0.3 * k, y - 0.32 * k, ww + 0.6 * k, 0.16 * k);
      // frame
      g.fillStyle = "#ddd6c8";
      g.fillRect(x - 4, y - 4, ww + 8, wh + 8);
      // glass: dark with a sky reflection
      const gr = g.createLinearGradient(x, y, x + ww, y + wh);
      gr.addColorStop(0, "#5d7686");
      gr.addColorStop(0.45, "#2f3e48");
      gr.addColorStop(1, "#425866");
      g.fillStyle = gr;
      g.fillRect(x, y, ww, wh);
      // grill / mullions
      g.strokeStyle = "rgba(235,232,225,.85)";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + ww / 2, y);
      g.lineTo(x + ww / 2, y + wh);
      for (let t = 1; t < 4; t++) {
        g.moveTo(x, y + (wh * t) / 4);
        g.lineTo(x + ww, y + (wh * t) / 4);
      }
      g.stroke();
      // sill
      g.fillStyle = p.trim;
      g.fillRect(x - 0.12 * k, y + wh, ww + 0.24 * k, 0.08 * k);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / BAY_M, 1 / FLOOR_M);
    t.anisotropy = maxAniso;
    return t;
  });
  return facadeCache;
}

let roofTex: THREE.CanvasTexture | null = null;
function concreteRoof() {
  if (roofTex) return roofTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c9c2b6";
  g.fillRect(0, 0, 128, 128);
  const R = rand(7);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? "60,55,50" : "255,255,255"},${R() * 0.06})`;
    g.fillRect(R() * 128, R() * 128, 2 + R() * 6, 2 + R() * 6);
  }
  roofTex = new THREE.CanvasTexture(c);
  roofTex.colorSpace = THREE.SRGBColorSpace;
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  roofTex.repeat.set(1 / 8, 1 / 8);
  return roofTex;
}

const facadeMats = new Map<number, THREE.MeshStandardMaterial>();
export function facadeMaterial(i: number, aniso = 4) {
  const k = ((i % PAINTS.length) + PAINTS.length) % PAINTS.length;
  let m = facadeMats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: facadeTextures(aniso)[k], roughness: 0.88, metalness: 0 });
    facadeMats.set(k, m);
  }
  return m;
}

const neutral = new Map<number, THREE.CanvasTexture>();
/**
 * A pale facade that takes its colour from the material. Three common Indian layouts:
 * 0 · two casement windows with sunshades (independent houses)
 * 1 · a wide balcony with a railing and a deep slab (flats)
 * 2 · three narrow windows with box grills (row houses)
 */
function neutralFacade(aniso: number, variant = 0) {
  const hit = neutral.get(variant);
  if (hit) return hit;
  const W = 384,
    H = 205;
  const k = W / BAY_M;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2f2f2";
  g.fillRect(0, 0, W, H);
  const R = rand(5 + variant * 13);
  // plaster weathering + a rain streak or two
  for (let n = 0; n < 50; n++) {
    g.fillStyle = `rgba(0,0,0,${0.02 + R() * 0.035})`;
    g.beginPath();
    g.ellipse(R() * W, R() * H, 8 + R() * 30, 4 + R() * 16, 0, 0, Math.PI * 2);
    g.fill();
  }
  for (let n = 0; n < 3; n++) {
    const x = R() * W;
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "rgba(40,35,30,.12)");
    gr.addColorStop(1, "rgba(40,35,30,0)");
    g.fillStyle = gr;
    g.fillRect(x, 0.2 * k, 3 + R() * 5, H * (0.4 + R() * 0.5));
  }
  // slab band at the top of each floor
  g.fillStyle = "#d0d0d0";
  g.fillRect(0, 0, W, 0.2 * k);
  g.fillStyle = "rgba(0,0,0,.14)";
  g.fillRect(0, 0.2 * k, W, 2);
  const glass = (x: number, y: number, ww: number, wh: number) => {
    const gr = g.createLinearGradient(x, y, x + ww, y + wh);
    gr.addColorStop(0, "#6c767d");
    gr.addColorStop(0.5, "#454b50");
    gr.addColorStop(1, "#596168");
    g.fillStyle = gr;
    g.fillRect(x, y, ww, wh);
  };
  if (variant === 1) {
    // balcony: opening, deep slab shadow, railing
    const x = 0.6 * k,
      ww = 4.8 * k,
      y = H - 2.6 * k,
      wh = 2.4 * k;
    g.fillStyle = "#3e4246";
    g.fillRect(x, y, ww, wh);
    g.fillStyle = "rgba(0,0,0,.35)";
    g.fillRect(x, y, ww, 0.35 * k);
    // door + window inside
    glass(x + 0.4 * k, y + 0.5 * k, 1.0 * k, 1.9 * k);
    glass(x + 2.2 * k, y + 0.7 * k, 1.8 * k, 1.1 * k);
    // parapet-style railing wall + MS railing
    g.fillStyle = "#e6e6e6";
    g.fillRect(x - 0.1 * k, H - 1.05 * k, ww + 0.2 * k, 0.55 * k);
    g.strokeStyle = "rgba(40,40,40,.75)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, H - 1.05 * k);
    g.lineTo(x + ww, H - 1.05 * k);
    for (let t = x + 6; t < x + ww; t += 9) {
      g.moveTo(t, H - 1.05 * k);
      g.lineTo(t, H - 1.0 * k - 0.45 * k);
    }
    g.stroke();
    g.fillStyle = "rgba(0,0,0,.2)";
    g.fillRect(x - 0.1 * k, H - 0.5 * k, ww + 0.2 * k, 3);
  } else {
    const xs = variant === 2 ? [1.0, 3.0, 5.0] : [1.6, 4.4];
    const ww = (variant === 2 ? 0.8 : 1.3) * k,
      wh = (variant === 2 ? 1.5 : 1.3) * k;
    for (const cx of xs) {
      const x = cx * k - ww / 2,
        y = H - (0.9 * k + wh);
      // sunshade (chajja) and its shadow
      g.fillStyle = "rgba(0,0,0,.2)";
      g.fillRect(x - 0.2 * k, y - 0.08 * k, ww + 0.4 * k, 0.38 * k);
      g.fillStyle = "#dcdcdc";
      g.fillRect(x - 0.25 * k, y - 0.28 * k, ww + 0.5 * k, 0.12 * k);
      g.fillStyle = "#e9e9e9";
      g.fillRect(x - 3, y - 3, ww + 6, wh + 6);
      glass(x, y, ww, wh);
      g.strokeStyle = variant === 2 ? "rgba(30,30,30,.7)" : "rgba(225,225,225,.65)";
      g.lineWidth = variant === 2 ? 1.5 : 2;
      g.beginPath();
      if (variant === 2) {
        // box grill
        for (let t = 1; t < 4; t++) {
          g.moveTo(x + (ww * t) / 4, y);
          g.lineTo(x + (ww * t) / 4, y + wh);
        }
        for (let t = 1; t < 6; t++) {
          g.moveTo(x, y + (wh * t) / 6);
          g.lineTo(x + ww, y + (wh * t) / 6);
        }
      } else {
        g.moveTo(x + ww / 2, y);
        g.lineTo(x + ww / 2, y + wh);
      }
      g.stroke();
      // sill
      g.fillStyle = "#dedede";
      g.fillRect(x - 0.1 * k, y + wh, ww + 0.2 * k, 0.07 * k);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / BAY_M, 1 / FLOOR_M);
  t.anisotropy = aniso;
  neutral.set(variant, t);
  return t;
}

/** Walls painted in the colour of the building's own roof in the photo, softened towards a light plaster. */
export function photoWallMaterial(sat: Satellite, at: [number, number], aniso: number) {
  const { img, size } = sat;
  const cx = Math.round(at[0] * size),
    cy = Math.round((1 - at[1]) * size);
  const RR = 6 * sat.scale;
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let y = cy - RR; y <= cy + RR; y += 2)
    for (let x = cx - RR; x <= cx + RR; x += 2) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = (y * size + x) * 4;
      r += img.data[i];
      g += img.data[i + 1];
      b += img.data[i + 2];
      n++;
    }
  const col = n ? new THREE.Color(r / n / 255, g / n / 255, b / n / 255) : new THREE.Color(0.85, 0.82, 0.76);
  // roofs are often grey concrete or green with trees: pull towards a warm plaster, keep a hint of the roof
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  col.setHSL(hsl.h, Math.min(0.3, hsl.s * 0.7), 0.38 + Math.min(0.12, hsl.l * 0.15));
  col.lerp(new THREE.Color(0xc9b79c), 0.3);
  const variant = Math.abs(Math.round(at[0] * 9973 + at[1] * 7919)) % 3;
  return new THREE.MeshStandardMaterial({ map: neutralFacade(aniso, variant), color: col, roughness: 0.9 });
}

/** Is the photo at this spot mostly tree canopy (so the "roof" there is really leaves)? */
export function looksLikeTrees(sat: Satellite, at: [number, number]) {
  const { img, size } = sat;
  const cx = Math.round(at[0] * size),
    cy = Math.round((1 - at[1]) * size);
  const R = 8 * sat.scale;
  let green = 0,
    n = 0;
  for (let y = cy - R; y <= cy + R; y += 2)
    for (let x = cx - R; x <= cx + R; x += 2) {
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const i = (y * size + x) * 4;
      const r = img.data[i],
        g = img.data[i + 1],
        b = img.data[i + 2];
      if (g >= r && g > b * 1.02 && r + g + b < 420) green++;
      n++;
    }
  return n > 0 && green / n > 0.4;
}

/**
 * OSM outlines in Indian cities are often a few metres off the photo. Find the shift that puts
 * the outlines' edges on the strongest edges in the photo (searched within ±max px).
 */
export function alignToPhoto(sat: Satellite, edgePx: [number, number][], max = 28): [number, number] {
  if (edgePx.length < 40) return [0, 0];
  const G = sat.grad(),
    S = sat.size / sat.scale;
  edgePx = edgePx.map(([x, y]) => [x / sat.scale, y / sat.scale]);
  const score = (dx: number, dy: number) => {
    let t = 0;
    for (const [x, y] of edgePx) {
      const xx = Math.round(x + dx),
        yy = Math.round(y + dy);
      if (xx > 0 && yy > 0 && xx < S && yy < S) t += G[yy * S + xx];
    }
    return t;
  };
  let best = { dx: 0, dy: 0, s: score(0, 0) };
  const base = best.s;
  for (let dy = -max; dy <= max; dy += 2)
    for (let dx = -max; dx <= max; dx += 2) {
      const v = score(dx, dy);
      if (v > best.s) best = { dx, dy, s: v };
    }
  for (let dy = best.dy - 1; dy <= best.dy + 1; dy++)
    for (let dx = best.dx - 1; dx <= best.dx + 1; dx++) {
      const v = score(dx, dy);
      if (v > best.s) best = { dx, dy, s: v };
    }
  // only move if the photo clearly agrees (avoids jumping on noise)
  return best.s > base * 1.06 ? [best.dx * sat.scale, best.dy * sat.scale] : [0, 0];
}

// ── satellite ──
export interface Satellite {
  tex: THREE.CanvasTexture;
  /** Map point → texture uv (0..1, v up). */
  uvOf: (p: LatLng) => [number, number];
  /** texture size in pixels (square) */
  size: number;
  /** the photo's pixels, for colour sampling */
  img: ImageData;
  /** edge strength (Sobel) on a 1/scale grid, made on first use */
  grad: () => Float32Array;
  /** texture pixels per z19 pixel (2: the ground is drawn at z20 detail) */
  scale: number;
}

const Z = 19;
function tileXY(p: LatLng) {
  const n = 2 ** Z;
  const x = ((p.lng + 180) / 360) * n;
  const r = (p.lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x, y };
}

const satCache = new Map<string, Promise<Satellite | null>>();

/** The AI-sharpened z20 tile for (x, y), if we have it: shipped with the app, or made earlier on this device / in the cloud. */
async function hdTile(x: number, y: number): Promise<ImageBitmap | null> {
  const px = x >> 1,
    py = y >> 1;
  const area = ENHANCED.find((e) => px >= e.x[0] && px <= e.x[1] && py >= e.y[0] && py <= e.y[1]);
  try {
    if (area) {
      const r = await fetch(`/tiles/${area.id}/20/${x}/${y}.jpg`);
      if (r.ok) return await createImageBitmap(await r.blob());
    }
    if (typeof caches !== "undefined") {
      const hit = await (await caches.open("prach-sharp-v2")).match(`/__sharp/20/${x}/${y}.jpg`);
      if (hit) return await createImageBitmap(await hit.blob());
    }
  } catch {
    /* fall back to the plain photo */
  }
  return null;
}

/**
 * Stitch the photo around a point, n×n z19 tiles (≈ 70 m each in India), drawn at twice the
 * z19 detail: AI-sharpened z20 tiles where we have them, a smooth enlargement elsewhere.
 */
export function loadSatellite(at: LatLng, n = 7, aniso = 8): Promise<Satellite | null> {
  const t = tileXY(at);
  const x0 = Math.floor(t.x) - Math.floor(n / 2),
    y0 = Math.floor(t.y) - Math.floor(n / 2);
  const key = `${x0}_${y0}_${n}`;
  const hit = satCache.get(key);
  if (hit) return hit;
  const SC = 2,
    CELL = 256 * SC;
  const job = (async () => {
    const c = document.createElement("canvas");
    c.width = c.height = n * CELL;
    const g = c.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    let ok = 0;
    await Promise.all(
      Array.from({ length: n * n }, async (_, i) => {
        const tx = x0 + (i % n),
          ty = y0 + Math.floor(i / n);
        const ox = (tx - x0) * CELL,
          oy = (ty - y0) * CELL;
        // four sharpened z20 quarters, if all are there
        const q = await Promise.all([0, 1, 2, 3].map((k) => hdTile(tx * 2 + (k & 1), ty * 2 + (k >> 1))));
        if (q.every(Boolean)) {
          q.forEach((b, k) => g.drawImage(b!, ox + (k & 1) * 256, oy + (k >> 1) * 256, 256, 256));
          ok++;
          return;
        }
        try {
          const r = await fetch(SHARP_TILE_URL.replace("{z}", String(Z)).replace("{x}", String(tx)).replace("{y}", String(ty)), { mode: "cors" });
          if (!r.ok) return;
          const bmp = await createImageBitmap(await r.blob());
          g.drawImage(bmp, ox, oy, CELL, CELL);
          ok++;
        } catch {
          /* a missing tile stays blank */
        }
      }),
    );
    if (ok < (n * n) / 2) return null;
    // grade: a touch of warmth and contrast, and calmer greens (Esri's trees read as a dark, saturated smear)
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      let r = d[i],
        gg = d[i + 1],
        b = d[i + 2];
      // tree canopy → a light, soft sage that keeps the leaf texture (clean-map look; dark canopy hid the street)
      const gx = gg - Math.max(r, b);
      if (gx > 0) {
        const l = r * 0.3 + gg * 0.59 + b * 0.11;
        const k = Math.min(1, gx / 22) * 0.78;
        const t = 0.55 + (l / 255) * 0.9; // keep the texture: brighter leaves stay brighter
        r = r + (150 * t - r) * k;
        gg = gg + (170 * t - gg) * k;
        b = b + (128 * t - b) * k;
      }
      d[i] = Math.min(255, (r - 128) * 1.06 + 128 + 4);
      d[i + 1] = Math.min(255, (gg - 128) * 1.06 + 128 + 1);
      d[i + 2] = Math.min(255, (b - 128) * 1.04 + 128 - 3);
    }
    // a light unsharp mask: the enlarged photo reads crisper on roofs and kerbs
    {
      const Wc = c.width;
      const src = new Uint8ClampedArray(d);
      for (let y = 1; y < Wc - 1; y++)
        for (let x = 1; x < Wc - 1; x++) {
          const i = (y * Wc + x) * 4;
          for (let ch = 0; ch < 3; ch++) {
            const o = i + ch;
            const blur = (src[o - 4] + src[o + 4] + src[o - Wc * 4] + src[o + Wc * 4]) * 0.25;
            d[o] = src[o] + (src[o] - blur) * 0.55;
          }
        }
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const uvOf = (p: LatLng): [number, number] => {
      const q = tileXY(p);
      return [(q.x - x0) / n, 1 - (q.y - y0) / n];
    };
    let gradCache: Float32Array | null = null;
    const full = c.width;
    const size = full / SC; // edges are found on the z19 grid (keeps memory small)
    const grad = () => {
      if (gradCache) return gradCache;
      const L = new Float32Array(size * size);
      for (let y = 0; y < size; y++)
        for (let x = 0; x < size; x++) {
          const i = (y * SC * full + x * SC) * 4;
          L[y * size + x] = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
        }
      const G = new Float32Array(size * size);
      for (let y = 1; y < size - 1; y++)
        for (let x = 1; x < size - 1; x++) {
          const i = y * size + x;
          const gx = L[i - size + 1] + 2 * L[i + 1] + L[i + size + 1] - L[i - size - 1] - 2 * L[i - 1] - L[i + size - 1];
          const gy = L[i + size - 1] + 2 * L[i + size] + L[i + size + 1] - L[i - size - 1] - 2 * L[i - size] - L[i - size + 1];
          G[i] = Math.min(255, Math.hypot(gx, gy));
        }
      return (gradCache = G);
    };
    return { tex, uvOf, size: full, img, grad, scale: SC };
  })();
  satCache.set(key, job);
  job.then((s) => !s && satCache.delete(key));
  return job;
}

/**
 * A copy of a building's geometry for the Real look: roofs (faces pointing up) get the
 * satellite photo's uv at that spot, walls get metre uvs so the facade tiles floor by floor.
 * Group 0 = roof, group 1 = walls.
 */
export function photoGeometry(mesh: THREE.Mesh, worldToLatLng: (x: number, z: number) => LatLng, sat: Satellite | null): THREE.BufferGeometry {
  mesh.updateMatrixWorld(true);
  const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  src.computeVertexNormals();
  const pos = src.getAttribute("position") as THREE.BufferAttribute;
  const nor = src.getAttribute("normal") as THREE.BufferAttribute;
  const m = mesh.matrixWorld;
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const roofT: number[] = [],
    wallT: number[] = [];
  const v = new THREE.Vector3(),
    nv = new THREE.Vector3();
  const tri = pos.count / 3;
  for (let t = 0; t < tri; t++) {
    nv.set(0, 0, 0);
    for (let k = 0; k < 3; k++) nv.add(new THREE.Vector3().fromBufferAttribute(nor, t * 3 + k));
    nv.applyMatrix3(nm).normalize();
    (Math.abs(nv.y) > 0.6 ? roofT : wallT).push(t);
  }
  // reorder: roof triangles first, then walls
  const order = [...roofT, ...wallT];
  const P = new Float32Array(order.length * 9),
    N = new Float32Array(order.length * 9),
    U = new Float32Array(order.length * 6);
  order.forEach((t, o) => {
    // the wall's horizontal direction, from its normal
    const n0 = new THREE.Vector3().fromBufferAttribute(nor, t * 3).applyMatrix3(nm).normalize();
    const isRoof = o < roofT.length;
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k;
      v.fromBufferAttribute(pos, i);
      P.set([v.x, v.y, v.z], (o * 3 + k) * 3);
      nv.fromBufferAttribute(nor, i);
      N.set([nv.x, nv.y, nv.z], (o * 3 + k) * 3);
      const w = v.clone().applyMatrix4(m);
      let uv: [number, number];
      if (isRoof) uv = sat ? sat.uvOf(worldToLatLng(w.x, w.z)) : [w.x, w.z];
      else {
        const along = -n0.z * w.x + n0.x * w.z; // metres along the wall
        uv = [along, w.y];
      }
      U.set(uv, (o * 3 + k) * 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
  g.addGroup(0, roofT.length * 3, 0);
  g.addGroup(roofT.length * 3, wallT.length * 3, 1);
  src.dispose();
  return g;
}

let roofPlain: THREE.MeshStandardMaterial | null = null;
let roofSolid: THREE.MeshStandardMaterial | null = null;
/** For roofs the photo shows as trees: a plain concrete terrace. */
export function concreteRoofMaterial() {
  return (roofSolid ??= new THREE.MeshStandardMaterial({ color: 0xbdb3a3, roughness: 0.95 }));
}
export function roofMaterial(sat: Satellite | null) {
  if (sat) {
    const ud = sat.tex.userData as { roof?: THREE.MeshStandardMaterial };
    ud.roof ??= new THREE.MeshStandardMaterial({ map: sat.tex, roughness: 0.92, metalness: 0 });
    return ud.roof;
  }
  roofPlain ??= new THREE.MeshStandardMaterial({ map: concreteRoof(), roughness: 0.95 });
  return roofPlain;
}

/** A square of ground textured with the photo, in world metres around the origin. */
export function photoGround(size: number, worldToLatLng: (x: number, z: number) => LatLng, sat: Satellite) {
  const seg = 24;
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const [u, w] = sat.uvOf(worldToLatLng(pos.getX(i), pos.getZ(i)));
    uv.setXY(i, u, w);
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: sat.tex, roughness: 1, metalness: 0 }));
  m.position.y = 0.01;
  m.receiveShadow = true;
  return m;
}

let blueSky: THREE.CanvasTexture | null = null;
export function realSky() {
  if (blueSky) return blueSky;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#8fb6d8");
  gr.addColorStop(0.5, "#c3d6e2");
  gr.addColorStop(1, "#e6e2d8");
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  blueSky = new THREE.CanvasTexture(c);
  blueSky.colorSpace = THREE.SRGBColorSpace;
  return blueSky;
}

// ── Indian street surfaces ──
const roadTex = new Map<string, THREE.CanvasTexture>();
/**
 * Sun-faded asphalt: fine grain, tyre-polished tracks, oil down the middle of each lane,
 * repair patches, hairline cracks, dust blown in from the edges. One tile = road width × 8 m.
 * `lined`: a faded white dashed centre line (wider roads).
 */
export function asphaltTexture(lined: boolean, aniso = 8) {
  const k = lined ? "lined" : "plain";
  const hit = roadTex.get(k);
  if (hit) return hit;
  const W = 256,
    H = 1536;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const R = rand(lined ? 41 : 17);
  g.fillStyle = "#57534e";
  g.fillRect(0, 0, W, H);
  // grain: aggregate specks, light and dark
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (R() - 0.5) * 34 + (R() < 0.04 ? 26 : 0);
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n * 0.95;
  }
  g.putImageData(img, 0, 0);
  // tyre-polished tracks (lighter, smoother) and oil down each lane's middle (darker)
  for (const u of [0.2, 0.36, 0.64, 0.8]) {
    const gr = g.createLinearGradient(u * W - 14, 0, u * W + 14, 0);
    gr.addColorStop(0, "rgba(160,155,148,0)");
    gr.addColorStop(0.5, "rgba(160,155,148,.16)");
    gr.addColorStop(1, "rgba(160,155,148,0)");
    g.fillStyle = gr;
    g.fillRect(u * W - 14, 0, 28, H);
  }
  for (const u of [0.28, 0.72]) {
    for (let n = 0; n < 6; n++) {
      g.fillStyle = `rgba(20,18,16,${0.04 + R() * 0.06})`;
      g.beginPath();
      g.ellipse(u * W + (R() - 0.5) * 16, R() * H, 4 + R() * 9, 10 + R() * 26, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // repair patches: darker, crisper rectangles of newer tar
  for (let n = 0; n < 2; n++) {
    const pw = 40 + R() * 80,
      ph = 60 + R() * 140;
    const x = 20 + R() * (W - 40 - pw),
      y = R() * (H - ph);
    g.fillStyle = `rgba(36,34,32,${0.14 + R() * 0.1})`;
    g.fillRect(x, y, pw, ph);
    g.strokeStyle = "rgba(20,18,16,.18)";
    g.lineWidth = 1.5;
    g.strokeRect(x, y, pw, ph);
  }
  // hairline cracks
  g.strokeStyle = "rgba(25,23,21,.55)";
  for (let n = 0; n < 16; n++) {
    g.lineWidth = 0.6 + R() * 0.8;
    g.beginPath();
    let x = R() * W,
      y = R() * H;
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (R() - 0.5) * 30;
      y += (R() - 0.3) * 26;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // faded centre line: 3 m dash, 5 m gap
  if (lined) {
    const m = H / 24; // px per metre
    for (let d = 0; d < 3; d++) {
      const y0 = d * 8 * m + m;
      g.fillStyle = "rgba(236,232,220,.72)";
      g.fillRect(W / 2 - 3, y0, 6, 3 * m);
      // worn paint
      for (let n = 0; n < 30; n++) {
        g.fillStyle = "rgba(87,83,78,.8)";
        g.fillRect(W / 2 - 3 + R() * 6, y0 + R() * 3 * m, 2 + R() * 3, 2 + R() * 5);
      }
    }
  }
  // dust blown in from both edges: the tarmac fades into sand
  for (const [x0, x1] of [
    [0, 0.16],
    [1, 0.84],
  ]) {
    const gr = g.createLinearGradient(x0 * W, 0, x1 * W, 0);
    gr.addColorStop(0, "rgba(176,152,118,.85)");
    gr.addColorStop(0.45, "rgba(160,140,110,.35)");
    gr.addColorStop(1, "rgba(160,140,110,0)");
    g.fillStyle = gr;
    g.fillRect(Math.min(x0, x1) * W, 0, Math.abs(x1 - x0) * W, H);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  roadTex.set(k, t);
  return t;
}

let shoulderT: THREE.CanvasTexture | null = null;
/** The unpaved shoulder between tarmac and compound walls: packed sand, gravel, tyre ruts. */
export function shoulderTexture(aniso = 8) {
  if (shoulderT) return shoulderT;
  const W = 128,
    H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const R = rand(23);
  g.fillStyle = "#a99273";
  g.fillRect(0, 0, W, H);
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (R() - 0.5) * 30;
    img.data[i] += n;
    img.data[i + 1] += n * 0.95;
    img.data[i + 2] += n * 0.85;
  }
  g.putImageData(img, 0, 0);
  for (let n = 0; n < 60; n++) {
    g.fillStyle = R() < 0.5 ? "rgba(90,72,52,.25)" : "rgba(220,205,180,.3)";
    g.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 3);
  }
  shoulderT = new THREE.CanvasTexture(c);
  shoulderT.colorSpace = THREE.SRGBColorSpace;
  shoulderT.wrapS = shoulderT.wrapT = THREE.RepeatWrapping;
  shoulderT.anisotropy = aniso;
  return shoulderT;
}

let terraceT: THREE.CanvasTexture | null = null;
/** A flat RCC terrace: weathered concrete with damp patches and waterproofing joints (uv in metres). */
export function terraceMaterial(aniso = 8) {
  if (!terraceT) {
    const S = 256;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d")!;
    const R = rand(61);
    g.fillStyle = "#bdb4a5";
    g.fillRect(0, 0, S, S);
    const img = g.getImageData(0, 0, S, S);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (R() - 0.5) * 22;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n * 0.9;
    }
    g.putImageData(img, 0, 0);
    for (let n = 0; n < 14; n++) {
      g.fillStyle = `rgba(70,64,55,${0.05 + R() * 0.1})`;
      g.beginPath();
      g.ellipse(R() * S, R() * S, 10 + R() * 40, 6 + R() * 24, R() * 3, 0, Math.PI * 2);
      g.fill();
    }
    // waterproofing tile joints every 2 m (tile = 4 m)
    g.strokeStyle = "rgba(120,110,96,.45)";
    g.lineWidth = 1.5;
    for (const p of [0, S / 2]) {
      g.beginPath();
      g.moveTo(p, 0);
      g.lineTo(p, S);
      g.moveTo(0, p);
      g.lineTo(S, p);
      g.stroke();
    }
    terraceT = new THREE.CanvasTexture(c);
    terraceT.colorSpace = THREE.SRGBColorSpace;
    terraceT.wrapS = terraceT.wrapT = THREE.RepeatWrapping;
    terraceT.repeat.set(1 / 4, 1 / 4);
    terraceT.anisotropy = aniso;
  }
  const m = new THREE.MeshStandardMaterial({ map: terraceT, roughness: 0.95 });
  return m;
}
