import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/addons/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { Feasibility, Proposal } from "@/lib/site/feasibility";
import type { LatLng } from "@/lib/site/geo";
import { buildingHeight, roadWidth, type OsmData } from "@/lib/site/osm";
import { latLngToUV, uvToLatLng, type FrameMeasure } from "@/lib/project/frame";
import { regionOf } from "./twinRegion";
import { initVehicleEnv } from "./twinVehicles";
import { TwinTracer, traceSupported } from "./twinTrace";
import { buildingDepth, buildingDetails, movingTraffic, parapets, shopsAndBillboards, streetLife, streetLights, type RoadSeg } from "./twinStreet";
import { alignToPhoto, asphaltTexture, shoulderTexture, terraceMaterial, facadeMaterial, looksLikeTrees, loadSatellite, photoGeometry, photoGround, photoWallMaterial, realSky, roofMaterial, type Satellite } from "./twinPhoto";
import type { Floor, Plan, Room, RoomKind, Seg } from "@/lib/project/plan";
import { sunPosition } from "@/lib/project/sun";

/**
 * The project twin: the proposed building on its real plot, inside a 100 m
 * model of the street. Roof off, floor by floor, like an architect's model.
 *
 * World frame (metres): the plot is centred on the origin, -Z points to the
 * road, +X is the plot's left boundary as seen from the road, +Y is up.
 */

export const PLINTH = 0.45;
export const STILT_H = 2.4;
const SLAB = 0.15;
const WALL_EXT = 0.2;
const WALL_INT = 0.1;

const COL = {
  bg: 0xe9dfd0,
  ground: 0xd5c7af,
  plot: 0xe2cfb2,
  road: 0x9f9483,
  roadEdge: 0xd8c8ae,
  capN: 0xe2d6c3,
  sideN: 0xcfbb9f,
  green: 0xc2d4a4,
  water: 0xb3cfdc,
  crown: 0x8fb174,
  crown2: 0x7aa363,
  trunk: 0x8a6a4f,
  wall: 0xfbf3e6,
  wallEdge: 0xe6d6bd,
  slab: 0xf0e5d2,
  accent: 0xe0734a,
  pass: 0x2f9e6f,
  fail: 0xe0445a,
  review: 0xe3a32b,
  glass: 0xa9d2e6,
  envelope: 0x2f9e6f,
};

const FLOOR_COL: Record<RoomKind, number> = {
  living: 0xdcc6a6,
  dining: 0xdcc6a6,
  kitchen: 0xe8e4dc,
  bedroom: 0xc99a6b,
  toilet: 0xd3e0e4,
  stair: 0xd8d0c2,
  passage: 0xe4dccd,
  foyer: 0xe4dccd,
  parking: 0xcbc6bd,
  courtyard: 0xc9bc9f,
  utility: 0xdcd7cf,
  pooja: 0xead5a6,
  shop: 0xd9cfbf,
  terrace: 0xe3dbcd,
};

