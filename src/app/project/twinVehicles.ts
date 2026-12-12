import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Vehicles and people for the street, built once per kind and drawn instanced.
 * Each kind is a side profile extruded across its width (so it has a real silhouette:
 * bonnet, windscreen, roof, boot), plus a detail mesh in vertex colours for glass,
 * tyres, hubs, lamps and bumpers. Two draw calls per kind, whatever the count.
 */

export type VKind = "sedan" | "hatch" | "suv" | "scooter" | "auto" | "bus" | "person";

type P = [number, number][];

function toFlat(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  if (n !== g) g.dispose();
  // keep only what every part has, so they merge
  for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
  return n;
}

/** A side profile (s = along the length, +s is the front; h = up) extruded across width w. */
function chaikin(p: P, n: number): P {
  for (let k = 0; k < n; k++) {
    const q: P = [];
    for (let i = 0; i < p.length; i++) {
      const [a0, a1] = p[i],
        [b0, b1] = p[(i + 1) % p.length];
      q.push([a0 * 0.75 + b0 * 0.25, a1 * 0.75 + b1 * 0.25], [a0 * 0.25 + b0 * 0.75, a1 * 0.25 + b1 * 0.75]);
    }
    p = q;
  }
  return p;
}

function prof(points: P, w: number, x0 = 0, round = 0, soft = false) {
  const shape = new THREE.Shape(chaikin(points, round).map(([s, h]) => new THREE.Vector2(s, h)));
  const b = soft ? Math.min(0.13, w * 0.075) : Math.min(0.05, w * 0.06);
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, w - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b * (soft ? 0.5 : 0.6), bevelSegments: soft ? 4 : 2, curveSegments: 4 });
  // shape (s, h) extruded along +z  →  world (x across, y up, z along)
  g.rotateY(-Math.PI / 2);
  g.translate(w / 2 - b + x0, 0, 0);
  // smooth shading across the rounded body, crisp at real creases
  return soft || round ? toFlat(toCreasedNormals(toFlat(g), Math.PI / 4.5)) : toFlat(g);
}

/** Tumblehome: the cabin narrows towards the roof, as on a real car. */
function taper(g: THREE.BufferGeometry, y0: number, y1: number, k: number) {
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
    pos.setX(i, pos.getX(i) * (1 - k * t));
  }
  pos.needsUpdate = true;
  return g;
}

function box(w: number, h: number, l: number, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, l);
  g.translate(x, y, z);
  return toFlat(g);
}

function wheel(r: number, w: number, x: number, z: number, hub = true) {
  const t = new THREE.CylinderGeometry(r, r, w, 14);
  t.rotateZ(Math.PI / 2);
  t.translate(x, r, z);
  const parts: [THREE.BufferGeometry, number][] = [[toFlat(t), 0x1b1b1c]];
  if (hub) {
    const h = new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10);
    h.rotateZ(Math.PI / 2);
    h.translate(x, r, z);
    parts.push([toFlat(h), CHROME]);
  }
  return parts;
}

function sphere(r: number, x: number, y: number, z: number) {
  const g = new THREE.SphereGeometry(r, 10, 8);
  g.translate(x, y, z);
  return toFlat(g);
}

function paint(parts: [THREE.BufferGeometry, number][]) {
  const c = new THREE.Color();
  return parts.map(([g, hex]) => {
    c.set(hex);
    const n = g.getAttribute("position").count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(a, 3));
    g.userData.glass = hex === GLASS;
    g.userData.chrome = hex === CHROME;
    return g;
  });
}

const CHROME = 0xd0d4d8;
const GLASS = 0x1f2a33,
  LAMP = 0xfff3cf,
  TAIL = 0xa3141c,
  TRIM = 0x26272a;

/** Car glass: the cabin profile pushed 3 cm out at the windscreens, 5 cm below the roof. */
function arches(body: P, base: number, r: number): P {
  const [rear, front, ...top] = body;
  const y0 = rear[1];
  const R = r + 0.07;
  const arch = (zc: number) => {
    const pts: P = [[zc - R, y0]];
    for (let k = 0; k <= 10; k++) {
      const t = Math.PI - (k / 10) * Math.PI;
      pts.push([zc + R * Math.cos(t), Math.max(y0, r + 0.02 + R * Math.sin(t))]);
    }
    pts.push([zc + R, y0]);
    return pts;
  };
  return [rear, ...arch(-base / 2), ...arch(base / 2), front, ...top];
}

