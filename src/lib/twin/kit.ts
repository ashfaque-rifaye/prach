import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

/**
 * Shared three.js kit for the Prach twins. Units are metres. +X runs along the
 * road, +Z points from the road into the plot (front setback is the strip
 * nearest the road), +Y is up.
 */

export const FLOOR_H = 3;
export const PLINTH = 0.45;
export const WALL = 0.22;

export const C = {
  concrete: 0xebe3d8,
  concreteDark: 0xcfc4b6,
  floorWood: 0xb98a5e,
  floorTile: 0xd9d2c7,
  ground: 0x1a1d2e,
  plot: 0x1a1e33,
  road: 0x14151f,
  cyan: 0x45e0ea,
  rose: 0xff5c84,
  amber: 0xffc76b,
  mint: 0x3df0b2,
  window: 0xffe2a8,
  shutter: 0x6d7894,
};

export interface HouseSpec {
  width: number; // along road
  depth: number; // into plot
  sanctionedFloors: number;
  builtFloors: number;
  shop: boolean;
  terrace: "none" | "room" | "partial";
  tank?: boolean;
  seed?: number;
}

export interface PlotSpec {
  plotWidth: number;
  plotDepth: number;
  reqFront: number;
  reqRear: number;
  reqSide1: number;
  reqSide2: number;
  builtFront: number;
  builtRear: number;
  builtSide1: number;
  builtSide2: number;
  sanctionedHeight: number;
}

export function createRenderer(canvas: HTMLCanvasElement, opts: { alpha?: boolean } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: opts.alpha ?? true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

export function createScene(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x2a1a33, 0.55);
  scene.add(hemi);
  // Warm late-afternoon sun from the road side.
  const sun = new THREE.DirectionalLight(0xffe1b8, 2.6);
  sun.position.set(-30, 48, -22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 60;
  sun.shadow.camera.bottom = -60;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8c6cff, 0.7);
  rim.position.set(30, 20, 40);
  scene.add(rim);
  return { scene, sun };
}

const matCache = new Map<string, THREE.Material>();
function mat(key: string, make: () => THREE.Material) {
  let m = matCache.get(key);
  if (!m) {
    m = make();
    matCache.set(key, m);
  }
  return m;
}

export const M = {
  concrete: () => mat("concrete", () => new THREE.MeshStandardMaterial({ color: C.concrete, roughness: 0.85, metalness: 0 })),
  concreteDark: () => mat("concreteDark", () => new THREE.MeshStandardMaterial({ color: C.concreteDark, roughness: 0.9 })),
  floor: (variant: number) =>
    mat(`floor${variant % 3}`, () => new THREE.MeshStandardMaterial({ color: [C.floorWood, C.floorTile, 0xa98063][variant % 3], roughness: 0.6 })),
  window: () => mat("window", () => new THREE.MeshStandardMaterial({ color: C.window, emissive: C.window, emissiveIntensity: 0.55, roughness: 0.3 })),
  glass: () =>
    mat("glass", () => new THREE.MeshPhysicalMaterial({ color: 0xbfe9ff, roughness: 0.05, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.55 })),
  shutter: () => mat("shutter", () => new THREE.MeshStandardMaterial({ color: C.shutter, roughness: 0.5, metalness: 0.4 })),
  furniture: () => mat("furniture", () => new THREE.MeshStandardMaterial({ color: 0xf4efe8, roughness: 0.7 })),
  bed: () => mat("bed", () => new THREE.MeshStandardMaterial({ color: 0xfaf6ef, roughness: 0.8 })),
  tank: () => mat("tank", () => new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 })),
  tree: () => mat("tree", () => new THREE.MeshStandardMaterial({ color: 0x2f8f6a, roughness: 0.9 })),
  trunk: () => mat("trunk", () => new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 })),
};

/** A rose glow material, one per house so each can pulse on its own. */
export function deviationMaterial() {
  return new THREE.MeshStandardMaterial({ color: C.rose, emissive: C.rose, emissiveIntensity: 0.0, roughness: 0.6, transparent: true, opacity: 1 });
}

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

let signCache: THREE.CanvasTexture | null = null;
function signTexture() {
  if (signCache) return signCache;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = "#e2463f";
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = "#fff";
  g.font = "bold 46px sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("SRI GANESH STORES", 256, 50);
  signCache = new THREE.CanvasTexture(c);
  signCache.colorSpace = THREE.SRGBColorSpace;
  return signCache;
}

