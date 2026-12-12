/**
 * Live photoreal "Photo mode": when the camera rests, the same three.js scene is path traced on the
 * GPU (WebGPU, three-gpu-pathtracer) into a canvas laid over the WebGL view. Light bounces off
 * walls and road, shadows soften with distance, car paint and glass reflect the street. The image
 * starts grainy and sharpens over a few seconds; any camera move hides it and normal drawing resumes.
 *
 * The libraries load on first use only, so pages that never show the street pay nothing.
 */
import * as THREE from "three";

type Tracer = {
  setScene: (s: THREE.Scene, c: THREE.Camera) => Promise<void>;
  updateCamera: () => void;
  updateLights: () => void;
  updateEnvironment: () => void;
  updateMaterials: () => void;
  renderSample: () => void;
  reset?: () => void;
  dispose: () => void;
  maxSamples: number;
  maxBounces: number;
  minSamples: number;
  renderDelay: number;
  fadeDuration: number;
  filterGlossyFactor: number;
  pause: boolean;
  addEventListener: (t: string, f: (e: { stage?: string; samples?: { avg: number } }) => void) => void;
};
type GpuRenderer = {
  init: () => Promise<unknown>;
  setSize: (w: number, h: number, s?: boolean) => void;
  setPixelRatio: (r: number) => void;
  dispose: () => void;
  toneMapping: THREE.ToneMapping;
  toneMappingExposure: number;
  outputColorSpace: string;
  domElement: HTMLCanvasElement;
};

/**
 * The GPU BVH packs a geometry's group index into 7 bits, so a mesh drawn as hundreds of groups
 * (the neighbour blocks: one group per wall run, two materials) cannot be traced as is. Trace a
 * copy with one group per material instead; same triangles, just reordered.
 */
const regrouped = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function fewerGroups(g: THREE.BufferGeometry) {
  let r = regrouped.get(g);
  if (r) return r;
  const src = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i);
  const byMat = new Map<number, number[]>();
  for (const gr of g.groups) {
    const m = gr.materialIndex ?? 0;
    const out = byMat.get(m) ?? [];
    const end = Math.min(src.length, gr.start + gr.count);
    for (let i = gr.start; i < end; i++) out.push(src[i]);
    byMat.set(m, out);
  }
  r = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) r.setAttribute(k, a);
  const idx: number[] = [];
  for (const [m, list] of [...byMat].sort((a, b) => a[0] - b[0])) {
    r.addGroup(idx.length, list.length, m);
    for (const v of list) idx.push(v);
  }
  r.setIndex(idx);
  regrouped.set(g, r);
  return r;
}

export const traceSupported = () => typeof navigator !== "undefined" && "gpu" in navigator;

export class TwinTracer {
  readonly canvas: HTMLCanvasElement;
  private badge: HTMLDivElement;
  private vignette: HTMLDivElement;
  private renderer: GpuRenderer | null = null;
  private tracer: Tracer | null = null;
  private sky: (THREE.Texture & { update: () => void; topColor: THREE.Color; bottomColor: THREE.Color; exponent: number }) | null = null;
  private loading: Promise<boolean> | null = null;
  /** Bumped on every stop so a slow start that finishes late does nothing. */
  private run = 0;
  on = false;
  samples = 0;
  failed = false;

  constructor(private host: HTMLElement, after: HTMLElement) {
    const c = document.createElement("canvas");
    c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:0;transition:opacity .45s ease;";
    after.insertAdjacentElement("afterend", c);
    this.canvas = c;
    const b = document.createElement("div");
    b.style.cssText =
      "position:absolute;left:12px;bottom:12px;pointer-events:none;opacity:0;transition:opacity .3s;font:500 11px/1 ui-sans-serif,system-ui;letter-spacing:.02em;color:#fff;background:rgba(20,18,16,.55);padding:6px 9px;border-radius:999px;backdrop-filter:blur(6px);";
    // A lens falls off toward the corners; a faint vignette over the traced picture reads as a photograph.
    const v = document.createElement("div");
    v.style.cssText = "position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .45s ease;background:radial-gradient(ellipse at 50% 46%,transparent 58%,rgba(10,8,6,.22) 100%);";
    c.insertAdjacentElement("afterend", v);
    this.vignette = v;
    v.insertAdjacentElement("afterend", b);
    this.badge = b;
  }

  private async load() {
    if (this.failed) return false;
    try {
      const W = await import("three/webgpu");
      const PT = await import("three-gpu-pathtracer/webgpu");
      const { GradientEquirectTexture } = await import("three-gpu-pathtracer");
      const r = new (W as unknown as { WebGPURenderer: new (o: object) => GpuRenderer }).WebGPURenderer({ canvas: this.canvas, antialias: false, alpha: false });
      await r.init();
      // AgX, like Blender's default view: highlights roll off the way a camera's do, colours stay neutral.
      r.toneMapping = THREE.AgXToneMapping;
      r.toneMappingExposure = 1.15;
      r.outputColorSpace = THREE.SRGBColorSpace;
      const t = new (PT as unknown as { WebGPUPathTracer: new (r: GpuRenderer) => Tracer }).WebGPUPathTracer(r);
      t.maxBounces = 5;
      t.maxSamples = 600;
      t.minSamples = 1;
      t.renderDelay = 0;
      t.fadeDuration = 0;
      t.filterGlossyFactor = 0.5;
      // Needs GPU timestamp queries, which this renderer does not request: off, so no console warning.
      (t as unknown as { adaptiveFrameBudget: boolean }).adaptiveFrameBudget = false;
      t.addEventListener("progress", (e) => {
        if (e.samples) this.samples = e.samples.avg;
      });
      const sky = new GradientEquirectTexture(256) as unknown as NonNullable<TwinTracer["sky"]>;
      this.sky = sky;
      this.renderer = r;
      this.tracer = t;
      return true;
    } catch (err) {
      console.warn("[prach] photo mode unavailable:", err);
      this.failed = true;
      return false;
    }
  }