function carParts(body: P, cabin: P, glass: P, len: number, w: number, wheelR: number, base: number, y0: number) {
  const f = len / 2;
  const yb = cabin[0][1],
    yt = Math.max(...cabin.map((c) => c[1]));
  const tint = [prof(arches(chaikin(body, 1), base, wheelR), w, 0, 1, true), taper(prof(cabin, w - 0.16, 0, 1, true), yb, yt, 0.16)];
  const det: [THREE.BufferGeometry, number][] = [[taper(prof(glass, w - 0.13, 0, 1), yb, yt, 0.16), GLASS]];
  // dark wheel wells behind the tyres
  for (const zc of [-base / 2, base / 2]) {
    const well = new THREE.CylinderGeometry(wheelR + 0.06, wheelR + 0.06, w - 0.3, 16, 1, false, 0, Math.PI);
    well.rotateZ(Math.PI / 2);
    well.rotateX(Math.PI / 2);
    well.translate(0, wheelR + 0.02, zc);
    det.push([toFlat(well), 0x121212]);
  }
  // wing mirrors at the base of the windscreen
  const ms = cabin[0][0] - 0.15,
    mh = cabin[0][1] + 0.08;
  for (const sx of [-1, 1]) det.push([box(0.16, 0.11, 0.2, sx * (w / 2 + 0.05), mh, ms), TRIM]);
  // grille between the headlamps
  det.push([box(w * 0.42, 0.12, 0.04, 0, y0 + 0.3, f + 0.005), 0x18191b]);
  for (const sx of [-1, 1]) {
    det.push(...wheel(wheelR, 0.22, sx * (w / 2 - 0.14), base / 2));
    det.push(...wheel(wheelR, 0.22, sx * (w / 2 - 0.14), -base / 2));
    det.push([box(0.34, 0.11, 0.05, sx * (w / 2 - 0.3), y0 + 0.3, f + 0.01), LAMP]);
    det.push([box(0.3, 0.1, 0.05, sx * (w / 2 - 0.28), y0 + 0.34, -f - 0.01), TAIL]);
  }
  det.push([box(w + 0.02, 0.14, 0.12, 0, y0 + 0.06, f - 0.04), TRIM]);
  det.push([box(w + 0.02, 0.14, 0.12, 0, y0 + 0.06, -f + 0.04), TRIM]);
  // number plates: white front, yellow-ish back is for taxis; keep both white
  det.push([box(0.5, 0.12, 0.02, 0, y0 + 0.08, f + 0.03), 0xf4f4f0]);
  det.push([box(0.5, 0.12, 0.02, 0, y0 + 0.08, -f - 0.03), 0xf4f4f0]);
  return { tint, det };
}