const matCache = new Map<string, THREE.MeshStandardMaterial>();
const PHOTO_RIM = new THREE.LineBasicMaterial({ color: 0xfbf6ec, transparent: true, opacity: 0.75 });
function mat(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = `${color}-${JSON.stringify(opts)}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });
    matCache.set(key, m);
  }
  return m;
}

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  return mesh;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Pin {
  id: string;
  n: number;
  status: "pass" | "fail" | "review";
  title: string;
  /** Building metres (x from left wall, y from front wall) or plot metres when `plot` is set. */
  x: number;
  y: number;
  floor: number; // -1 = site level
  /** Optional short reading ("75% · max 50%"): the pin becomes a labelled callout with a leader line. */
  label?: string;
  /** Leader length in px for a labelled callout. */
  lead?: number;
  plot?: boolean;
}

export type ViewName = "aerial" | "top" | "front" | "rear" | "left" | "right" | "street" | "context" | "hero" | "survey";

export interface HoverInfo {
  room: Room;
  floor: Floor;
  screen: { x: number; y: number };
}

interface FloorParts {
  floor: Floor;
  group: THREE.Group;
  structure: THREE.Group;
  walls: THREE.Group;
  interior: THREE.Group;
  hits: THREE.Mesh[];
  labels: CSS2DObject[];
  base: number;
  height: number;
}

export class TwinScene {
  renderer: THREE.WebGLRenderer;
  labels: CSS2DRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sun: THREE.DirectionalLight;
  private world = new THREE.Group();
  private plotG = new THREE.Group();
  private house = new THREE.Group();
  private overlay = new THREE.Group();
  private pinG = new THREE.Group();
  private existing: THREE.Object3D[] = [];
  private floors: FloorParts[] = [];
  private plinth: THREE.Object3D | null = null;
  private scaffold = new THREE.Group();
  private beacon: THREE.Group | null = null;
  private W = 10;
  private D = 20;
  private origin = { u: 0, v: 0 };
  private measure: FrameMeasure | null = null;
  private raf = 0;
  private ro: ResizeObserver;
  private ray = new THREE.Raycaster();
  private mouse = new THREE.Vector2(-9, -9);
  private hovered: THREE.Mesh | null = null;
  private glide: { from: THREE.Vector3; to: THREE.Vector3; lf: THREE.Vector3; lt: THREE.Vector3; t0: number; dur: number } | null = null;
  private focus: number | "all" = "all";
  private cut = 1;
  private neighbours: { mesh: THREE.Mesh; h: number; clay?: THREE.Material | THREE.Material[]; ring?: THREE.Vector3[] }[] = [];
  /** world shift that puts the OSM outlines on the photo (Real look only) */
  private photoShift = new THREE.Vector3();
  private aligned = false;
  private roadMesh: THREE.Mesh | null = null;
  private shoulderMesh: THREE.Mesh | null = null;
  private tanks: THREE.Group | null = null;
  private life: THREE.Group | null = null;
  private hemi!: THREE.HemisphereLight;
  private hemiBase = 0.62;
  private roadSegs: RoadSeg[] = [];
  private patternBlds: { ring: THREE.Vector3[]; h: number }[] = [];
  private traffic: ((dt: number) => void) | null = null;
  private trafficT = 0;
  private night: ((k: number) => void) | null = null;
  private edgeLine: THREE.LineSegments | null = null;
  /** "pattern": the street is drawn from the plot pattern (OSM too coarse here). */
  private street: "osm" | "pattern" = "osm";
  private roadW = 7.2;
  private layer: "clay" | "heights" | "figure" | "photo" = "clay";
  /** Real look: the flat ground, roads and greens it hides once the photo ground is in. */
  private flatOnly: THREE.Object3D[] = [];
  private photoG: THREE.Mesh | null = null;
  private sat: Satellite | null = null;
  private ctxId = 0;
  private showLabels = true;
  private at: LatLng | null = null;
  private bearing = 0;
  private hour = 15;
  private composer: EffectComposer | null = null;
  private frameN = 0;
  /** Live path tracing when the camera rests in the photo layer (WebGPU only). */
  // Off for scripted film captures (localStorage prach-no-trace=1).
  traceEnabled = typeof localStorage === "undefined" || localStorage.getItem("prach-no-trace") !== "1";
  private trace: TwinTracer | null = null;
  private tracing = false;
  private dragging = false;
  private camKey = "";
  /** Last time the camera moved: frames drawn while it moves skip the costly AO pass. */
  private lastCamMove = 0;
  private wasFast = false;
  private stillSince = 0;
  private sky: THREE.Texture | null = null;
  private lastCam = new THREE.Matrix4();
  onHover: (h: HoverInfo | null) => void = () => {};
  onPick: (h: { room: Room; floor: Floor } | null) => void = () => {};

  constructor(
    private canvas: HTMLCanvasElement,
    private labelLayer: HTMLElement,
  ) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    // Supersample: at least 1.5x pixels even on standard screens, so edges and text stay crisp.
    r.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio)));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.94;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    // PCFSoft is gone in this three.js (it fell back with a warning). Shadows are redrawn only
    // when the scene or the sun changes, not on every camera move.
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    this.renderer = r;
    this.labels = new CSS2DRenderer({ element: labelLayer });

    this.scene.background = new THREE.Color(COL.bg);
    this.scene.fog = new THREE.Fog(COL.bg, 140, 260);
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    initVehicleEnv(r);
    pm.dispose();
    this.hemi = new THREE.HemisphereLight(0xf7efe2, 0xa8977d, 0.62);
    this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.3);
    sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096);
    const sc = sun.shadow.camera;
    sc.left = sc.bottom = -100;
    sc.right = sc.top = 100;
    sc.near = 1;
    sc.far = 400;
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.02;
    this.sun = sun;
    this.scene.add(sun, sun.target);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 1200);
    this.camera.position.set(30, 40, -50);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 320;
    this.controls.addEventListener("end", () => (this.dragging = false));
    this.controls.addEventListener("start", () => {
      this.dragging = true;
      this.stopTrace();
      this.glide = null;
      this.spin = null;
      this.invalidate();
      if (this.camera.fov !== 38) {
        this.camera.fov = 38;
        this.camera.updateProjectionMatrix();
      }
    });

    this.scene.add(this.world, this.plotG, this.house, this.overlay, this.pinG, this.scaffold);

    // Soft contact shadows in every corner (ambient occlusion): reads like a physical model.
    try {
      const comp = new EffectComposer(r);
      comp.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio)));
      comp.addPass(new RenderPass(this.scene, this.camera));
      const ao = new GTAOPass(this.scene, this.camera, 800, 600);
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.1, samples: 12 });
      ao.blendIntensity = 0.85;
      comp.addPass(ao);
      comp.addPass(new OutputPass());
      this.composer = comp;
    } catch {
      this.composer = null;
    }
    // warm sky gradient
    const sky = document.createElement("canvas");
    sky.width = 4;
    sky.height = 256;
    const sg = sky.getContext("2d")!;
    const grad = sg.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#d9c4a6");
    grad.addColorStop(0.55, "#e6d9c6");
    grad.addColorStop(1, "#e8ddcc");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 4, 256);
    const skyTex = new THREE.CanvasTexture(sky);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.sky = skyTex;
    this.scene.background = skyTex;
    this.scene.fog = new THREE.Fog(0xe4d8c6, 190, 380);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerleave", this.onLeave);
    canvas.addEventListener("click", this.onClick);
    this.controls.addEventListener("change", () => {
      this.lastCamMove = performance.now();
      this.invalidate();
    });
    // Any public change to the scene (set*, show*, clear*, view, flyIn, dive, stills) asks for a
    // fresh frame and fresh shadows. Without this the loop drew at full quality 60 times a second
    // even when nothing moved, which starved the page and made the panels feel laggy.
    for (const k of Object.getOwnPropertyNames(TwinScene.prototype)) {
      if (!/^(set|show|clear|view$|flyIn$|dive$|stills$)/.test(k) || /^(setHovered|setPaused|setShift)$/.test(k)) continue;
      const self = this as unknown as Record<string, (...a: unknown[]) => unknown>;
      const f = self[k];
      if (typeof f !== "function") continue;
      self[k] = (...a: unknown[]) => {
        const out = f.apply(this, a);
        this.invalidate(true);
        return out;
      };
    }
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      this.tick();
    };
    loop();
  }

  /** Frames still to draw. Rendering is on demand: camera moves, glides, hovers and scene changes. */
  private dirty = 3;
  private paused = false;
  invalidate(scene = false) {
    this.dirty = Math.max(this.dirty, 2);
    if (scene) {
      this.renderer.shadowMap.needsUpdate = true;
      this.stopTrace();
    }
  }
  /** Hide the path-traced picture and go back to drawing live. */
  stopTrace() {
    this.stillSince = performance.now();
    if (this.trace?.on) this.invalidate();
    this.trace?.stop();
  }
  /** Start path tracing once the camera has rested a moment in the photo layer. */
  private maybeTrace() {
    // Only where the visitor drives the camera (the project steps), never the homepage film.
    if (!this.traceEnabled || !this.controls.enabled || this.focus !== "all" || this.outlooking || this.layer !== "photo" || !this.life?.visible || this.glide || this.dragging || this.trace?.failed || !traceSupported()) {
      this.stillSince = performance.now();
      return;
    }
    const p = this.camera.position,
      t = this.controls.target;
    const key = [p.x, p.y, p.z, t.x, t.y, t.z].map((v) => v.toFixed(3)).join();
    const now = performance.now();
    if (key !== this.camKey) {
      this.camKey = key;
      this.stillSince = now;
      return;
    }
    if (this.tracing || now - this.stillSince < 900) return;
    this.tracing = true;
    this.trace ??= new TwinTracer(this.canvas.parentElement ?? this.canvas, this.canvas);
    const night = this.sun.intensity < 0.5;
    // Real daylight: the sun gives several times the light of the whole sky; an even split looks overcast.
    const sky = night ? { top: 0x16203a, bottom: 0x3b3430, intensity: 0.35 } : { top: 0x6f9ccc, bottom: 0xd9d6cc, intensity: 0.38 };
    void this.trace.start(this.scene, this.camera, sky).finally(() => {
      this.tracing = false;
    });
  }
  /** Stop drawing while the canvas is hidden behind another step (keeps the WebGL scene alive). */
  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.stopTrace();
    if (!p) {
      this.resize();
      this.invalidate(true);
    }
  }

  // ── frame helpers ──
  /** Plot metres → world. */
  P(u: number, v: number, y = 0) {
    return new THREE.Vector3(this.W / 2 - u, y, v - this.D / 2);
  }
  /** Building metres → world. */
  B(x: number, y: number, h = 0) {
    return this.P(this.origin.u + x, this.origin.v + y, h);
  }

  private shiftX = 0;
  /** Move the picture sideways (fraction of width) without moving the camera, e.g. to clear a text panel. */
  setShift(x: number) {
    this.shiftX = x;
    this.resize();
  }

  private resize() {
    this.stopTrace();
    this.invalidate();
    const el = this.canvas.parentElement ?? this.canvas;
    const w = el.clientWidth || 800,
      h = el.clientHeight || 600;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    if (this.shiftX) this.camera.setViewOffset(w, h, -this.shiftX * w, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private onMove = (e: PointerEvent) => {
    const r = this.canvas.getBoundingClientRect();
    this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.hoverAt(e.clientX - r.left, e.clientY - r.top);
  };
  private onLeave = () => {
    this.mouse.set(-9, -9);
    this.setHovered(null);
    this.onHover(null);
  };
  private onClick = () => {
    if (this.hovered) {
      const { room, floor } = this.hovered.userData as { room: Room; floor: Floor };
      this.onPick({ room, floor });
    }
  };

  private activeHits() {
    return this.floors.filter((f) => f.group.visible && (this.focus === "all" ? true : f.floor.level === this.focus)).flatMap((f) => f.hits);
  }

  private hoverAt(sx: number, sy: number) {
    this.ray.setFromCamera(this.mouse, this.camera);
    const hits = this.focus === "all" ? [] : this.ray.intersectObjects(this.activeHits(), false);
    const m = (hits[0]?.object as THREE.Mesh) ?? null;
    this.setHovered(m);
    if (m) {
      const { room, floor } = m.userData as { room: Room; floor: Floor };
      this.onHover({ room, floor, screen: { x: sx, y: sy } });
    } else this.onHover(null);
  }

  private setHovered(m: THREE.Mesh | null) {
    if (this.hovered === m) return;
    if (m) this.stopTrace(); // the highlight lives in the live view
    this.invalidate();
    if (this.hovered) {
      const mm = this.hovered.material as THREE.MeshBasicMaterial;
      mm.opacity = 0;
    }
    this.hovered = m;
    if (m) {
      const mm = m.material as THREE.MeshBasicMaterial;
      mm.opacity = 0.28;
    }
    this.canvas.style.cursor = m ? "pointer" : "";
  }

  private tick() {
    if (this.paused) return;
    // While the path tracer refines a still picture, the street holds its breath.
    if (this.trace?.on) {
      this.trace.frame();
      return;
    }
    this.maybeTrace();
    if (this.traffic && this.layer === "photo" && this.life?.visible && this.frameN % 3 === 0) {
      const now = performance.now();
      const dt = this.trafficT ? Math.min(0.2, (now - this.trafficT) / 1000) : 0;
      this.trafficT = now;
      this.traffic(dt);
      this.dirty = Math.max(this.dirty, 1);
    } else if (this.layer !== "photo") this.trafficT = 0;
    // The camera has settled since the last (quick) frame: draw one full-quality frame.
    if (this.wasFast && !this.glide && !this.dragging && performance.now() - this.lastCamMove >= 160) this.dirty = Math.max(this.dirty, 1);
    if (this.spin) this.stepSpin();
    const moving = !!this.glide || !!this.spin || this.dirty > 0;
    // Rule pins pulse; that alone needs only a light refresh (about 20 fps), not 60.
    const pulsing = this.pinG.children.length > 0 && this.frameN % 3 === 0;
    this.frameN++;
    if (!moving && !pulsing) {
      if (this.frameN % 30 === 0) this.declutter();
      return;
    }
    if (this.dirty > 0) this.dirty--;
    if (this.glide) {
      const g = this.glide;
      const t = Math.min(1, (performance.now() - g.t0) / 1000 / g.dur);
      const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(g.from, g.to, k);
      this.controls.target.lerpVectors(g.lf, g.lt, k);
      if (t >= 1) {
        this.glide = null;
        this.dirty = Math.max(this.dirty, 2);
      }
    }
    // Damping keeps the camera easing after a drag; keep drawing while it does.
    if (this.controls.update()) this.dirty = Math.max(this.dirty, 1);
    // pulse pins
    const t = performance.now() / 1000;
    this.pinG.children.forEach((c, i) => {
      const s = 1 + 0.12 * Math.sin(t * 3 + i);
      c.scale.setScalar(s);
    });
    // While the camera moves, draw without ambient occlusion (about 3x cheaper on the GPU), so
    // orbiting holds 60 fps; the full-quality frame follows the moment the camera settles.
    const fast = !!this.glide || this.dragging || performance.now() - this.lastCamMove < 160;
    if (this.wasFast && !fast) this.dirty = Math.max(this.dirty, 1);
    this.wasFast = fast;
    if (this.composer && this.layer !== "figure" && !fast) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
    // Re-check label overlaps when the camera moves (and every ~half second anyway).
    const moved = !this.lastCam.equals(this.camera.matrixWorld);
    if (moved) this.lastCam.copy(this.camera.matrixWorld);
    if ((moved && this.frameN % 4 === 0) || this.frameN % 30 === 0) this.declutter();
  }

  /** Never let tags pile up: rule pins first, then bigger rooms; anything that would overlap fades out. */
  private declutter() {
    const host = this.labelLayer.getBoundingClientRect();
    const items: { el: HTMLElement; pri: number }[] = [];
    this.labelLayer.querySelectorAll<HTMLElement>(".twin-pin, .twin-room, .twin-tag").forEach((el) => {
      if (el.style.display === "none") return;
      const pri = el.classList.contains("twin-pin") ? (el.classList.contains("twin-pin-fail") ? 3000 : 2500) : el.classList.contains("twin-tag-plot") ? 2800 : el.classList.contains("twin-tag") ? 2000 : Number(el.dataset.area ?? 0);
      items.push({ el, pri });
    });
    items.sort((a, b) => b.pri - a.pri);
    // Text panels over the 3D (captions, cards, toolbars) are occupied space: tags never cover words.
    const taken: DOMRect[] = [];
    document.querySelectorAll<HTMLElement>("[data-occlude]").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) taken.push(r);
    });
    for (const { el } of items) {
      // Room callouts are a zero-size anchor; the visible text sits in the first child.
      const r = ((el.classList.contains("twin-room") || el.classList.contains("twin-pin-lab")) && el.firstElementChild ? (el.querySelector(".pl-card") ?? el.firstElementChild) : el).getBoundingClientRect();
      if (r.width === 0) continue;
      const off = r.right < host.left || r.left > host.right || r.bottom < host.top || r.top > host.bottom;
      const hit = taken.some((t) => r.left < t.right + 3 && r.right > t.left - 3 && r.top < t.bottom + 2 && r.bottom > t.top - 2);
      el.classList.toggle("twin-hide", hit || off);
      if (!hit && !off) taken.push(r);
    }
  }

  // ── context: the street around the plot ──
  setContext(measure: FrameMeasure, osm: OsmData, proposal: Proposal, at: LatLng, opts: { street?: "osm" | "pattern"; roadW?: number; frontSetback?: number } = {}) {
    this.street = opts.street ?? "osm";
    this.roadW = opts.roadW ?? proposal.roadWidthM ?? 7.2;
    this.measure = measure;
    this.at = at;
    this.bearing = measure.bearing;
    this.W = proposal.plotWidthM;
    this.D = proposal.plotDepthM;
    this.clearGroup(this.world);
    this.clearGroup(this.plotG);
    this.existing = [];
    this.neighbours = [];
    this.flatOnly = [];
    this.photoG = null;
    this.sat = null;
    this.photoShift.set(0, 0, 0);
    this.aligned = false;
    this.roadMesh = null;
    this.shoulderMesh = null;
    this.tanks = null;
    this.life = null;
    this.roadSegs = [];
    this.patternBlds = [];
    this.traffic = null;
    this.night = null;
    this.edgeLine = null;
    this.ctxId++;
    const uv = (p: LatLng) => {
      const q = latLngToUV(measure, p);
      // rescale from the framed plot (irregular) to the proposal's rectangle
      return { u: q.u, v: q.v };
    };

    // ground
    const g = new THREE.Mesh(new THREE.CircleGeometry(190, 72), mat(COL.ground, { roughness: 1 }));
    g.rotation.x = -Math.PI / 2;
    g.receiveShadow = true;
    this.world.add(g);
    this.flatOnly.push(g);

    if (this.street === "pattern") {
      this.buildPattern(at, opts.frontSetback ?? proposal.setbacks.front ?? 3);
      this.drawPlot(proposal);
      this.setSun(this.hour);
      this.setLayer(this.layer);
      return;
    }

    // greens and water
    for (const gr of osm.greens ?? []) {
      const pts = gr.ring.map((p) => {
        const q = uv(p);
        return this.P(q.u, q.v);
      });
      if (pts.some((p) => Math.hypot(p.x, p.z) > 180)) continue;
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), mat(/water/.test(gr.kind) ? COL.water : COL.green, { roughness: 1 }));
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.02;
      mesh.receiveShadow = true;
      this.world.add(mesh);
      this.flatOnly.push(mesh);
    }

    // roads
    const roadGeoms: THREE.BufferGeometry[] = [];
    const roadLined: boolean[] = [];
    const edgeGeoms: THREE.BufferGeometry[] = [];
    let roadIdx = 0;
    let near: { name?: string; kind: string; w: number; d: number; pos: THREE.Vector3 } | null = null;
    for (const r of osm.roads) {
      if (["footway", "path", "steps", "cycleway", "pedestrian", "corridor", "elevator", "construction", "proposed"].includes(r.kind)) continue;
      const w = roadWidth(r).m;
      const lined = w >= 6.5;
      const ry = 0.05 + (roadIdx++ % 24) * 0.0015; // each road a hair higher: no flicker where roads cross
      const pts = r.line.map((p) => {
        const q = uv(p);
        return this.P(q.u, q.v);
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        const len = a.distanceTo(b);
        if (len < 0.05 || Math.hypot(a.x, a.z) > 200) continue;
        const ang = Math.atan2(b.x - a.x, b.z - a.z);
        const mk = (width: number, y: number, list: THREE.BufferGeometry[], tileM: number, isRoad: boolean) => {
          const pg = new THREE.PlaneGeometry(width, len);
          // u across the road (0..1), v along it in texture tiles
          const uvA = pg.getAttribute("uv") as THREE.BufferAttribute;
          for (let i = 0; i < uvA.count; i++) uvA.setY(i, uvA.getY(i) * (len / tileM));
          pg.rotateX(-Math.PI / 2);
          pg.rotateY(ang);
          pg.translate((a.x + b.x) / 2, y, (a.z + b.z) / 2);
          list.push(pg);
          const cg = new THREE.CircleGeometry(width / 2, 16);
          const uvC = cg.getAttribute("uv") as THREE.BufferAttribute;
          // junction caps: plain tarmac (off the centre line) / plain shoulder
          for (let i = 0; i < uvC.count; i++) uvC.setXY(i, isRoad ? 0.3 : uvC.getX(i) * ((width / tileM) * 2), isRoad ? 0.05 : uvC.getY(i) * ((width / tileM) * 2));
          cg.rotateX(-Math.PI / 2);
          cg.translate(b.x, y, b.z);
          list.push(cg);
          if (isRoad) roadLined.push(lined, lined);
        };
        this.roadSegs.push({ a: a.clone(), b: b.clone(), w });
        mk(w + 2.6, 0.03, edgeGeoms, 4, false);
        mk(w, ry, roadGeoms, 24, true);
        const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
        const dd = mid.length();
        if (!near || dd < near.d) near = { name: r.name, kind: r.kind, w, d: dd, pos: mid };
      }
    }
    if (roadGeoms.length) {
      const merged = mergeGeometries(roadGeoms, true);
      // group i = roadGeoms[i]: material 0 plain tarmac, 1 with a centre line (Real look); clay uses one colour
      merged.groups.forEach((gr, i) => (gr.materialIndex = roadLined[i] ? 1 : 0));
      const rm = new THREE.Mesh(merged, mat(COL.road, { roughness: 0.95 }));
      rm.receiveShadow = true;
      const em = new THREE.Mesh(mergeGeometries(edgeGeoms), mat(COL.roadEdge, { roughness: 1 }));
      em.receiveShadow = true;
      this.world.add(em, rm);
      this.flatOnly.push(em, rm);
      this.roadMesh = rm;
      this.shoulderMesh = em;
      rm.userData.clayMat = rm.material;
      em.userData.clayMat = em.material;
    }
    if (near) {
      const n = near as { name?: string; kind: string; w: number; d: number; pos: THREE.Vector3 };
      const el = document.createElement("div");
      el.className = "twin-tag twin-tag-road";
      el.textContent = `${n.name ? `${n.name} · ` : ""}${n.w.toFixed(1)} m road`;
      const o = new CSS2DObject(el);
      o.position.copy(n.pos).setY(0.4);
      this.world.add(o);
    }

    // neighbours
    const capM = mat(COL.capN, { roughness: 0.9 });
    const sideM = mat(COL.sideN, { roughness: 0.92 });
    for (const b of osm.buildings) {
      const pts2 = b.ring.map((p) => {
        const q = uv(p);
        return this.P(q.u, q.v);
      });
      const c = pts2.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts2.length);
      if (Math.hypot(c.x, c.z) > 175) continue;
      let area = 0;
      for (let i = 0, j = pts2.length - 1; i < pts2.length; j = i++) area += (pts2[j].x + pts2[i].x) * (pts2[j].z - pts2[i].z);
      area = Math.abs(area / 2);
      const h = buildingHeight(b, area).m;
      const shape = new THREE.Shape(pts2.map((p) => new THREE.Vector2(p.x, -p.z)));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      // Share of the footprint inside the plot (grid sample): footprints a few metres off the
      // imagery would otherwise poke through the new building and the green envelope.
      let inPlot = 0,
        tot = 0;
      const xs2 = pts2.map((p) => p.x),
        zs2 = pts2.map((p) => p.z);
      const bx0 = Math.min(...xs2),
        bx1 = Math.max(...xs2),
        bz0 = Math.min(...zs2),
        bz1 = Math.max(...zs2);
      const stepS = Math.max(0.4, Math.max(bx1 - bx0, bz1 - bz0) / 18);
      for (let x = bx0 + stepS / 2; x < bx1; x += stepS)
        for (let z = bz0 + stepS / 2; z < bz1; z += stepS) {
          let ins = false;
          for (let i = 0, j = pts2.length - 1; i < pts2.length; j = i++) {
            const pa = pts2[i],
              pb = pts2[j];
            if (pa.z > z !== pb.z > z && x < ((pb.x - pa.x) * (z - pa.z)) / (pb.z - pa.z) + pa.x) ins = !ins;
          }
          if (!ins) continue;
          tot++;
          if (Math.abs(x) < this.W / 2 + 0.2 && Math.abs(z) < this.D / 2 + 0.2) inPlot++;
        }
      const onPlot = (Math.abs(c.x) < this.W / 2 && Math.abs(c.z) < this.D / 2) || (tot > 0 && inPlot / tot > 0.04);
      const mesh = new THREE.Mesh(geo, onPlot ? new THREE.MeshStandardMaterial({ color: 0xc9b8a0, transparent: true, opacity: 0.35, depthWrite: false }) : [capM, sideM]);
      mesh.castShadow = !onPlot;
      mesh.receiveShadow = true;
      if (!onPlot) this.neighbours.push({ mesh, h, ring: pts2 });
      if (onPlot) {
        this.existing.push(mesh);
        mesh.visible = false;
        mesh.userData.existing = true;
      }
      this.world.add(mesh);
    }

    // soft outlines on neighbouring blocks (one merged draw call)
    const nEdges = this.neighbours.map((n) => new THREE.EdgesGeometry(n.mesh.geometry, 30));
    if (nEdges.length) {
      const ln = new THREE.LineSegments(mergeGeometries(nEdges), new THREE.LineBasicMaterial({ color: 0xb59a78, transparent: true, opacity: 0.45 }));
      ln.userData.clayOnly = true;
      ln.userData.clayMat = ln.material;
      this.edgeLine = ln;
      this.world.add(ln);
    }

    // trees: OSM trees, then a few in greens and along streets
    const R = rng(Math.round(at.lat * 1e5) ^ Math.round(at.lng * 1e5));
    const spots: THREE.Vector3[] = [];
    for (const t of osm.trees ?? []) {
      const q = uv(t);
      spots.push(this.P(q.u, q.v));
    }
    for (const gr of osm.greens ?? []) {
      if (/water/.test(gr.kind)) continue;
      const pts = gr.ring.map((p) => {
        const q = uv(p);
        return this.P(q.u, q.v);
      });
      const xs = pts.map((p) => p.x),
        zs = pts.map((p) => p.z);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      const n = Math.min(40, Math.round(((x1 - x0) * (z1 - z0)) / 60));
      for (let i = 0; i < n; i++) {
        const p = new THREE.Vector3(x0 + R() * (x1 - x0), 0, z0 + R() * (z1 - z0));
        if (insideXZ(p, pts)) spots.push(p);
      }
    }
    for (const r of osm.roads) {
      if (!["residential", "tertiary", "secondary", "unclassified", "living_street"].includes(r.kind)) continue;
      const w = roadWidth(r).m;
      const pts = r.line.map((p) => {
        const q = uv(p);
        return this.P(q.u, q.v);
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i],
          b = pts[i + 1];
        const len = a.distanceTo(b);
        const dir = b.clone().sub(a).normalize();
        const nrm = new THREE.Vector3(dir.z, 0, -dir.x);
        for (let s = 6; s < len; s += 11) {
          if (R() < 0.45) continue;
          const side = R() < 0.5 ? 1 : -1;
          const p = a.clone().addScaledVector(dir, s).addScaledVector(nrm, side * (w / 2 + 1.4));
          if (Math.abs(p.x) < this.W / 2 + 1 && Math.abs(p.z) < this.D / 2 + 1) continue;
          spots.push(p);
        }
      }
    }
    const crownG = new THREE.IcosahedronGeometry(1, 1);
    const trunkG = new THREE.CylinderGeometry(0.12, 0.17, 1, 6);
    const crowns = new THREE.InstancedMesh(crownG, mat(COL.crown, { roughness: 0.9, flatShading: true }), spots.length);
    const trunks = new THREE.InstancedMesh(trunkG, mat(COL.trunk), spots.length);
    const m4 = new THREE.Matrix4();
    const colA = new THREE.Color(COL.crown),
      colB = new THREE.Color(COL.crown2);
    spots.forEach((p, i) => {
      const s = 1.6 + R() * 1.6;
      m4.compose(new THREE.Vector3(p.x, 1.6 + s * 0.9, p.z), new THREE.Quaternion(), new THREE.Vector3(s, s * 0.9, s));
      crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, R() < 0.5 ? colA : colB);
      m4.compose(new THREE.Vector3(p.x, 0.9, p.z), new THREE.Quaternion(), new THREE.Vector3(1, 1.8 + s * 0.3, 1));
      trunks.setMatrixAt(i, m4);
    });
    crowns.castShadow = true;
    trunks.castShadow = true;
    // the photo already has the real trees: these are for the clay model only (OSM streets)
    if (this.street === "osm") crowns.userData.clayOnly = trunks.userData.clayOnly = true;
    this.world.add(crowns, trunks);

    this.drawPlot(proposal);
    this.setSun(this.hour);
    this.setLayer(this.layer);
  }

  /**
   * The street from the plot pattern, for places where OpenStreetMap footprints are too coarse
   * (Indore's schemes): row plots of the same frontage along the road, a facing row across it,
   * and back-to-back rows behind, as measured on the satellite photo. Heights are typical
   * (G+1 / G+2), so the panel labels this street as illustrative.
   */
  private buildPattern(at: LatLng, frontSetback: number) {
    const W = this.W,
      D = this.D,
      rw = this.roadW;
    const R = rng(Math.round(at.lat * 1e5) ^ Math.round(at.lng * 1e5));
    const front = -D / 2; // our plot's road edge (z)
    const z1 = front - rw; // the facing row's road edge
    const roads = [front - rw / 2, D / 2 + D + rw / 2, z1 - 2 * D - rw / 2];
    // roads with footpaths
    const roadM = mat(0x8c8476, { roughness: 0.95 });
    const walkM = mat(0xc8b99f, { roughness: 1 });
    for (const zc of roads) {
      const walk = new THREE.Mesh(new THREE.BoxGeometry(260, 0.12, rw + 2.6), walkM);
      walk.position.set(0, 0.06, zc);
      walk.receiveShadow = true;
      this.roadSegs.push({ a: new THREE.Vector3(-125, 0, zc), b: new THREE.Vector3(125, 0, zc), w: rw });
      const road = new THREE.Mesh(new THREE.BoxGeometry(260, 0.14, rw), roadM);
      road.position.set(0, 0.07, zc);
      road.receiveShadow = true;
      this.world.add(walk, road);
    }
    const el = document.createElement("div");
    el.className = "twin-tag twin-tag-road";
    el.textContent = `${rw.toFixed(1)} m road`;
    const tag = new CSS2DObject(el);
    tag.position.set(-W * 1.6, 0.4, roads[0]);
    this.world.add(tag);

    // muted house colours: sand, peach, pale yellow, sage, off-white
    const walls = [0xdcc7aa, 0xd9b9a0, 0xdfd0ae, 0xc9cbb8, 0xe0d2c0, 0xcfbba5, 0xd8c3b8];
    const caps = [0xe3d8c6, 0xdcd0bc, 0xe6dccb];
    const darkM = mat(0x2f2c29, { roughness: 0.6 });
    const glassM = mat(0x7f97a0, { roughness: 0.25, metalness: 0.1 });
    const spots: THREE.Vector3[] = [];
    // one row of houses; z0 = the row's road edge, dir = the side the row extends to
    const row = (z0: number, dir: 1 | -1, skip0: boolean) => {
      for (let k = -8; k <= 8; k++) {
        if (skip0 && k === 0) continue;
        const x = k * W;
        const fs = frontSetback + (R() - 0.5) * 1.2;
        const depth = D - fs - 1.5;
        const floors = R() < 0.55 ? 2 : R() < 0.8 ? 3 : 1;
        const h = floors * 3.15 + 0.3;
        const wall = mat(walls[Math.floor(R() * walls.length)], { roughness: 0.93 });
        const cap = mat(caps[Math.floor(R() * caps.length)], { roughness: 0.9 });
        const m = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, h, depth), [wall, wall, cap, wall, wall, wall]);
        const zc = z0 + dir * (fs + depth / 2);
        m.position.set(x, h / 2, zc);
        m.castShadow = m.receiveShadow = true;
        this.world.add(m);
        this.neighbours.push({ mesh: m, h, clay: m.material as THREE.Material[] });
        const face = z0 + dir * fs;
        {
          const hw = (W - 0.06) / 2,
            hd = depth / 2;
          this.patternBlds.push({ h, ring: [new THREE.Vector3(x - hw, 0, zc - hd), new THREE.Vector3(x + hw, 0, zc - hd), new THREE.Vector3(x + hw, 0, zc + hd), new THREE.Vector3(x - hw, 0, zc + hd)] });
        }
        // parapet on the road face
        const p = new THREE.Mesh(new THREE.BoxGeometry(W - 0.06, 0.9, 0.18), wall);
        p.position.set(x, h + 0.45, face + dir * 0.09);
        p.castShadow = true;
        this.world.add(p);
        // stair head and water tank on many roofs
        if (R() < 0.7) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.5, 3), wall);
          sh.position.set(x + (R() - 0.5) * (W - 3), h + 1.25, zc + dir * depth * 0.18);
          sh.castShadow = true;
          this.world.add(sh);
        }
        if (R() < 0.8) {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 14), darkM);
          t.position.set(x + (R() - 0.5) * (W - 2), h + 0.55, zc - dir * depth * 0.2);
          t.castShadow = true;
          this.world.add(t);
        }
        // first-floor balcony and openings on the road face
        if (floors >= 2) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(W - 1.2, 0.18, 0.9), cap);
          b.position.set(x, 3.15, face - dir * 0.45);
          b.castShadow = true;
          this.world.add(b);
        }
        for (let fl = 0; fl < floors; fl++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2.4, W - 2.6), 1.3, 0.06), fl === 0 && R() < 0.5 ? darkM : glassM);
          win.position.set(x + (R() < 0.5 ? -1 : 1) * 1.2, fl * 3.15 + 1.6, face - dir * 0.04);
          this.world.add(win);
        }
        // front boundary wall with a gate gap
        const bw = new THREE.Mesh(new THREE.BoxGeometry(W - 3.2, 1.1, 0.2), wall);
        bw.position.set(x + 1.5, 0.55, z0 + dir * 0.1);
        bw.castShadow = true;
        this.world.add(bw);
        // trees on the verge, but none right in front of the street-view camera
        const keepClear = z0 === z1 && Math.abs(x) < W * 1.6;
        if (R() < 0.45 && !keepClear) spots.push(new THREE.Vector3(x + (R() - 0.5) * W * 0.6, 0, z0 - dir * 1.0));
      }
    };
    row(front, 1, true); // our row (our plot at k = 0)
    row(D / 2 + D, -1, false); // back-to-back row, facing the rear road
    row(z1, -1, false); // across the road
    row(z1 - 2 * D, 1, false); // its back-to-back row
    // street trees
    const crownG = new THREE.IcosahedronGeometry(1, 1);
    const trunkG = new THREE.CylinderGeometry(0.12, 0.17, 1, 6);
    const crowns = new THREE.InstancedMesh(crownG, mat(COL.crown, { roughness: 0.9, flatShading: true }), spots.length);
    const trunks = new THREE.InstancedMesh(trunkG, mat(COL.trunk), spots.length);
    const m4 = new THREE.Matrix4();
    const colA = new THREE.Color(COL.crown),
      colB = new THREE.Color(COL.crown2);
    spots.forEach((p, i) => {
      const sc = 1.5 + R() * 1.3;
      m4.compose(new THREE.Vector3(p.x, 1.7 + sc * 0.9, p.z), new THREE.Quaternion(), new THREE.Vector3(sc, sc * 0.9, sc));
      crowns.setMatrixAt(i, m4);
      crowns.setColorAt(i, R() < 0.5 ? colA : colB);
      m4.compose(new THREE.Vector3(p.x, 0.9, p.z), new THREE.Quaternion(), new THREE.Vector3(1, 1.8 + sc * 0.3, 1));
      trunks.setMatrixAt(i, m4);
    });
    crowns.castShadow = true;
    trunks.castShadow = true;
    // the photo already has the real trees: these are for the clay model only (OSM streets)
    if (this.street === "osm") crowns.userData.clayOnly = trunks.userData.clayOnly = true;
    this.world.add(crowns, trunks);
  }

  /** Map layers for the neighbourhood: clay model, heights ramp, or figure-ground. */
  setLayer(layer: "clay" | "heights" | "figure" | "photo") {
    this.layer = layer;
    const capM = mat(COL.capN, { roughness: 0.9 });
    const sideM = mat(COL.sideN, { roughness: 0.92 });
    const ramp = [0xf3e3c3, 0xf0c48c, 0xe79a5f, 0xd86b45, 0xb54a3a];
    if (layer === "photo") {
      this.applyPhoto();
      if (this.street === "osm" && this.at && this.measure && !this.sat) {
        const id = this.ctxId;
        loadSatellite(this.at, 7, this.renderer.capabilities.getMaxAnisotropy()).then((sat) => {
          if (!sat || id !== this.ctxId) return;
          this.sat = sat;
          if (this.layer === "photo") this.applyPhoto();
        });
      }
      return;
    }
    for (const n of this.neighbours) {
      if (n.mesh.userData.clayGeo) n.mesh.geometry = n.mesh.userData.clayGeo;
      if (n.mesh.userData.basePos) n.mesh.position.copy(n.mesh.userData.basePos);
      if (layer === "clay") n.mesh.material = n.clay ?? [capM, sideM];
      else if (layer === "figure") n.mesh.material = mat(0x2a2723, { roughness: 1 });
      else {
        const i = Math.min(ramp.length - 1, Math.floor(n.h / 4));
        n.mesh.material = mat(ramp[i], { roughness: 0.9 });
      }
    }
    for (const o of this.flatOnly) o.visible = true;
    this.world.traverse((o) => o.userData.clayOnly && (o.visible = true));
    if (this.tanks) this.tanks.visible = false;
    if (this.life) this.life.visible = false;
    for (const o of [this.roadMesh, this.edgeLine, this.shoulderMesh]) {
      if (!o) continue;
      o.position.set(0, 0, 0);
      if (o.userData.clayMat) o.material = o.userData.clayMat;
    }
    if (this.photoG) this.photoG.visible = false;
    this.hemi.color.set(0xf7efe2);
    this.hemi.groundColor.set(0xa8977d);
    this.hemiBase = this.hemi.intensity = 0.62;
    this.setSun(this.hour);
    this.sun.shadow.intensity = 1;
    if (this.scene.fog) {
      const f = this.scene.fog as THREE.Fog;
      f.color.set(0xe4d8c6);
      f.near = 190;
      f.far = 380;
    }
    this.scene.background = layer === "figure" ? new THREE.Color(0xfbf8f2) : (this.sky ?? new THREE.Color(COL.bg));
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** The Real look: photo roofs and ground (when the photo is in), painted facades, a blue sky. */
  /** Parapets, building details, parked and moving traffic, poles, street lights, shops, billboards. */
  private ensureLife() {
    if (!this.life) {
      this.life = new THREE.Group();
      const osm = this.street === "osm";
      const blds = osm ? this.neighbours.filter((n) => n.ring).map((n) => ({ ring: n.ring!, h: n.h })) : this.patternBlds;
      const at = this.at!;
      const seed = Math.round(at.lat * 1e5) ^ Math.round(at.lng * 1e5);
      if (osm) {
        const pp = parapets(blds);
        if (pp) this.life.add(pp);
      }
      this.life.add(buildingDetails(blds, Math.round(at.lat * 1e4)));
      // the drawn street already has its own stair heads and balconies on the road face
      if (osm) {
        // nothing projecting into the street camera's line of sight to the plot
        const sh0 = this.photoShift;
        const W0 = this.W,
          D0 = this.D;
        const corridor = (q: THREE.Vector3) => Math.abs(q.x + sh0.x) < W0 / 2 + 8 && q.z + sh0.z < -D0 / 2 + 2 && q.z + sh0.z > -D0 / 2 - 30;
        this.life.add(buildingDepth(blds, seed, true, corridor));
      }
      const sh = this.photoShift.clone();
      const W = this.W,
        D = this.D;
      // keep the plot's own frontage clear
      const avoid = (q: THREE.Vector3) => Math.abs(q.x + sh.x) < W / 2 + 2 && Math.abs(q.z + sh.z) < D / 2 + 4;
      const region = regionOf(at.lat, at.lng);
      this.life.add(streetLife(this.roadSegs, seed, avoid, region));
      const lights = streetLights(this.roadSegs, seed, avoid);
      this.life.add(lights.group);
      const shops = shopsAndBillboards(blds, this.roadSegs, seed, region, avoid);
      this.life.add(shops.group);
      this.night = (k: number) => {
        lights.setNight(k);
        shops.openMat.emissiveIntensity = 0.25 + k * 0.9;
      };
      const tr = movingTraffic(this.roadSegs, seed, region);
      this.life.add(tr.group);
      this.traffic = tr.tick;
      this.world.add(this.life);
      this.setSun(this.hour);
    }
    this.life.visible = true;
    this.life.position.copy(this.photoShift);
  }

  private applyPhoto() {
    const sat = this.sat;
    const m = this.measure;
    const toLL = (x: number, z: number) => (m ? uvToLatLng(m, this.W / 2 - x, z + this.D / 2) : { lat: 0, lng: 0 });
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    // slide the OSM blocks onto the photo (once per photo)
    if (sat && m && !this.aligned) {
      const px = (x: number, z: number): [number, number] => {
        const [u, v] = sat.uvOf(toLL(x, z));
        return [u * sat.size, (1 - v) * sat.size];
      };
      const edges: [number, number][] = [];
      for (const n of this.neighbours) {
        const r = n.ring;
        if (!r || Math.hypot(r[0].x, r[0].z) > 110) continue;
        for (let i = 0; i < r.length; i++) {
          const a = r[i],
            b = r[(i + 1) % r.length];
          const L = Math.hypot(b.x - a.x, b.z - a.z);
          for (let t = 0.5; t < L; t += 0.5) edges.push(px(a.x + ((b.x - a.x) * t) / L, a.z + ((b.z - a.z) * t) / L));
        }
      }
      const [dx, dy] = alignToPhoto(sat, edges);
      // pixel shift → world shift, from the local pixel/metre relation
      const p0 = px(0, 0),
        px1 = px(1, 0),
        pz1 = px(0, 1);
      const a = px1[0] - p0[0],
        c = px1[1] - p0[1],
        b = pz1[0] - p0[0],
        d = pz1[1] - p0[1];
      const det = a * d - b * c || 1;
      this.photoShift.set((d * dx - b * dy) / det, 0, (-c * dx + a * dy) / det);
      this.aligned = true;
    }
    const key = sat ? `sat${this.photoShift.x.toFixed(2)},${this.photoShift.z.toFixed(2)}` : "plain";
    const roof = roofMaterial(sat);
    this.neighbours.forEach((n, i) => {
      const ud = n.mesh.userData;
      ud.clayGeo ??= n.mesh.geometry;
      ud.basePos ??= n.mesh.position.clone();
      if (sat && n.ring) n.mesh.position.copy(ud.basePos).add(this.photoShift);
      if (ud.photoKey !== key) {
        n.mesh.geometry = ud.clayGeo;
        (ud.photoGeo as THREE.BufferGeometry | undefined)?.dispose();
        ud.photoGeo = photoGeometry(n.mesh, toLL, sat && m ? sat : null);
        if (sat && m && n.ring) {
          const c = n.ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / n.ring.length).add(this.photoShift);
          const at = sat.uvOf(toLL(c.x, c.z));
          ud.wallMat = photoWallMaterial(sat, at, aniso);
          ud.treeRoof = looksLikeTrees(sat, at);
          // a terrace under trees: roof uvs in metres, for the concrete texture
          if (ud.treeRoof) {
            (ud.photoGeo as THREE.BufferGeometry).dispose();
            ud.photoGeo = photoGeometry(n.mesh, toLL, null);
          }
        }
        ud.photoKey = key;
      }
      n.mesh.geometry = ud.photoGeo;
      n.mesh.material = [ud.treeRoof ? (ud.terrace ??= terraceMaterial(aniso)) : roof, (ud.wallMat as THREE.Material | undefined) ?? facadeMaterial((i * 7 + Math.round(n.h * 3)) % 97, aniso)];
    });
    if (sat && m) {
      if (!this.photoG) {
        this.photoG = photoGround(400, toLL, sat);
        this.world.add(this.photoG);
      }
      this.photoG.visible = true;
      for (const o of this.flatOnly) o.visible = false;
      this.world.traverse((o) => o.userData.clayOnly && (o.visible = false));
      // streets back on top as clean asphalt, so roads under the canopy still read
      const aniso2 = this.renderer.capabilities.getMaxAnisotropy();
      if (this.roadMesh) {
        this.roadMesh.visible = true;
        this.roadMesh.position.copy(this.photoShift);
        this.roadMesh.material = [
          new THREE.MeshStandardMaterial({ map: asphaltTexture(false, aniso2), roughness: 0.93 }),
          new THREE.MeshStandardMaterial({ map: asphaltTexture(true, aniso2), roughness: 0.93 }),
        ];
      }
      // the sandy shoulder between tarmac and compound walls, blending into the photo
      if (this.shoulderMesh) {
        this.shoulderMesh.visible = true;
        this.shoulderMesh.position.copy(this.photoShift);
        this.shoulderMesh.material = new THREE.MeshStandardMaterial({ map: shoulderTexture(aniso2), roughness: 1, transparent: true, opacity: 0.8 });
      }
      // black water tanks on the plain terraces: every Indian roof has one
      if (!this.tanks) {
        this.tanks = new THREE.Group();
        const tankG = new THREE.CylinderGeometry(0.6, 0.6, 1.15, 18);
        const tankM = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.55 });
        const lidM = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.5 });
        const lidG = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12);
        let k = 0;
        for (const n of this.neighbours) {
          if (!n.mesh.userData.treeRoof || !n.ring) continue;
          const c = n.ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / n.ring.length);
          const count = 1 + (k++ % 3 === 0 ? 1 : 0);
          for (let j = 0; j < count; j++) {
            const t = new THREE.Mesh(tankG, tankM);
            t.position.set(c.x + (j ? 1.4 : 0) + ((k * 37) % 7) / 10 - 0.3, n.h + 0.58, c.z + ((k * 53) % 9) / 10 - 0.4);
            t.castShadow = true;
            const lid = new THREE.Mesh(lidG, lidM);
            lid.position.set(t.position.x, n.h + 1.2, t.position.z);
            this.tanks.add(t, lid);
          }
        }
        this.world.add(this.tanks);
      }
      this.tanks.visible = true;
      this.tanks.position.copy(this.photoShift);
      // a light rim on every roof edge: buildings stand out from the ground
      if (this.edgeLine) {
        this.edgeLine.visible = true;
        this.edgeLine.position.copy(this.photoShift);
        this.edgeLine.material = PHOTO_RIM;
      }
    }
    // street life on every street: OSM streets once the photo is aligned, drawn streets at once
    if (this.roadSegs.length && (this.street !== "osm" || (sat && m))) this.ensureLife();
    this.scene.background = realSky();
    this.hemi.color.set(0xdde8f2);
    this.hemi.groundColor.set(0x8d8270);
    this.hemiBase = this.hemi.intensity = 0.75;
    this.setSun(this.hour);
    this.sun.shadow.intensity = 0.7;
    if (this.scene.fog) {
      const f = this.scene.fog as THREE.Fog;
      f.color.set(0xdfe6ea);
      f.near = 240;
      f.far = 620;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Lower the walls of the open floor (1 = full height). */
  setCutaway(k: number) {
    this.cut = k;
    for (const fp of this.floors) {
      if (fp.floor.use === "terrace") continue;
      const kk = this.focus !== "all" && fp.floor.level === this.focus ? k : 1;
      fp.walls.scale.y = kk;
      fp.walls.position.y = fp.base * (1 - kk);
    }
  }

  /** The plot itself: ground, boundary wall with a gate, survey pegs. */
  drawPlot(p: Proposal) {
    this.clearGroup(this.plotG);
    this.W = p.plotWidthM;
    this.D = p.plotDepthM;
    const W = this.W,
      D = this.D;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat(COL.plot, { roughness: 1 }));
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.06;
    pad.receiveShadow = true;
    this.plotG.add(pad);
    // compound wall, 1.2 m, with a 3 m gate on the road side
    const wm = mat(0xf1ebe1);
    const t = 0.15,
      h = 1.2;
    const gate = Math.min(3, W * 0.4);
    const gx = W * 0.62;
    this.plotG.add(box(t, h, D, wm, this.P(0, D / 2).x - t / 2, 0, 0));
    this.plotG.add(box(t, h, D, wm, this.P(W, D / 2).x + t / 2, 0, 0));
    this.plotG.add(box(W, h, t, wm, 0, 0, this.P(0, D).z + t / 2));
    const fa = gx - gate / 2;
    this.plotG.add(box(fa, h, t, wm, this.P(fa / 2, 0).x, 0, this.P(0, 0).z - t / 2));
    const fb = W - gx - gate / 2;
    if (fb > 0.2) this.plotG.add(box(fb, h, t, wm, this.P(W - fb / 2, 0).x, 0, this.P(0, 0).z - t / 2));
    // gate leaves
    const gm = mat(0x5b5f68, { metalness: 0.4, roughness: 0.5 });
    this.plotG.add(box(gate / 2 - 0.05, 1.1, 0.05, gm, this.P(gx - gate / 4, 0).x, 0, this.P(0, 0).z - 0.6));
    // boundary: a solid accent band you can read from any height (a 1 px line disappears)
    const bm = new THREE.MeshBasicMaterial({ color: COL.accent });
    const band = 0.22;
    for (const [u0, v0, u1, v1] of [
      [0, 0, W, 0],
      [0, D, W, D],
      [0, 0, 0, D],
      [W, 0, W, D],
    ]) {
      const len = Math.hypot(u1 - u0, v1 - v0);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(u0 === u1 ? band : len + band, u0 === u1 ? len + band : band), bm);
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.P((u0 + u1) / 2, (v0 + v1) / 2, 0.1));
      this.plotG.add(m);
    }
    // dimensions: frontage along the road edge, depth along the left side, with end ticks
    const dim = (a: THREE.Vector3, b: THREE.Vector3, off: THREE.Vector3, text: string) => {
      const A = a.clone().add(off),
        B = b.clone().add(off);
      const tick = off.clone().normalize().multiplyScalar(0.5);
      const pts = [A, B, A.clone().sub(tick), A.clone().add(tick), B.clone().sub(tick), B.clone().add(tick)];
      const ln = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x1b1a17 }));
      this.plotG.add(ln);
      const el = document.createElement("div");
      el.className = "twin-tag twin-tag-dim";
      el.textContent = text;
      const o = new CSS2DObject(el);
      o.position.copy(A.clone().add(B).multiplyScalar(0.5));
      this.plotG.add(o);
    };
    // beacon: finds the plot from far away while the site is still empty
    this.beacon = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 9, 8), new THREE.MeshBasicMaterial({ color: COL.accent }));
    pole.position.set(0, 4.5, 0);
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.6, 40), new THREE.MeshBasicMaterial({ color: COL.accent, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    const bel = document.createElement("div");
    bel.className = "twin-tag twin-tag-plot";
    bel.textContent = `Your plot · ${W.toFixed(1)} × ${D.toFixed(1)} m`;
    const btag = new CSS2DObject(bel);
    btag.position.set(0, 9.6, 0);
    this.beacon.add(pole, ring, btag);
    this.beacon.visible = this.floors.every((f) => !f.group.visible);
    this.plotG.add(this.beacon);
    const front = this.P(0, -1).sub(this.P(0, 0)).normalize();
    const left = this.P(-1, 0).sub(this.P(0, 0)).normalize();
    // drawn just inside the boundary: out in front they would sit on the road and read as part of the plot
    dim(this.P(0, 0, 0.15), this.P(W, 0, 0.15), front.clone().multiplyScalar(-0.7), `Frontage ${W.toFixed(2)} m`);
    dim(this.P(0, 0, 0.15), this.P(0, D, 0.15), left.clone().multiplyScalar(-0.7), `Depth ${D.toFixed(2)} m`);
  }

  /** The allowed envelope: setbacks on the ground, height cap as a glass box. */
  showEnvelope(env: Feasibility["envelope"] | null, p: Proposal) {
    this.clearGroup(this.overlay);
    if (!env) return;
    const u0 = env.side1,
      u1 = p.plotWidthM - env.side2,
      v0 = env.front,
      v1 = p.plotDepthM - env.rear;
    const H = Math.min(env.maxHeightM, 40);
    const w = u1 - u0,
      d = v1 - v0;
    const c = this.P((u0 + u1) / 2, (v0 + v1) / 2, H / 2);
    const g = new THREE.BoxGeometry(w, H, d);
    // frosted-glass volume: what the rules allow, clearly separate from the street behind it
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ color: 0x7fd3a8, transparent: true, opacity: 0.22, roughness: 0.15, metalness: 0, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }));
    m.position.copy(c);
    m.renderOrder = 3;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x1f8f5f, transparent: true, opacity: 0.95 }));
    e.position.copy(c);
    e.renderOrder = 4;
    // glowing footprint on the ground
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: 0x2f9e6f, transparent: true, opacity: 0.28, depthWrite: false }));
    fp.rotation.x = -Math.PI / 2;
    fp.position.copy(this.P((u0 + u1) / 2, (v0 + v1) / 2, 0.12));
    this.overlay.add(m, e, fp);
    const el = document.createElement("div");
    el.className = "twin-tag twin-tag-env";
    el.textContent = `Allowed: ${H.toFixed(1)} m high · ${w.toFixed(1)} × ${d.toFixed(1)} m`;
    const o = new CSS2DObject(el);
    o.position.copy(this.P((u0 + u1) / 2, v0, H + 0.6));
    this.overlay.add(o);
  }

  setExistingVisible(v: boolean) {
    this.existing.forEach((e) => (e.visible = v));
  }

  /** Setback strips: green when the design leaves enough, rose when it does not. */
  showSetbacks(p: Proposal, env: Feasibility["envelope"]) {
    const W = p.plotWidthM,
      D = p.plotDepthM;
    const strip = (u0: number, v0: number, u1: number, v1: number, ok: boolean, label: string) => {
      if (u1 - u0 < 0.05 || v1 - v0 < 0.05) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(u1 - u0, v1 - v0), new THREE.MeshBasicMaterial({ color: ok ? COL.pass : COL.fail, transparent: true, opacity: ok ? 0.18 : 0.42, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.copy(this.P((u0 + u1) / 2, (v0 + v1) / 2, 0.1));
      this.overlay.add(m);
      const el = document.createElement("div");
      el.className = `twin-tag ${ok ? "twin-tag-ok" : "twin-tag-bad"}`;
      el.textContent = label;
      const o = new CSS2DObject(el);
      o.position.copy(this.P((u0 + u1) / 2, (v0 + v1) / 2, 0.3));
      this.overlay.add(o);
    };
    const s = p.setbacks;
    strip(0, 0, W, s.front, s.front + 1e-6 >= env.front, `Front ${s.front.toFixed(1)} m${s.front + 1e-6 >= env.front ? "" : ` · needs ${env.front}`}`);
    strip(0, D - s.rear, W, D, s.rear + 1e-6 >= env.rear, `Rear ${s.rear.toFixed(1)} m${s.rear + 1e-6 >= env.rear ? "" : ` · needs ${env.rear}`}`);
    strip(0, s.front, s.side1, D - s.rear, s.side1 + 1e-6 >= env.side1, `${s.side1.toFixed(1)} m`);
    strip(W - s.side2, s.front, W, D - s.rear, s.side2 + 1e-6 >= env.side2, `${s.side2.toFixed(1)} m`);
  }

  clearOverlay() {
    this.clearGroup(this.overlay);
  }

  // ── the building ──
  /** Which outer walls face open space (windows only there; the rest are party walls). */
  open = { front: true, rear: true, left: true, right: true };

  setBuilding(plan: Plan | null, p: Proposal, origin: { u: number; v: number }) {
    this.clearGroup(this.house);
    if (plan) this.open = { front: origin.v >= 0.9, left: origin.u >= 0.9, right: p.plotWidthM - origin.u - plan.w >= 0.9, rear: p.plotDepthM - origin.v - plan.d >= 0.9 };
    this.floors = [];
    this.plinth = null;
    this.hovered = null;
    if (!plan) return;
    this.origin = origin;
    const FH = p.floorHeightM;
    const stilt = p.stilt;
    const pl = box(plan.w, PLINTH, plan.d, mat(0xd9cfbf), 0, 0, 0);
    pl.position.copy(this.B(plan.w / 2, plan.d / 2, PLINTH / 2));
    this.house.add(pl);
    this.plinth = pl;
    // steps up to the plinth at the entrance
    const st = box(1.4, PLINTH * 0.5, 0.6, mat(0xd9cfbf), 0, 0, 0);
    st.position.copy(this.B(Math.min(plan.w - 1, 2.6), -0.3, PLINTH * 0.25));
    this.house.add(st);

    let base = PLINTH;
    const homeTop: number[] = [];
    for (const f of plan.floors) {
      const h = f.use === "terrace" ? 1.0 : stilt && f.level === 0 ? STILT_H : FH;
      const parts = this.buildFloor(plan, f, base, h);
      this.floors.push(parts);
      this.house.add(parts.group);
      if (f.use !== "terrace") homeTop.push(base + h);
      base += f.use === "terrace" ? 0 : h;
    }
    // A roof slab when there is no terrace floor
    if (!plan.floors.some((f) => f.use === "terrace")) {
      const top = homeTop[homeTop.length - 1] ?? PLINTH + FH;
      const roof = box(plan.w, SLAB, plan.d, mat(COL.slab), 0, 0, 0);
      roof.position.copy(this.B(plan.w / 2, plan.d / 2, top - SLAB + SLAB / 2));
      roof.userData.roof = true;
      const g = new THREE.Group();
      g.add(roof);
      this.house.add(g);
    }
    this.applyFocus();
  }

  private buildFloor(plan: Plan, f: Floor, base: number, h: number): FloorParts {
    const group = new THREE.Group();
    const structure = new THREE.Group();
    const walls = new THREE.Group();
    const interior = new THREE.Group();
    group.add(structure, walls, interior);
    const hits: THREE.Mesh[] = [];
    const labels: CSS2DObject[] = [];
    const W = plan.w,
      D = plan.d;
    // slab (the floor this level stands on)
    if (f.level > 0 || f.use === "terrace") {
      const s = box(W, SLAB, D, mat(COL.slab), 0, 0, 0);
      s.position.copy(this.B(W / 2, D / 2, base - SLAB / 2));
      structure.add(s);
    }
    // columns at the corners and every ~4 m on the outer walls
    if (f.use !== "terrace") {
      const cm = mat(0xf3eee6);
      const xs = gridStops(W, 4),
        ys = gridStops(D, 4.2);
      for (const x of xs)
        for (const y of ys) {
          if (f.use !== "parking" && x > 0.1 && x < W - 0.1 && y > 0.1 && y < D - 0.1) continue;
          const c = box(0.25, h - (f.use === "parking" ? 0 : SLAB), 0.25, cm, 0, 0, 0);
          const pos = this.B(Math.min(W - 0.125, Math.max(0.125, x)), Math.min(D - 0.125, Math.max(0.125, y)), base);
          c.position.set(pos.x, base + c.geometry.parameters.height / 2, pos.z);
          structure.add(c);
        }
    }

    for (const r of f.rooms) {
      // floor finish
      if (r.kind !== "terrace" || f.rooms.length === 1) {
        const fin = new THREE.Mesh(new THREE.PlaneGeometry(r.w - 0.02, r.d - 0.02), mat(FLOOR_COL[r.kind], { roughness: r.kind === "bedroom" ? 0.55 : 0.75 }));
        fin.rotation.x = -Math.PI / 2;
        fin.position.copy(this.B(r.x + r.w / 2, r.y + r.d / 2, base + 0.012));
        fin.receiveShadow = true;
        interior.add(fin);
      }
      // hit / highlight plane
      const hm = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshBasicMaterial({ color: COL.accent, transparent: true, opacity: 0, depthWrite: false }));
      hm.rotation.x = -Math.PI / 2;
      hm.position.copy(this.B(r.x + r.w / 2, r.y + r.d / 2, base + 0.05));
      hm.userData = { room: r, floor: f };
      hm.renderOrder = 2;
      group.add(hm);
      hits.push(hm);
      // furniture
      furnish(this, r, base, interior, f.level);
      // label
      if (r.kind !== "terrace" || f.rooms.length === 1) {
        const el = document.createElement("div");
        const small = r.w * r.d < 6 || Math.min(r.w, r.d) < 1.8;
        el.className = small ? "twin-room twin-room-sm" : "twin-room";
        el.dataset.area = String(Math.round(r.w * r.d * 10));
        // Callout: a dot on the room, a hairline leader, then the words (no tile), like a map label.
        const words = small ? `<b>${esc(r.name.replace(/ \(.*\)$/, ""))}</b>` : `<b>${esc(r.name)}</b><span>${r.w.toFixed(2)} × ${r.d.toFixed(2)} m · ${Math.round(r.w * r.d * 10.764)} sq ft</span>`;
        el.style.setProperty("--lead", `${small ? 16 : 22 + (labels.length % 2) * 16}px`);
        el.innerHTML = `<div class="tr">${words}<i class="tr-line"></i><i class="tr-dot"></i></div>`;
        el.title = `${r.name} · ${r.w.toFixed(2)} × ${r.d.toFixed(2)} m`;
        const o = new CSS2DObject(el);
        o.position.copy(this.B(r.x + r.w / 2, r.y + r.d / 2, base + 0.4));
        o.userData.roomId = r.id;
        group.add(o);
        labels.push(o);
      }
    }
    // walls
    const wallH = f.use === "terrace" ? 1.0 : h - SLAB;
    if (f.use === "terrace") {
      // parapet around the roof + stair head room walls
      const pm = mat(COL.wall);
      const t = 0.15;
      walls.add(placed(this, box(W, 1.0, t, pm, 0, 0, 0), W / 2, t / 2, base));
      walls.add(placed(this, box(W, 1.0, t, pm, 0, 0, 0), W / 2, D - t / 2, base));
      walls.add(placed(this, box(t, 1.0, D, pm, 0, 0, 0), t / 2, D / 2, base));
      walls.add(placed(this, box(t, 1.0, D, pm, 0, 0, 0), W - t / 2, D / 2, base));
      // terracotta coping along the parapet top
      const cp = mat(0xd5774c, { roughness: 0.7 });
      const ct = 0.22;
      walls.add(placed(this, box(W + 0.06, 0.08, ct, cp, 0, 0, 0), W / 2, t / 2, base + 1.0));
      walls.add(placed(this, box(W + 0.06, 0.08, ct, cp, 0, 0, 0), W / 2, D - t / 2, base + 1.0));
      walls.add(placed(this, box(ct, 0.08, D, cp, 0, 0, 0), t / 2, D / 2, base + 1.0));
      walls.add(placed(this, box(ct, 0.08, D, cp, 0, 0, 0), W - t / 2, D / 2, base + 1.0));
      for (const r of f.rooms.filter((x) => x.kind === "stair")) {
        const doors: Seg[] = [{ x1: r.x + r.w / 2 - 0.45, y1: r.y + r.d, x2: r.x + r.w / 2 + 0.45, y2: r.y + r.d }];
        roomWalls(this, r, W, D, doors, base, 2.4, walls, false);
        const roof = box(r.w + 0.2, SLAB, r.d + 0.2, mat(COL.slab), 0, 0, 0);
        roof.position.copy(this.B(r.x + r.w / 2, r.y + r.d / 2, base + 2.4 + SLAB / 2));
        roof.userData.stairRoof = true;
        walls.add(roof);
        // water tank + solar panels
        const tr = Math.min(0.7, Math.min(r.w, r.d) / 2 - 0.08); // fits a narrow straight-stair head too
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(tr, tr, 1.2, 20), mat(0x343a46, { roughness: 0.6 }));
        tank.position.copy(this.B(r.x + r.w / 2, r.y + r.d / 2, base + 2.4 + SLAB + 0.6));
        tank.castShadow = true;
        walls.add(tank);
      }
      const sp = mat(0x27364d, { metalness: 0.5, roughness: 0.3 });
      const nP = Math.max(1, Math.floor((W - 3.5) / 1.15));
      for (let i = 0; i < Math.min(nP, 6); i++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 1.7), sp);
        panel.rotation.x = -0.32;
        panel.position.copy(this.B(3.2 + i * 1.15, D * 0.62, base + 0.6));
        panel.castShadow = true;
        interior.add(panel);
      }
    } else if (f.use === "parking") {
      for (const r of f.rooms.filter((x) => x.kind === "stair" || x.kind === "utility")) roomWalls(this, r, W, D, [{ x1: r.x + 0.4, y1: r.y + r.d, x2: r.x + 1.3, y2: r.y + r.d }], base, wallH, walls, false);
    } else {
      for (const r of f.rooms) {
        if (r.kind === "courtyard" || r.kind === "terrace") continue;
        roomWalls(this, r, W, D, f.doors, base, wallH, walls, true);
      }
    }
    // crisp model edges on every wall piece, so each room reads clearly from any angle
    const eg: THREE.BufferGeometry[] = [];
    walls.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BoxGeometry)) return;
      const e = new THREE.EdgesGeometry(o.geometry);
      o.updateMatrix();
      e.applyMatrix4(o.matrix);
      eg.push(e);
    });
    if (eg.length) walls.add(new THREE.LineSegments(mergeGeometries(eg), new THREE.LineBasicMaterial({ color: 0x8a6a4f, transparent: true, opacity: 0.38 })));
    group.userData.level = f.level;
    return { floor: f, group, structure, walls, interior, hits, labels, base, height: h };
  }

  /** Which floor is cut open. "all" shows the whole building with its roof. */
  setFocus(level: number | "all", labels = true) {
    this.focus = level;
    this.showLabels = labels;
    this.applyFocus();
  }

  private applyFocus() {
    const lv = this.focus;
    for (const fp of this.floors) {
      const above = lv !== "all" && fp.floor.level > lv;
      fp.group.visible = !above;
      const isFocus = lv !== "all" && fp.floor.level === lv;
      for (const l of fp.labels) l.visible = isFocus && this.showLabels;
    }
    this.house.children.forEach((c) => {
      if (c instanceof THREE.Group && c.children[0]?.userData.roof) c.visible = lv === "all";
    });
    this.setHovered(null);
    this.setCutaway(this.cut);
  }

  /** Construction sequence: month m of the build (null = finished). Returns what is happening. */
  setProgress(month: number | null): string {
    this.clearGroup(this.scaffold);
    if (this.beacon) this.beacon.visible = month !== null && month < 2;
    const n = this.floors.length;
    if (month === null) {
      if (this.plinth) this.plinth.visible = true;
      for (const fp of this.floors) {
        fp.group.visible = true;
        fp.structure.visible = fp.walls.visible = fp.interior.visible = true;
      }
      this.applyFocus();
      return "Complete";
    }
    if (this.plinth) this.plinth.visible = month >= 1.2;
    let doing = month < 0.6 ? "Site cleared, boundary surveyed" : month < 1.2 ? "Excavation and footings" : "Plinth beam and filling";
    for (let i = 0; i < n; i++) {
      const fp = this.floors[i];
      const s0 = 2 + i * 1.3;
      fp.group.visible = month >= s0;
      fp.structure.visible = month >= s0;
      fp.walls.visible = month >= s0 + 0.8;
      fp.interior.visible = month >= 2 + n * 1.3 + 1;
      for (const l of fp.labels) l.visible = false;
      if (month >= s0 && month < s0 + 1.3) {
        doing = `${fp.floor.label}: ${month < s0 + 0.8 ? "columns and roof slab" : "brickwork"}`;
        const plan = fp.floor.rooms;
        const xs = plan.map((r) => r.x + r.w),
          ys = plan.map((r) => r.y + r.d);
        const W = Math.max(...xs),
          D = Math.max(...ys);
        const sg = new THREE.BoxGeometry(W + 1.2, fp.height + 1, D + 1.2);
        const sc = new THREE.LineSegments(new THREE.EdgesGeometry(sg), new THREE.LineBasicMaterial({ color: COL.accent }));
        sc.position.copy(this.B(W / 2, D / 2, fp.base + (fp.height + 1) / 2));
        this.scaffold.add(sc);
      }
    }
    const end = 2 + n * 1.3;
    if (month >= end) doing = month < end + 1 ? "Plastering, plumbing and wiring" : month < end + 2 ? "Flooring, doors and windows" : "Painting and handover";
    this.house.children.forEach((c) => {
      if (c instanceof THREE.Group && c.children[0]?.userData.roof) c.visible = month >= end;
    });
    return doing;
  }

  totalMonths() {
    return 2 + this.floors.length * 1.3 + 2.6;
  }

  setIssues(pins: Pin[]) {
    this.clearGroup(this.pinG);
    for (const p of pins) {
      const fp = this.floors.find((f) => f.floor.level === p.floor);
      const y = p.floor < 0 ? 0.4 : (fp?.base ?? 0) + 1.6;
      const pos = p.plot ? this.P(p.x, p.y, y) : this.B(p.x, p.y, y);
      const el = document.createElement("button");
      el.title = p.title;
      if (p.label) {
        el.className = `twin-pin twin-pin-${p.status} twin-pin-lab`;
        el.style.setProperty("--lead", `${p.lead ?? 36}px`);
        const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c);
        const mark = p.status === "pass" ? "✓" : p.status === "fail" ? "✕" : "!";
        el.innerHTML = `<div class="pl"><span class="pl-card"><b>${p.n}</b><span><em>${esc(p.title)}</em><small>${mark} ${esc(p.label)}</small></span></span><i class="pl-line"></i><i class="pl-dot"></i></div>`;
      } else {
        el.className = `twin-pin twin-pin-${p.status}`;
        el.textContent = String(p.n);
      }
      const o = new CSS2DObject(el);
      o.position.copy(pos);
      o.userData.floor = p.floor;
      this.pinG.add(o);
    }
  }

  setPinsFloor(level: number | "all") {
    for (const o of this.pinG.children) {
      const f = o.userData.floor as number;
      o.visible = level === "all" || f === -1 || f === level;
    }
  }

  setSun(hour: number) {
    this.hour = hour;
    const at = this.at ?? { lat: 13, lng: 80 };
    const s = sunPosition(at.lat, at.lng, new Date("2026-12-21T00:00:00Z"), hour);
    const el = Math.max(4, s.elevation) * (Math.PI / 180);
    const rel = ((s.azimuth - this.bearing) * Math.PI) / 180;
    const dir = new THREE.Vector3(Math.sin(rel) * Math.cos(el), Math.sin(el), -Math.cos(rel) * Math.cos(el));
    this.sun.position.copy(dir.multiplyScalar(150));
    this.sun.target.position.set(0, 0, 0);
    const low = s.elevation < 12;
    this.sun.color.set(low ? 0xffc89a : 0xfff1dc);
    this.sun.intensity = s.elevation < 0 ? 0.2 : low ? 1.6 : 2.4;
    const k = Math.max(0, Math.min(1, (8 - s.elevation) / 12));
    this.night?.(k);
    // Dusk and night: the sky light fades and the whole picture darkens, so street lights and shop signs carry it.
    if (this.hemi) this.hemi.intensity = this.hemiBase * (1 - 0.82 * k);
    this.renderer.toneMappingExposure = 0.94 * (1 - 0.5 * k);
    this.scene.backgroundIntensity = 1 - 0.7 * k;
    if (this.trace?.on) this.invalidate();
    return s;
  }

  /** North arrow direction in world XZ. */
  north() {
    const b = (this.bearing * Math.PI) / 180;
    return { x: -Math.sin(b), z: -Math.cos(b) };
  }

  view(name: ViewName, dur = 1.4) {
    this.outlooking = false;
    const top = this.buildingTop();
    const size = Math.max(this.W, this.D);
    const t = new THREE.Vector3(0, Math.min(top * 0.4, 6), 0);
    const R = size * 0.95 + top * 0.8;
    const roadZ = -this.D / 2 - this.roadW / 2;
    const hy = this.street === "pattern" ? top + 6 : top * 0.55 + 2; // stay above the neighbours
    const presets: Record<ViewName, [THREE.Vector3, THREE.Vector3]> = {
      aerial: [new THREE.Vector3(R * 0.62, R * 0.95, -R * 1.0), t],
      top: [new THREE.Vector3(0, size * 1.55 + top, -0.8), new THREE.Vector3(0, 0, 0)],
      front: [new THREE.Vector3(0, hy, -R * 1.25), new THREE.Vector3(0, top * 0.45, 0)],
      // from behind, high enough to see over the back-to-back row
      rear: [new THREE.Vector3(0, this.street === "pattern" ? top + 13 : hy, R * (this.street === "pattern" ? 1.05 : 1.25)), new THREE.Vector3(0, top * 0.45, this.D * 0.15)],
      left: [new THREE.Vector3(R * 1.25, hy, 0), new THREE.Vector3(0, top * 0.45, 0)],
      right: [new THREE.Vector3(-R * 1.25, hy, 0), new THREE.Vector3(0, top * 0.45, 0)],
      // eye level, on the far footpath across the road, looking at the frontage
      street: [new THREE.Vector3(this.W * 0.35, 1.65, roadZ - this.roadW / 2 - 1.1), new THREE.Vector3(0, top * 0.42, -this.D / 2 + 2)],
      context: [new THREE.Vector3(70, 95, -120), new THREE.Vector3(0, 0, 0)],
      // from across the road, square to the frontage and a little above it
      hero: [new THREE.Vector3(this.W * 0.3, top + R * 0.72, -R * 1.75), new THREE.Vector3(0, top * 0.3, 0)],
      // high over the road, square to the plot: front strip, house and rear strip all in view
      survey: [new THREE.Vector3(this.W * 0.22, top + R * 1.12, -R * 0.98), new THREE.Vector3(0, top * 0.2, this.D * 0.05)],
    };
    const [pos, look] = presets[name];
    const fov = name === "street" ? 60 : 38;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.glideTo(pos, look, dur);
  }

  /** Cinematic: from the neighbourhood straight down onto the opened floor. */
  flyIn() {
    if (this.camera.fov !== 38) {
      this.camera.fov = 38;
      this.camera.updateProjectionMatrix();
    }
    // Start close enough that the street reads through the haze.
    if (this.street === "pattern") this.camera.position.set(55, 70, -95);
    else this.camera.position.set(140, 170, -230);
    this.controls.target.set(0, 0, 0);
    this.glideTo(new THREE.Vector3(0, Math.max(this.W, this.D) * 1.55 + this.buildingTop(), -0.8), new THREE.Vector3(0, 0, 0), 4.2);
  }


  private spin: { t0: number; dur: number; loop: boolean; mode: "orbit" | "look"; c: THREE.Vector3; r: number; h: number; a0: number; from: THREE.Vector3; fromT: THREE.Vector3 } | null = null;
  /**
   * 360°: "orbit" circles the whole house and its street at a three-quarter height;
   * "look" turns on the spot (at a window, on the terrace) for a full look around.
   * A drag, a view button or another glide stops it.
   */
  spin360(mode: "orbit" | "look" | null, opts: { dur?: number; loop?: boolean } = {}) {
    if (!mode) {
      this.spin = null;
      return;
    }
    this.stopTrace();
    this.glide = null;
    const now = performance.now();
    const from = this.camera.position.clone(),
      fromT = this.controls.target.clone();
    if (mode === "look") {
      const v = fromT.clone().sub(from);
      const r = Math.max(8, Math.hypot(v.x, v.z));
      this.spin = { t0: now, dur: opts.dur ?? 16, loop: !!opts.loop, mode, c: from.clone(), r, h: (v.y / Math.max(1e-3, Math.hypot(v.x, v.z))) * r, a0: Math.atan2(v.x, v.z), from, fromT };
    } else {
      this.outlooking = false;
      const top = this.buildingTop();
      const size = Math.max(this.W, this.D);
      const c = new THREE.Vector3(0, Math.min(top * 0.45, 5), 0);
      const r = size * 1.05 + top * 1.25 + 8;
      if (this.camera.fov !== 42) {
        this.camera.fov = 42;
        this.camera.updateProjectionMatrix();
      }
      // start from the side of the house the camera is on, so it never jumps
      this.spin = { t0: now, dur: opts.dur ?? 16, loop: !!opts.loop, mode, c, r, h: top + r * 0.38, a0: Math.atan2(from.x - c.x, from.z - c.z), from, fromT };
    }
    this.invalidate();
  }
  private stepSpin() {
    const sp = this.spin!;
    const el = (performance.now() - sp.t0) / 1000;
    let p = el / sp.dur;
    if (p >= 1 && !sp.loop) {
      p = 1;
      this.spin = null;
    }
    // ease the turn in and out (linear in the middle), and blend in from wherever the camera was
    const turn = sp.loop ? p : p < 0.08 ? (p * p) / 0.16 : p > 0.92 ? 1 - ((1 - p) * (1 - p)) / 0.16 : p;
    const a = sp.a0 + turn * Math.PI * 2;
    const k = Math.min(1, el / 1.6);
    const blend = k * k * (3 - 2 * k);
    if (sp.mode === "orbit") {
      const pos = new THREE.Vector3(sp.c.x + sp.r * Math.sin(a), sp.h, sp.c.z + sp.r * Math.cos(a));
      this.camera.position.lerpVectors(sp.from, pos, blend);
      this.controls.target.lerpVectors(sp.fromT, sp.c, blend);
    } else {
      this.camera.position.copy(sp.c);
      const t = new THREE.Vector3(sp.c.x + sp.r * Math.sin(a), sp.c.y + sp.h, sp.c.z + sp.r * Math.cos(a));
      this.controls.target.copy(t);
    }
    this.camera.lookAt(this.controls.target);
    this.dirty = Math.max(this.dirty, 1);
  }

  private vastuG: THREE.Mesh | null = null;
  /** A Vastu compass on the ground: the eight zones turned to true north, with what each zone suits. */
  setVastu(on: boolean) {
    if (this.vastuG) {
      this.vastuG.removeFromParent();
      (this.vastuG.material as THREE.MeshBasicMaterial).map?.dispose();
      this.vastuG.geometry.dispose();
      this.vastuG = null;
    }
    if (!on) return;
    const N = 1024,
      cv = document.createElement("canvas");
    cv.width = cv.height = N;
    const g = cv.getContext("2d")!;
    const c = N / 2,
      R = N * 0.48;
    const zones: [string, string, string, string][] = [
      ["N", "Kubera", "Living · entry", "rgba(80,170,255,.30)"],
      ["NE", "Ishanya", "Pooja · water", "rgba(90,220,200,.38)"],
      ["E", "Indra", "Entry · living", "rgba(120,220,140,.30)"],
      ["SE", "Agni", "Kitchen", "rgba(255,140,60,.38)"],
      ["S", "Yama", "Stairs · store", "rgba(230,100,90,.28)"],
      ["SW", "Nairutya", "Master bedroom", "rgba(200,140,90,.36)"],
      ["W", "Varuna", "Dining · study", "rgba(150,140,230,.28)"],
      ["NW", "Vayu", "Guest · toilet", "rgba(170,200,230,.32)"],
    ];
    zones.forEach(([dir, god, use, col], i) => {
      const a0 = ((i * 45 - 22.5 - 90) * Math.PI) / 180,
        a1 = ((i * 45 + 22.5 - 90) * Math.PI) / 180;
      g.beginPath();
      g.moveTo(c, c);
      g.arc(c, c, R, a0, a1);
      g.closePath();
      g.fillStyle = col;
      g.fill();
      g.strokeStyle = "rgba(255,255,255,.75)";
      g.lineWidth = 3;
      g.stroke();
      const am = (i * 45 - 90) * (Math.PI / 180);
      const tx = c + Math.cos(am) * R * 0.78,
        ty = c + Math.sin(am) * R * 0.78;
      g.save();
      g.translate(tx, ty);
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.shadowColor = "rgba(0,0,0,.6)";
      g.shadowBlur = 8;
      g.font = "700 46px Inter, Segoe UI, sans-serif";
      g.fillText(dir, 0, -14);
      g.font = "500 26px Inter, Segoe UI, sans-serif";
      g.fillText(god, 0, 18);
      g.font = "600 24px Inter, Segoe UI, sans-serif";
      g.fillText(use, 0, 48);
      g.restore();
    });
    g.beginPath();
    g.arc(c, c, R * 0.16, 0, Math.PI * 2);
    g.fillStyle = "rgba(255,220,120,.4)";
    g.fill();
    g.fillStyle = "#fff";
    g.font = "700 26px Inter, Segoe UI, sans-serif";
    g.textAlign = "center";
    g.fillText("Brahmasthan", c, c + 9);
    g.beginPath();
    g.arc(c, c, R, 0, Math.PI * 2);
    g.strokeStyle = "rgba(255,255,255,.9)";
    g.lineWidth = 6;
    g.stroke();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const size = Math.max(this.W, this.D) * 1.45;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.68, depthWrite: false, depthTest: false, toneMapped: false }));
    m.rotation.order = "YXZ";
    m.rotation.y = (this.bearing * Math.PI) / 180;
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.12;
    m.renderOrder = 50;
    this.scene.add(m);
    this.vastuG = m;
  }

  private outlooking = false;
  /**
   * What the family will see from home: stand just outside a window (or on the
   * terrace) at eye height and look out at the real street, at any hour.
   */
  outlook(name: "front" | "rear" | "terrace" | null, dur = 2.4) {
    this.outlooking = !!name;
    if (!name) return this.view("aerial");
    const homes = this.floors.filter((f) => f.floor.use === "home");
    const fp = homes.find((f) => f.floor.level === 1) ?? homes[0] ?? this.floors[0];
    if (!fp) return;
    let w = 0,
      d = 0;
    for (const f of this.floors) for (const r of f.floor.rooms) {
      w = Math.max(w, r.x + r.w);
      d = Math.max(d, r.y + r.d);
    }
    const roof = this.floors.find((f) => f.floor.use === "terrace");
    const terraceEye = (roof ? roof.base : this.buildingTop()) + 1.6;
    const eye = fp.base + 1.5;
    const [pos, look] =
      name === "front"
        ? [this.B(w * 0.5, -0.7, eye), this.B(w * 0.5, -30, eye - 1.2)]
        : name === "rear"
          ? [this.B(w * 0.5, d + 0.7, eye), this.B(w * 0.5, d + 30, eye - 1.2)]
          : [this.B(w * 0.5, 0.9, terraceEye), this.B(w * 0.5, -40, terraceEye - 3.5)];
    if (this.camera.fov !== 64) {
      this.camera.fov = 64;
      this.camera.updateProjectionMatrix();
    }
    this.glideTo(pos, look, dur);
  }

  /** Walk into a room: eye level, looking along its longest side. */
  dive(level: number, roomId: string) {
    const fp = this.floors.find((f) => f.floor.level === level);
    const r = fp?.floor.rooms.find((x) => x.id === roomId);
    if (!fp || !r) return;
    const eye = fp.base + 1.55;
    const alongX = r.w >= r.d;
    const a = alongX ? this.B(r.x + 0.35, r.y + r.d / 2, eye) : this.B(r.x + r.w / 2, r.y + 0.35, eye);
    const b = alongX ? this.B(r.x + r.w, r.y + r.d / 2, eye - 0.3) : this.B(r.x + r.w / 2, r.y + r.d, eye - 0.3);
    this.glideTo(a, b, 2.2);
  }

  private glideTo(pos: THREE.Vector3, look: THREE.Vector3, dur: number) {
    this.spin = null;
    this.glide = { from: this.camera.position.clone(), to: pos, lf: this.controls.target.clone(), lt: look, t0: performance.now(), dur };
  }

  private buildingTop() {
    let top = 0;
    for (const f of this.floors) top = Math.max(top, f.base + f.height);
    return top || 8;
  }

  /** The building and plot (optionally the street around it) as a binary glTF for any 3D tool. */
  async exportGLB(withContext: boolean): Promise<Blob> {
    const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
    const root = new THREE.Group();
    root.name = "Prach project";
    const add = (g: THREE.Object3D, name: string) => {
      const c = new THREE.Group();
      c.name = name;
      g.traverse((o) => {
        if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.visible && (o.material as THREE.Material).opacity !== 0) {
          o.updateWorldMatrix(true, false);
          const m = new THREE.Mesh(o.geometry, o.material);
          m.applyMatrix4(o.matrixWorld);
          c.add(m);
        }
      });
      root.add(c);
    };
    const was = this.focus;
    this.setFocus("all", this.showLabels);
    add(this.house, "Building");
    add(this.plotG, "Plot and compound wall");
    if (withContext) add(this.world, "Street context (OpenStreetMap)");
    this.setFocus(was, this.showLabels);
    const out = (await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer;
    return new Blob([out], { type: "model/gltf-binary" });
  }

  /** Render named views without moving the live camera; returns JPEG data URLs. */
  stills(names: ViewName[], width = 640, opts: { depth?: boolean } = {}): Record<string, string> {
    const out: Record<string, string> = {};
    const pos = this.camera.position.clone(),
      tgt = this.controls.target.clone(),
      glide = this.glide,
      fov0 = this.camera.fov,
      focus0 = this.focus;
    this.setFocus("all", false);
    const c = document.createElement("canvas");
    const h = Math.round((width * this.canvas.height) / Math.max(1, this.canvas.width));
    c.width = width;
    c.height = h;
    const g = c.getContext("2d")!;
    const draw = () => (this.composer ? this.composer.render() : this.renderer.render(this.scene, this.camera));
    for (const n of names) {
      this.glide = null;
      this.view(n, 0);
      const gl = this.glide as { to: THREE.Vector3; lt: THREE.Vector3 } | null;
      if (!gl) continue;
      this.camera.position.copy(gl.to);
      this.camera.lookAt(gl.lt);
      draw();
      g.drawImage(this.canvas, 0, 0, width, h);
      out[n] = c.toDataURL("image/jpeg", 0.86);
      if (opts.depth) {
        // Linear depth (near = white), for depth-guided image models.
        const dist = gl.to.distanceTo(gl.lt);
        const dn = Math.max(0.5, dist * 0.35),
          df = dist * 3.2;
        const dm = new THREE.ShaderMaterial({
          uniforms: { dn: { value: dn }, df: { value: df } },
          vertexShader: `varying float vz;
            void main() {
              vec4 p = vec4(position, 1.0);
              #ifdef USE_INSTANCING
                p = instanceMatrix * p;
              #endif
              vec4 mv = modelViewMatrix * p;
              vz = -mv.z;
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: `uniform float dn; uniform float df; varying float vz;
            void main() { float d = clamp((vz - dn) / (df - dn), 0.0, 1.0); gl_FragColor = vec4(vec3(pow(1.0 - d, 1.4)), 1.0); }`,
        });
        const bg = this.scene.background,
          fog = this.scene.fog,
          tm = this.renderer.toneMapping;
        this.scene.background = new THREE.Color(0x000000);
        this.scene.fog = null;
        this.scene.overrideMaterial = dm;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.render(this.scene, this.camera);
        g.drawImage(this.canvas, 0, 0, width, h);
        out[`${n}:depth`] = c.toDataURL("image/png");
        this.scene.overrideMaterial = null;
        this.scene.background = bg;
        this.scene.fog = fog;
        this.renderer.toneMapping = tm;
        dm.dispose();
      }
    }
    this.setFocus(focus0, this.showLabels);
    this.glide = glide;
    this.camera.fov = fov0;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(pos);
    this.controls.target.copy(tgt);
    this.camera.lookAt(tgt);
    draw();
    return out;
  }

  snapshot(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  private clearGroup(g: THREE.Group) {
    for (const c of [...g.children]) {
      g.remove(c);
      c.traverse((o) => {
        if (o instanceof CSS2DObject) o.element.remove();
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
      });
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.canvas.removeEventListener("click", this.onClick);
    for (const g of [this.world, this.plotG, this.house, this.overlay, this.pinG, this.scaffold]) this.clearGroup(g);
    this.controls.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    this.trace?.dispose();
    this.labelLayer.innerHTML = "";
  }
}

// ── helpers ──
function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function insideXZ(p: THREE.Vector3, poly: THREE.Vector3[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) c = !c;
  }
  return c;
}