export interface HouseHandles {
  group: THREE.Group;
  floors: THREE.Group[]; // index 0 = ground
  extraMats: THREE.MeshStandardMaterial[]; // floors beyond sanction
  roofs: THREE.Object3D[]; // ceiling slabs of the top floor, hidden in roof-off mode
  terrace?: THREE.Object3D;
  shopFront?: THREE.Object3D;
  height: number;
}

/**
 * A small Indian residential building: hollow walls per floor so it reads as
 * a cutaway from above, slab bands, window strips on the road face, optional
 * ground-floor shop, parapet, water tank and terrace room.
 */
export function buildHouse(spec: HouseSpec): HouseHandles {
  const group = new THREE.Group();
  const { width: w, depth: d } = spec;
  const floors: THREE.Group[] = [];
  const extraMats: THREE.MeshStandardMaterial[] = [];
  const roofs: THREE.Object3D[] = [];
  const rnd = mulberry(spec.seed ?? 7);

  group.add(box(w + 0.3, PLINTH, d + 0.3, M.concreteDark(), 0, 0, d / 2));

  for (let i = 0; i < spec.builtFloors; i++) {
    const f = new THREE.Group();
    const y = PLINTH + i * FLOOR_H;
    const extra = i >= spec.sanctionedFloors;
    const wallMat: THREE.Material = extra ? deviationMaterial() : M.concrete();
    if (extra) extraMats.push(wallMat as THREE.MeshStandardMaterial);
    const h = FLOOR_H - 0.22;
    // floor finish
    const finish = box(w - WALL * 2, 0.04, d - WALL * 2, M.floor(i + (spec.seed ?? 0)), 0, y, d / 2, false);
    f.add(finish);
    // outer walls (front face at z=0 has window openings via strips)
    f.add(box(w, h, WALL, wallMat, 0, y, WALL / 2)); // front
    f.add(box(w, h, WALL, wallMat, 0, y, d - WALL / 2)); // back
    f.add(box(WALL, h, d, wallMat, -w / 2 + WALL / 2, y, d / 2)); // left
    f.add(box(WALL, h, d, wallMat, w / 2 - WALL / 2, y, d / 2)); // right
    // interior partitions: a rough 2BHK split
    const split = d * (0.42 + rnd() * 0.12);
    f.add(box(w - WALL * 2, h * 0.92, 0.12, M.concrete(), 0, y, split));
    f.add(box(0.12, h * 0.92, d - split - WALL, M.concrete(), -w * 0.08, y, split + (d - split) / 2));
    // furniture blocks so the cutaway reads as rooms
    f.add(box(1.9, 0.5, 2.1, M.bed(), -w / 2 + 1.5, y, d - 1.6));
    f.add(box(1.6, 0.45, 2.0, M.bed(), w / 2 - 1.4, y, d - 1.5));
    f.add(box(2.2, 0.8, 0.9, M.furniture(), 0.2, y, split * 0.55));
    // ceiling slab
    const slab = box(w + 0.2, 0.22, d + 0.2, extra ? wallMat : M.concreteDark(), 0, y + h, d / 2);
    f.add(slab);
    if (i === spec.builtFloors - 1) roofs.push(slab);
    // windows on the road face
    if (i === 0 && spec.shop) {
      const shutter = box(w - 1.2, 2.4, 0.08, M.shutter(), 0, y + 0.05, -0.05);
      f.add(shutter);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.6, 0.55), new THREE.MeshBasicMaterial({ map: signTexture() }));
      sign.position.set(0, y + 2.6, -0.11);
      sign.rotation.y = Math.PI;
      f.add(sign);
      group.userData.shop = shutter;
    } else {
      const n = Math.max(2, Math.floor(w / 2.6));
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + (k + 0.5) * (w / n);
        f.add(box(1.1, 1.25, 0.06, M.window(), x, y + 0.95, -0.03, false));
      }
    }
    floors.push(f);
    group.add(f);
  }

  const height = PLINTH + spec.builtFloors * FLOOR_H;
  // parapet
  const pm = M.concreteDark();
  group.add(box(w, 1.0, 0.15, pm, 0, height, 0.08));
  group.add(box(w, 1.0, 0.15, pm, 0, height, d - 0.08));
  group.add(box(0.15, 1.0, d, pm, -w / 2 + 0.08, height, d / 2));
  group.add(box(0.15, 1.0, d, pm, w / 2 - 0.08, height, d / 2));

  let terrace: THREE.Object3D | undefined;
  if (spec.terrace !== "none") {
    const tw = spec.terrace === "partial" ? w * 0.7 : 3.2;
    const td = spec.terrace === "partial" ? d * 0.5 : 3.4;
    terrace = box(tw, 2.6, td, M.concrete(), w / 2 - tw / 2 - 0.3, height, d - td / 2 - 0.4);
    group.add(terrace);
  }
  if (spec.tank !== false) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 20), M.tank());
    tank.position.set(-w / 2 + 1.2, height + 0.6 + (spec.terrace !== "none" ? 0 : 0), d - 1.3);
    tank.castShadow = true;
    group.add(tank);
  }
  return { group, floors, extraMats, roofs, terrace, shopFront: group.userData.shop, height };
}