function build(kind: VKind): { tint: THREE.BufferGeometry[]; det: THREE.BufferGeometry[] } {
  if (kind === "sedan") {
    const { tint, det } = carParts(
      [[-2.1, 0.3], [2.1, 0.3], [2.14, 0.6], [2.02, 0.8], [1.1, 0.9], [-1.6, 0.94], [-2.08, 0.86]],
      [[1.1, 0.9], [0.42, 1.38], [-0.95, 1.4], [-1.6, 0.94]],
      [[1.14, 0.89], [0.44, 1.33], [-0.97, 1.35], [-1.64, 0.93]],
      4.2, 1.72, 0.31, 2.55, 0.3,
    );
    return { tint, det: paint(det) };
  }
  if (kind === "hatch") {
    const { tint, det } = carParts(
      [[-1.85, 0.3], [1.85, 0.3], [1.9, 0.6], [1.78, 0.8], [0.95, 0.92], [-1.82, 0.96]],
      [[0.95, 0.92], [0.28, 1.45], [-1.62, 1.46], [-1.84, 0.96]],
      [[0.99, 0.91], [0.3, 1.4], [-1.64, 1.41], [-1.88, 0.98]],
      3.7, 1.66, 0.29, 2.4, 0.3,
    );
    return { tint, det: paint(det) };
  }
  if (kind === "suv") {
    const { tint, det } = carParts(
      [[-2.2, 0.38], [2.2, 0.38], [2.24, 0.8], [2.12, 1.02], [1.3, 1.1], [-2.22, 1.12]],
      [[1.3, 1.1], [0.72, 1.76], [-2.08, 1.8], [-2.22, 1.12]],
      [[1.34, 1.09], [0.74, 1.71], [-2.1, 1.74], [-2.26, 1.14]],
      4.4, 1.84, 0.36, 2.7, 0.38,
    );
    // roof rails
    det.push([box(0.05, 0.06, 2.4, 0.7, 1.83, -0.6), TRIM], [box(0.05, 0.06, 2.4, -0.7, 1.83, -0.6), TRIM]);
    return { tint, det: paint(det) };
  }
  if (kind === "scooter") {
    // step-through scooter, rider seated
    const tint = [prof([[-0.85, 0.32], [0.3, 0.3], [0.5, 0.45], [0.72, 1.02], [0.6, 1.08], [0.34, 0.56], [-0.12, 0.52], [-0.3, 0.82], [-0.88, 0.84]], 0.36)];
    const det: [THREE.BufferGeometry, number][] = [
      ...wheel(0.24, 0.11, 0, 0.62, false),
      ...wheel(0.24, 0.11, 0, -0.62, false),
      [box(0.68, 0.05, 0.05, 0, 1.1, 0.64), TRIM],
      [box(0.3, 0.1, 0.6, 0, 0.9, -0.48), 0x1a1a1a],
      [box(0.16, 0.12, 0.05, 0, 0.95, 0.75), LAMP],
      [box(0.14, 0.06, 0.04, 0, 0.8, -0.89), TAIL],
    ];
    return { tint, det: paint(det) };
  }
  if (kind === "person") {
    // shirt / kurta / saree colour is the instance tint; skin and trousers are fixed
    const tint = [box(0.42, 0.62, 0.24, 0, 1.22, 0)];
    const det: [THREE.BufferGeometry, number][] = [
      [box(0.16, 0.85, 0.18, -0.1, 0.45, 0), 0x2d2c33],
      [box(0.16, 0.85, 0.18, 0.1, 0.45, 0), 0x2d2c33],
      [sphere(0.12, 0, 1.68, 0), 0x6b4a35],
      [box(0.1, 0.55, 0.12, -0.26, 1.2, 0), 0x6b4a35],
      [box(0.1, 0.55, 0.12, 0.26, 1.2, 0), 0x6b4a35],
      [sphere(0.115, 0, 1.73, -0.02), 0x161412],
    ];
    return { tint, det: paint(det) };
  }
  if (kind === "auto") {
    // the tub (tinted: yellow in Chennai, green-yellow up north), black canvas canopy
    const tint = [prof([[-1.3, 0.28], [1.1, 0.28], [1.34, 0.46], [1.34, 1.02], [1.06, 1.06], [0.62, 0.64], [-0.5, 0.64], [-0.62, 0.98], [-1.3, 0.98]], 1.3)];
    const det: [THREE.BufferGeometry, number][] = [
      [prof([[1.04, 1.62], [1.0, 1.76], [-1.3, 1.8], [-1.38, 1.62]], 1.36), 0x161616],
      [prof([[-1.38, 0.98], [-1.22, 0.98], [-1.22, 1.64], [-1.38, 1.64]], 1.32), 0x161616],
      [prof([[1.06, 1.06], [1.14, 1.06], [1.06, 1.63], [0.98, 1.63]], 1.1), GLASS],
      // pillars at the front corners
      [box(0.05, 0.6, 0.05, 0.6, 1.34, 1.0), 0x161616],
      [box(0.05, 0.6, 0.05, -0.6, 1.34, 1.0), 0x161616],
      // driver's seat and the passengers' bench, seen through the open sides
      [box(0.5, 0.12, 0.4, 0, 0.82, 0.55), 0x3a2a20],
      [box(1.1, 0.14, 0.5, 0, 0.82, -0.7), 0x3a2a20],
      [box(0.2, 0.12, 0.05, 0, 0.82, 1.36), LAMP],
      ...wheel(0.22, 0.14, 0, 0.98, false),
      ...wheel(0.22, 0.16, 0.56, -0.8),
      ...wheel(0.22, 0.16, -0.56, -0.8),
    ];
    return { tint, det: paint(det) };
  }
  // bus: a city bus with a window band and a white roof
  const tint = [prof([[-5.25, 0.4], [5.25, 0.4], [5.32, 1.0], [5.22, 3.0], [-5.25, 3.06]], 2.5)];
  const det: [THREE.BufferGeometry, number][] = [
    [prof([[-5.0, 1.72], [5.32, 1.72], [5.25, 2.78], [-5.0, 2.78]], 2.53), GLASS],
    [box(2.48, 0.1, 10.3, 0, 3.08, 0), 0xefece4],
    [box(2.52, 0.3, 0.1, 0, 0.6, 5.3), TRIM],
    [box(0.38, 0.14, 0.06, 0.85, 1.05, 5.33), LAMP],
    [box(0.38, 0.14, 0.06, -0.85, 1.05, 5.33), LAMP],
    [box(1.6, 0.22, 0.04, 0, 2.92, 5.24), 0xffb02e],
    ...wheel(0.5, 0.3, 1.1, 3.0),
    ...wheel(0.5, 0.3, -1.1, 3.0),
    ...wheel(0.5, 0.3, 1.1, -2.9),
    ...wheel(0.5, 0.3, -1.1, -2.9),
  ];
  return { tint, det: paint(det) };
}