function gridStops(len: number, step: number) {
  const n = Math.max(1, Math.round(len / step));
  return Array.from({ length: n + 1 }, (_, i) => (i * len) / n);
}

function placed(t: TwinScene, m: THREE.Mesh, x: number, y: number, base: number) {
  const h = (m.geometry as THREE.BoxGeometry).parameters.height;
  const p = t.B(x, y, base + h / 2);
  m.position.copy(p);
  return m;
}

/** Walls around one room, with door gaps and windows on outer walls. */
function roomWalls(t: TwinScene, r: Room, W: number, D: number, doors: Seg[], base: number, h: number, out: THREE.Group, windows: boolean) {
  const e = 0.03;
  const wm = mat(COL.wall, { roughness: 0.9 });
  const glass = mat(COL.glass, { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55 });
  const frame = mat(0x6b5a4a, { roughness: 0.6 });
  const o = t.open;
  const edges: { a: [number, number]; b: [number, number]; ext: boolean; open: boolean; inward: [number, number] }[] = [
    { a: [r.x, r.y], b: [r.x + r.w, r.y], ext: r.y < e, open: o.front, inward: [0, 1] },
    { a: [r.x + r.w, r.y], b: [r.x + r.w, r.y + r.d], ext: Math.abs(r.x + r.w - W) < e, open: o.right, inward: [-1, 0] },
    { a: [r.x, r.y + r.d], b: [r.x + r.w, r.y + r.d], ext: Math.abs(r.y + r.d - D) < e, open: o.rear, inward: [0, -1] },
    { a: [r.x, r.y], b: [r.x, r.y + r.d], ext: r.x < e, open: o.left, inward: [1, 0] },
  ];
  const winKinds: RoomKind[] = ["living", "dining", "bedroom", "kitchen", "shop", "pooja"];
  for (const ed of edges) {
    const th = ed.ext ? WALL_EXT : WALL_INT;
    const horiz = ed.a[1] === ed.b[1];
    const L = horiz ? ed.b[0] - ed.a[0] : ed.b[1] - ed.a[1];
    // gaps from doors on this edge
    const gaps: [number, number, "door" | "win"][] = [];
    for (const d of doors) {
      const dh = Math.abs(d.y1 - d.y2) < e;
      if (dh !== horiz) continue;
      if (horiz ? Math.abs(d.y1 - ed.a[1]) > e : Math.abs(d.x1 - ed.a[0]) > e) continue;
      const s0 = horiz ? Math.min(d.x1, d.x2) - ed.a[0] : Math.min(d.y1, d.y2) - ed.a[1];
      const s1 = horiz ? Math.max(d.x1, d.x2) - ed.a[0] : Math.max(d.y1, d.y2) - ed.a[1];
      if (s1 <= 0 || s0 >= L) continue;
      gaps.push([Math.max(0, s0), Math.min(L, s1), "door"]);
    }
    if (windows && ed.ext && ed.open && L > 1.6) {
      const isWc = r.kind === "toilet";
      if (winKinds.includes(r.kind) || isWc) {
        const ww = isWc ? 0.6 : Math.min(2.0, L * 0.45);
        // centre it, or slide it clear of a door on the same wall
        for (const c of [L / 2, L * 0.72, L * 0.28]) {
          if (c - ww / 2 < 0.3 || c + ww / 2 > L - 0.3) continue;
          if (gaps.some((g) => g[0] < c + ww / 2 + 0.2 && g[1] > c - ww / 2 - 0.2)) continue;
          gaps.push([c - ww / 2, c + ww / 2, "win"]);
          break;
        }
      }
    }
    gaps.sort((a, b) => a[0] - b[0]);
    const pieces: [number, number, number, number][] = []; // s0, s1, y0, y1
    let s = 0;
    for (const g of gaps) {
      if (g[0] > s) pieces.push([s, g[0], 0, h]);
      if (g[2] === "door") pieces.push([g[0], g[1], 2.1, h]);
      else {
        const wc = r.kind === "toilet";
        const sill = wc ? 1.8 : 0.9,
          head = 2.1;
        pieces.push([g[0], g[1], 0, sill]);
        pieces.push([g[0], g[1], head, h]);
        // glass + frame
        const mid = (g[0] + g[1]) / 2;
        const gl = new THREE.Mesh(new THREE.BoxGeometry(horiz ? g[1] - g[0] : 0.03, head - sill, horiz ? 0.03 : g[1] - g[0]), glass);
        const off = ed.ext ? th / 2 : th / 2;
        const px = horiz ? ed.a[0] + mid : ed.a[0] + ed.inward[0] * off;
        const py = horiz ? ed.a[1] + ed.inward[1] * off : ed.a[1] + mid;
        gl.position.copy(t.B(px, py, base + sill + (head - sill) / 2));
        out.add(gl);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(horiz ? g[1] - g[0] + 0.08 : th + 0.02, 0.06, horiz ? th + 0.02 : g[1] - g[0] + 0.08), frame);
        fr.position.copy(t.B(px, py, base + sill + 0.03));
        out.add(fr);
        // sunshade (chajja) over outer windows, as on most Indian houses
        if (ed.ext && r.kind !== "toilet") {
          const proj = 0.45;
          const ch = new THREE.Mesh(new THREE.BoxGeometry(horiz ? g[1] - g[0] + 0.3 : proj, 0.07, horiz ? proj : g[1] - g[0] + 0.3), wm);
          const cx = horiz ? px : ed.a[0] - ed.inward[0] * (proj / 2);
          const cy = horiz ? ed.a[1] - ed.inward[1] * (proj / 2) : py;
          ch.position.copy(t.B(cx, cy, base + head + 0.12));
          ch.castShadow = true;
          out.add(ch);
        }
      }
      s = Math.max(s, g[1]);
    }
    if (s < L) pieces.push([s, L, 0, h]);
    for (const [a, b, y0, y1] of pieces) {
      if (b - a < 0.02 || y1 - y0 < 0.02) continue;
      const len = b - a;
      const off = th / 2;
      const mid = a + len / 2;
      const px = horiz ? ed.a[0] + mid : ed.a[0] + ed.inward[0] * off;
      const py = horiz ? ed.a[1] + ed.inward[1] * off : ed.a[1] + mid;
      const m = new THREE.Mesh(new THREE.BoxGeometry(horiz ? len : th, y1 - y0, horiz ? th : len), wm);
      m.position.copy(t.B(px, py, base + y0 + (y1 - y0) / 2));
      m.castShadow = true;
      m.receiveShadow = true;
      out.add(m);
    }
  }
}