  private size() {
    if (!this.renderer) return;
    const w = this.host.clientWidth || 800,
      h = this.host.clientHeight || 600;
    // Path tracing cost grows with pixels; 1.25x keeps it sharp without halving the speed.
    this.renderer.setPixelRatio(Math.min(1.25, window.devicePixelRatio));
    this.renderer.setSize(w, h, false);
  }

  /** Begin tracing the scene from the camera as it is now. Resolves false if stopped meanwhile. */
  async start(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sky: { top: number; bottom: number; intensity: number }) {
    const id = ++this.run;
    this.loading ??= this.load();
    if (!(await this.loading) || id !== this.run || !this.tracer || !this.sky) return false;
    this.size();
    this.sky.topColor.set(sky.top);
    this.sky.bottomColor.set(sky.bottom);
    this.sky.exponent = 1.6;
    this.sky.update();
    // The WebGL view lights with a prefiltered room map the GPU tracer cannot read; trace against an
    // open sky instead (it is also what a real street sees), then put the room map back.
    const env = scene.environment,
      envI = scene.environmentIntensity,
      fog = scene.fog;
    scene.environment = this.sky;
    scene.environmentIntensity = sky.intensity;
    scene.fog = null;
    this.samples = 0;
    const swapped: [THREE.Mesh, THREE.BufferGeometry][] = [];
    // The tracer clones textures, and a clone copies userData through JSON; some of ours point back
    // at themselves. Park that data for the copy.
    const parked = new Map<THREE.Texture, Record<string, unknown>>();
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // Faint see-through overlays (allowed volume, hover boxes) read as fog in a traced picture.
      const mm = m.material as THREE.Material;
      if (m.visible && !Array.isArray(m.material) && mm.transparent && mm.opacity < 0.5) {
        hidden.push(m);
        m.visible = false;
        return;
      }
      if (m.geometry.groups.length > 64) {
        swapped.push([m, m.geometry]);
        m.geometry = fewerGroups(m.geometry);
      }
      for (const mat of Array.isArray(m.material) ? m.material : [m.material])
        for (const v of Object.values(mat)) {
          const tex = v as THREE.Texture;
          if (tex?.isTexture && !parked.has(tex) && Object.keys(tex.userData).length) {
            parked.set(tex, tex.userData);
            tex.userData = {};
          }
        }
    });
    const t0 = performance.now();
    try {
      await this.tracer.setScene(scene, camera);
      // A repeat setScene on the same scene keeps its first lights, sky and materials; the sun, the
      // hour and the shop lights may have changed since, so read them again (sky still swapped in).
      this.tracer.updateEnvironment();
      this.tracer.updateLights();
      this.tracer.updateMaterials();
    } catch (err) {
      console.warn("[prach] photo mode scene failed:", err);
      this.failed = true;
      return false;
    } finally {
      for (const [m, g] of swapped) m.geometry = g;
      for (const [tex, u] of parked) tex.userData = u;
      for (const o of hidden) o.visible = true;
      scene.environment = env;
      scene.environmentIntensity = envI;
      scene.fog = fog;
    }
    if (id !== this.run) return false;
    (window as unknown as { __prachTraceBuildMs?: number }).__prachTraceBuildMs = Math.round(performance.now() - t0);
    this.tracer.updateCamera();
    this.tracer.pause = false;
    this.on = true;
    return true;
  }

  /** One step of refinement; call every animation frame while on. */
  frame() {
    if (!this.on || !this.tracer) return;
    this.tracer.renderSample();
    if (this.samples >= 2) this.canvas.style.opacity = this.vignette.style.opacity = "1";
    const s = Math.floor(this.samples);
    this.badge.textContent = s >= 600 ? "Path traced · done" : `Path tracing · ${s} samples`;
    this.badge.style.opacity = s >= 2 ? "1" : "0";
  }

  stop() {
    this.run++;
    if (!this.on) return;
    this.on = false;
    if (this.tracer) this.tracer.pause = true;
    this.canvas.style.transition = "opacity .12s ease";
    this.canvas.style.opacity = this.vignette.style.opacity = "0";
    this.badge.style.opacity = "0";
    setTimeout(() => (this.canvas.style.transition = "opacity .45s ease"), 150);
  }

  dispose() {
    this.stop();
    this.tracer?.dispose();
    this.renderer?.dispose();
    this.sky?.dispose();
    this.canvas.remove();
    this.vignette.remove();
    this.badge.remove();
  }
}