const geoCache = new Map<VKind, { tint: THREE.BufferGeometry; det: THREE.BufferGeometry; glass: THREE.BufferGeometry | null; chrome: THREE.BufferGeometry | null }>();

// an outdoor sky to reflect in paint and glass (the scene's own environment is a soft studio)
let skyEnv: THREE.Texture | null = null;
export function initVehicleEnv(renderer: THREE.WebGLRenderer) {
  if (skyEnv) return;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0, "#4f7fb8");
  sky.addColorStop(0.7, "#a9c4dc");
  sky.addColorStop(1, "#e9ecea");
  g.fillStyle = sky;
  g.fillRect(0, 0, 512, 128);
  // a few soft clouds
  for (let i = 0; i < 14; i++) {
    g.fillStyle = "rgba(255,255,255,.35)";
    g.beginPath();
    g.ellipse((i * 97) % 512, 40 + ((i * 37) % 60), 40, 9, 0, 0, Math.PI * 2);
    g.fill();
  }
  // buildings on the horizon, then the street
  g.fillStyle = "#b9ab95";
  for (let x = 0; x < 512; x += 18) g.fillRect(x, 110 - ((x * 7) % 23), 16, 30);
  const gr = g.createLinearGradient(0, 128, 0, 256);
  gr.addColorStop(0, "#8f8577");
  gr.addColorStop(1, "#4a4540");
  g.fillStyle = gr;
  g.fillRect(0, 128, 512, 128);
  const sun = g.createRadialGradient(150, 40, 0, 150, 40, 30);
  sun.addColorStop(0, "rgba(255,250,235,1)");
  sun.addColorStop(1, "rgba(255,250,235,0)");
  g.fillStyle = sun;
  g.fillRect(100, 0, 100, 90);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  skyEnv = pm.fromEquirectangular(t).texture;
  pm.dispose();
  t.dispose();
}
function geos(kind: VKind) {
  let g = geoCache.get(kind);
  if (!g) {
    const b = build(kind);
    const glass = b.det.filter((x) => x.userData.glass);
    const chrome = b.det.filter((x) => x.userData.chrome);
    const rest = b.det.filter((x) => !x.userData.glass && !x.userData.chrome);
    g = { tint: mergeGeometries(b.tint), det: mergeGeometries(rest), glass: glass.length ? mergeGeometries(glass) : null, chrome: chrome.length ? mergeGeometries(chrome) : null };
    g.tint.computeBoundingSphere();
    geoCache.set(kind, g);
  }
  return g;
}

export const PALETTE: Record<VKind, number[]> = {
  // Indian roads: lots of white and silver, then grey, red, blue, black
  sedan: [0xf2f2ef, 0xf2f2ef, 0xf2f2ef, 0xc9ccd0, 0xc9ccd0, 0x8d9297, 0x9b2a24, 0x2f4f7a, 0x26282b, 0x6b4a32],
  hatch: [0xf2f2ef, 0xf2f2ef, 0xc9ccd0, 0xb3262a, 0x8d9297, 0x2f4f7a, 0xe2a531, 0xf2f2ef],
  suv: [0xf2f2ef, 0x26282b, 0xc9ccd0, 0x8d9297, 0x6e2423, 0xf2f2ef],
  scooter: [0x1d1f22, 0x3a3d42, 0x8a1f1b, 0x1f3d66, 0xd9d6cf, 0x9aa0a6, 0x2b5e3b],
  auto: [0xf2c418],
  bus: [0xb3322b, 0x2d5aa0, 0xd8a531, 0xe8e2d2],
  // clothes: white shirts, saree colours, kurtas
  person: [0xf1efe9, 0x3b5f9e, 0xc0392b, 0xe67e22, 0x8e44ad, 0x2f8f5b, 0xf1c40f, 0x7f8c8d, 0xd35d8a],
};