/** Sanctioned envelope as cyan glass with bright edges. */
export function buildEnvelope(width: number, depth: number, height: number) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(width, height, depth);
  const fill = new THREE.Mesh(
    geo,
    new THREE.MeshPhysicalMaterial({ color: C.cyan, transparent: true, opacity: 0.08, roughness: 0.1, transmission: 0.2, depthWrite: false, side: THREE.DoubleSide }),
  );
  fill.position.set(0, height / 2, depth / 2);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.95 }));
  edges.position.copy(fill.position);
  g.add(fill, edges);
  return g;
}

/**
 * The part of a building that stands inside a required open space: a glowing
 * rose slice drawn through the walls (it sits inside the footprint, so a ground
 * patch would be hidden under the building).
 */
export function roseSlice(w: number, h: number, d: number) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(w + 0.12, h, d + 0.06);
  const fill = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: C.rose, emissive: C.rose, emissiveIntensity: 0.9, transparent: true, opacity: 0.5, depthWrite: false, depthTest: true }),
  );
  fill.renderOrder = 5;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xffb3c6 }));
  fill.position.y = edges.position.y = h / 2;
  g.add(fill, edges);
  g.userData.fill = fill;
  return g;
}

export function groundPatch(w: number, d: number, color: number, opacity = 1, y = 0.01) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.95, depthWrite: opacity >= 1 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  return m;
}

export function dashedRect(w: number, d: number, color: number, y = 0.04) {
  const pts = [
    new THREE.Vector3(-w / 2, y, 0),
    new THREE.Vector3(w / 2, y, 0),
    new THREE.Vector3(w / 2, y, d),
    new THREE.Vector3(-w / 2, y, d),
    new THREE.Vector3(-w / 2, y, 0),
  ];
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color, dashSize: 0.6, gapSize: 0.35 }));
  line.computeLineDistances();
  return line;
}

export function tree(x: number, z: number, s = 1) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.16 * s, 1.6 * s, 8), M.trunk());
  t.position.y = 0.8 * s;
  const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3 * s, 1), M.tree());
  c.position.y = 2.3 * s;
  c.castShadow = t.castShadow = true;
  g.add(t, c);
  g.position.set(x, 0, z);
  return g;
}

export function car(color: number) {
  const g = new THREE.Group();
  const body = box(3.8, 0.75, 1.7, new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 }), 0, 0.25, 0);
  const cab = box(2.0, 0.6, 1.5, M.glass(), -0.2, 1.0, 0);
  g.add(body, cab);
  return g;
}

/** Smoothly glides a camera and its look-at target toward a goal each frame. */
export class CameraGlide {
  pos = new THREE.Vector3();
  look = new THREE.Vector3();
  goalPos = new THREE.Vector3();
  goalLook = new THREE.Vector3();
  active = false;
  constructor(public camera: THREE.PerspectiveCamera, public target: THREE.Vector3) {
    this.pos.copy(camera.position);
    this.look.copy(target);
  }
  to(pos: THREE.Vector3, look: THREE.Vector3) {
    this.goalPos.copy(pos);
    this.goalLook.copy(look);
    this.active = true;
  }
  tick(dt: number) {
    if (!this.active) return false;
    const k = 1 - Math.pow(0.0016, dt);
    this.camera.position.lerp(this.goalPos, k);
    this.target.lerp(this.goalLook, k);
    this.camera.lookAt(this.target);
    if (this.camera.position.distanceTo(this.goalPos) < 0.05 && this.target.distanceTo(this.goalLook) < 0.05) this.active = false;
    return true;
  }
}

export function disposeScene(scene: THREE.Scene) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
  });
}

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Screen-space box of an object for the given camera and canvas size. */
export function screenBox(obj: THREE.Object3D, camera: THREE.Camera, w: number, h: number) {
  const b = new THREE.Box3().setFromObject(obj);
  const xs: number[] = [];
  const ys: number[] = [];
  for (const x of [b.min.x, b.max.x])
    for (const y of [b.min.y, b.max.y])
      for (const z of [b.min.z, b.max.z]) {
        const v = new THREE.Vector3(x, y, z).project(camera);
        xs.push(((v.x + 1) / 2) * w);
        ys.push(((1 - v.y) / 2) * h);
      }
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