/** Simple furniture so every room reads at a glance from above. */
function furnish(t: TwinScene, r: Room, base: number, out: THREE.Group, level: number) {
  const R = rng(Math.round((r.x + 1) * 97 + (r.y + 1) * 131 + level * 7));
  const add = (w: number, h: number, d: number, color: number, x: number, y: number, z = 0, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, opts));
    m.position.copy(t.B(x, y, base + z + h / 2));
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
    return m;
  };
  const cx = r.x + r.w / 2,
    cy = r.y + r.d / 2;
  const fabric = [0xd4764e, 0x9fb39a, 0x3e4a5c, 0xc9a96e][Math.floor(R() * 4)];
  switch (r.kind) {
    case "bedroom": {
      const bw = Math.min(1.8, r.w - 0.9),
        bd = Math.min(2.0, r.d - 1.0);
      if (bw < 1 || bd < 1.5) break;
      const by = r.y + r.d - 0.15 - bd / 2;
      add(bw, 0.42, bd, 0x8b5e3c, cx, by);
      add(bw - 0.1, 0.14, bd - 0.25, 0xf7f3ec, cx, by + 0.08, 0.42);
      add(bw - 0.1, 0.06, bd * 0.45, fabric, cx, by - bd * 0.2, 0.56);
      add(0.5, 0.12, 0.32, 0xffffff, cx - bw / 4, by + bd / 2 - 0.3, 0.56);
      add(0.5, 0.12, 0.32, 0xffffff, cx + bw / 4, by + bd / 2 - 0.3, 0.56);
      add(0.45, 0.5, 0.4, 0x8b5e3c, cx - bw / 2 - 0.3, r.y + r.d - 0.35);
      if (r.w > 2.6) add(Math.min(1.8, r.w - 0.6), 2.1, 0.6, 0xe9e1d4, cx, r.y + 0.42);
      add(Math.min(2, r.w * 0.6), 0.01, 1.4, 0xe2d6c3, cx, by - bd / 2 - 0.5);
      break;
    }
    case "living": {
      const sw = Math.min(2.6, r.w - 1);
      if (sw < 1.2) break;
      const sy = r.y + r.d - 0.6;
      add(sw, 0.42, 0.9, fabric, cx, sy);
      add(sw, 0.35, 0.18, fabric, cx, sy + 0.38, 0.42);
      if (r.w > 3.2) add(0.9, 0.42, 1.6, fabric, cx - sw / 2 + 0.45, sy - 1.1);
      add(1.1, 0.4, 0.6, 0x8b5e3c, cx, sy - 1.3);
      add(Math.min(2.4, r.w * 0.6), 0.01, 1.8, 0xe8dcc7, cx, sy - 1.2);
      add(Math.min(2, r.w - 1), 0.5, 0.42, 0x3b3b40, cx, r.y + 0.35);
      add(0.5, 0.5, 0.5, 0x6f8f5a, r.x + 0.45, r.y + 0.45, 0, { roughness: 1 });
      break;
    }
    case "dining": {
      const tw = Math.min(1.6, r.w - 1.2),
        td = 0.9;
      if (tw < 0.8) break;
      add(tw, 0.06, td, 0x8b5e3c, cx, cy, 0.72);
      add(0.08, 0.72, 0.08, 0x8b5e3c, cx - tw / 2 + 0.1, cy - td / 2 + 0.1);
      add(0.08, 0.72, 0.08, 0x8b5e3c, cx + tw / 2 - 0.1, cy + td / 2 - 0.1);
      const n = tw > 1.3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const x = cx - tw / 2 + ((i + 0.5) * tw) / n;
        add(0.42, 0.45, 0.42, 0xf1ebe1, x, cy - td / 2 - 0.3);
        add(0.42, 0.45, 0.42, 0xf1ebe1, x, cy + td / 2 + 0.3);
      }
      break;
    }
    case "kitchen": {
      add(r.w - 0.3, 0.88, 0.6, 0xf3efe8, cx, r.y + r.d - 0.4);
      add(r.w - 0.3, 0.04, 0.62, 0x3a3a3f, cx, r.y + r.d - 0.4, 0.88);
      add(0.6, 0.88, Math.max(0.6, r.d - 1.4), 0xf3efe8, r.x + 0.4, cy - 0.2);
      add(0.62, 0.04, Math.max(0.6, r.d - 1.4), 0x3a3a3f, r.x + 0.4, cy - 0.2, 0.88);
      add(0.7, 1.8, 0.65, 0xdcdcdc, r.x + r.w - 0.5, r.y + 0.45, 0, { metalness: 0.4, roughness: 0.4 });
      break;
    }
    case "toilet": {
      add(0.4, 0.42, 0.65, 0xffffff, r.x + 0.35, r.y + r.d - 0.45);
      add(0.5, 0.82, 0.4, 0xffffff, r.x + r.w - 0.4, r.y + 0.35);
      if (r.d > 2) add(r.w - 0.2, 0.03, 0.9, 0xbfd3da, cx, r.y + r.d / 2);
      break;
    }
    case "parking": {
      if (r.w < 2.4 || r.d < 4.5) {
        if (r.w >= 1.2 && r.d >= 2) for (let i = 0; i < Math.min(3, Math.floor(r.d / 1.2)); i++) add(0.6, 0.9, 1.7, [0x3e4a5c, 0xd4764e, 0x6b6f78][i % 3], cx, r.y + 0.9 + i * 1.2, 0.1);
        break;
      }
      const nCars = Math.max(1, Math.min(3, Math.floor(r.w / 2.6)));
      for (let i = 0; i < nCars; i++) {
        const x = r.x + ((i + 0.5) * r.w) / nCars;
        const col = [0xb23a3a, 0xeeeeee, 0x2f3f5f, 0x6b6f78][(i + Math.floor(R() * 4)) % 4];
        add(1.75, 0.75, 4.1, col, x, r.y + 2.4, 0.18, { metalness: 0.5, roughness: 0.35 });
        add(1.5, 0.55, 2.1, 0x2a3340, x, r.y + 2.6, 0.93, { metalness: 0.3, roughness: 0.2 });
      }
      break;
    }
    case "courtyard": {
      add(0.5, 0.5, 0.5, 0xb9734f, cx, cy, 0, { roughness: 1 });
      const tulsi = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), mat(0x6f9a52, { flatShading: true }));
      tulsi.position.copy(t.B(cx, cy, base + 0.85));
      tulsi.castShadow = true;
      out.add(tulsi);
      break;
    }
    case "stair": {
      const n = 9;
      const half = r.w / 2;
      const run = Math.max(1.5, r.d - 1.1);
      const rise = 1.5 / n;
      for (let i = 0; i < n; i++) {
        add(half - 0.08, rise * (i + 1), run / n, 0xe3dbcc, r.x + half / 2, r.y + 0.1 + (i + 0.5) * (run / n));
        add(half - 0.08, 1.5 + rise * (i + 1), run / n, 0xe3dbcc, r.x + half + half / 2, r.y + run + 0.1 - (i + 0.5) * (run / n));
      }
      add(r.w - 0.1, 1.5, r.d - run - 0.15, 0xe3dbcc, cx, r.y + run + 0.1 + (r.d - run - 0.15) / 2);
      break;
    }
    case "pooja": {
      add(Math.min(1.2, r.w - 0.3), 0.9, 0.4, 0xc69a4a, cx, r.y + r.d - 0.3);
      break;
    }
    case "utility": {
      add(0.6, 0.85, 0.6, 0xf5f5f5, r.x + 0.4, r.y + 0.4);
      break;
    }
    case "foyer":
    case "passage": {
      if (r.w > 1.2 && r.d > 0.9) add(Math.min(1.6, r.w - 0.4), 0.01, Math.min(0.7, r.d - 0.2), 0xd4764e, cx, cy);
      break;
    }
  }
}