// soft contact shadow under each one: grounds moving things that cast no real shadow
let blob: THREE.CanvasTexture | null = null;
function blobTexture() {
  if (blob) return blob;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  gr.addColorStop(0, "rgba(0,0,0,1)");
  gr.addColorStop(0.55, "rgba(0,0,0,.7)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  blob = new THREE.CanvasTexture(c);
  return blob;
}
const FOOT: Record<VKind, [number, number]> = { sedan: [2.3, 4.9], hatch: [2.2, 4.4], suv: [2.4, 5.1], scooter: [0.9, 2.1], auto: [1.8, 3.2], bus: [3.1, 11.6], person: [0.8, 0.8] };

/** An instanced fleet of one kind: n slots, set a matrix (and colour) per slot. */
export function fleet(kind: VKind, n: number, colours: number[] = PALETTE[kind], dynamic = false, ground = true) {
  const g = geos(kind);
  const env = skyEnv ?? undefined;
  const tintM =
    kind === "person"
      ? new THREE.MeshStandardMaterial({ roughness: 0.9 })
      : new THREE.MeshPhysicalMaterial({ roughness: kind === "auto" || kind === "bus" ? 0.45 : 0.32, metalness: kind === "auto" || kind === "bus" ? 0.1 : 0.45, clearcoat: kind === "auto" ? 0.4 : 1, clearcoatRoughness: 0.06, envMap: env, envMapIntensity: 1.1 });
  const detM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, envMap: env, envMapIntensity: 0.6 });
  const a = new THREE.InstancedMesh(g.tint, tintM, Math.max(1, n));
  const b = new THREE.InstancedMesh(g.det, detM, Math.max(1, n));
  const extra: THREE.InstancedMesh[] = [];
  if (g.glass) extra.push(new THREE.InstancedMesh(g.glass, new THREE.MeshPhysicalMaterial({ color: 0x0f1418, roughness: 0.04, metalness: 0.2, clearcoat: 1, envMap: env, envMapIntensity: 1.6, reflectivity: 0.9 }), Math.max(1, n)));
  if (g.chrome) extra.push(new THREE.InstancedMesh(g.chrome, new THREE.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.18, metalness: 1, envMap: env, envMapIntensity: 1.3 }), Math.max(1, n)));
  a.count = b.count = n;
  for (const e of extra) {
    e.count = n;
    if (dynamic) {
      e.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      e.frustumCulled = false;
    } else e.castShadow = true;
  }
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) a.setColorAt(i, c.set(colours[i % colours.length]));
  if (dynamic) {
    a.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    b.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    a.frustumCulled = b.frustumCulled = false;
  } else a.castShadow = b.castShadow = true;
  const [fw, fl] = FOOT[kind];
  const sg = new THREE.PlaneGeometry(fw, fl);
  sg.rotateX(-Math.PI / 2);
  sg.translate(0, 0.035, 0);
  const sh = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x000000, transparent: true, opacity: kind === "person" ? 0.35 : 0.5, depthWrite: false }), Math.max(1, n));
  sh.count = n;
  sh.renderOrder = 1;
  sh.visible = ground;
  if (dynamic) {
    sh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    sh.frustumCulled = false;
  }
  const group = new THREE.Group();
  group.add(sh, a, b, ...extra);
  return {
    group,
    set(i: number, m: THREE.Matrix4, colour?: number) {
      a.setMatrixAt(i, m);
      b.setMatrixAt(i, m);
      sh.setMatrixAt(i, m);
      for (const e of extra) e.setMatrixAt(i, m);
      if (colour !== undefined) a.setColorAt(i, c.set(colour));
    },
    commit() {
      a.instanceMatrix.needsUpdate = b.instanceMatrix.needsUpdate = sh.instanceMatrix.needsUpdate = true;
      for (const e of extra) e.instanceMatrix.needsUpdate = true;
      if (a.instanceColor) a.instanceColor.needsUpdate = true;
      a.computeBoundingSphere();
      b.computeBoundingSphere();
    },
  };
}
