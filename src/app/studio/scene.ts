"use client";

import type { Cartesian3, Cesium3DTileset, CustomDataSource, Entity, Viewer } from "cesium";
import type { CesiumNS } from "@/lib/cesium";
import { local, type LatLng } from "@/lib/site/geo";
import type { Neighbour } from "@/lib/site/osm";
import type { Feasibility, Proposal } from "@/lib/site/feasibility";
import { PLINTH_M, STILT_HEIGHT_M } from "@/lib/rules/engine";

/**
 * Everything imperative about the studio's 3D world lives here: the Google
 * photoreal city, the plot, the proposed / sanctioned / as-built massing, the
 * scan point cloud, camera views, sun study and the "clear the site" X-ray.
 * React owns the state; this class just draws it.
 */

export interface Plot {
  at: LatLng; // plot centre
  bearing: number; // direction the front faces (towards the road)
  width: number;
  depth: number;
  groundM: number; // ellipsoid height of street level
  roadWidthM: number;
}

export type ViewName = "aerial" | "front" | "back" | "side1" | "side2" | "top" | "street";
export type Highlight = "front" | "rear" | "side1" | "side2" | "height" | "floors" | "road" | "fsi" | "site" | null;

export interface AsBuilt {
  storeys: number;
  rooftop: "none" | "parapet_only" | "room" | "partial_floor" | "unclear";
  groundCommercial: boolean;
  setbacks: { front: number; rear: number; side1: number; side2: number };
  deviations: { id: string; title: string; target: Highlight }[];
}

const CY = "#45e0ea";
const ROSE = "#ff5c84";
const AMBER = "#ffc76b";
const MINT = "#3df0b2";
const SAFFRON = "#ffa24a";
const VIOLET = "#8c6cff";

type Rect = { x0: number; x1: number; y0: number; y1: number };

export class StudioScene {
  readonly C: CesiumNS;
  readonly viewer: Viewer;
  tileset: Cesium3DTileset | null = null;
  private ds: { city: CustomDataSource; plot: CustomDataSource; mass: CustomDataSource; ghost: CustomDataSource; fx: CustomDataSource };
  private cityToken = 0;
  private pad: Entity | null = null;
  /** Fraction of the view range to shift the aim point right (0 on phones). */
  panelShift = 0;
  private plot: Plot | null = null;
  private growth = 1;
  private raf = 0;
  private orbitOn = false;
  private orbitHeading = 0;
  private clipped = false;
  private destroyed = false;
  onPick?: (p: LatLng, heightM: number) => void;
  onOrbitStop?: () => void;

  private constructor(C: CesiumNS, container: HTMLElement) {
    this.C = C;
    this.viewer = new C.Viewer(container, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      globe: false,
      baseLayer: false,
      shadows: false,
      msaaSamples: 4,
    });
    const s = this.viewer.scene;
    if (s.skyAtmosphere) s.skyAtmosphere.show = true;
    s.backgroundColor = C.Color.fromCssColorString("#05060e");
    s.highDynamicRange = false;
    s.postProcessStages.fxaa.enabled = true;
    this.viewer.resolutionScale = Math.min(window.devicePixelRatio || 1, 1.6);
    this.viewer.shadowMap.softShadows = true;
    this.viewer.shadowMap.size = 2048;
    this.viewer.shadowMap.darkness = 0.45;
    this.viewer.shadowMap.maximumDistance = 600;
    this.viewer.clock.shouldAnimate = false;

    const mk = (n: string) => {
      const d = new C.CustomDataSource(n);
      this.viewer.dataSources.add(d);
      return d;
    };
    this.ds = { city: mk("city"), plot: mk("plot"), ghost: mk("ghost"), mass: mk("mass"), fx: mk("fx") };

    s.camera.setView({ destination: C.Cartesian3.fromDegrees(80.24, 12.6, 14_000_000) });

    const h = new C.ScreenSpaceEventHandler(s.canvas);
    h.setInputAction((e: { position: InstanceType<CesiumNS["Cartesian2"]> }) => {
      if (!this.onPick || !s.pickPositionSupported) return;
      const c = s.pickPosition(e.position);
      if (!c) return;
      const g = C.Cartographic.fromCartesian(c);
      this.onPick({ lat: C.Math.toDegrees(g.latitude), lng: C.Math.toDegrees(g.longitude) }, g.height);
    }, C.ScreenSpaceEventType.LEFT_CLICK);
    h.setInputAction(() => this.stopOrbit(), C.ScreenSpaceEventType.LEFT_DOWN);
    h.setInputAction(() => this.stopOrbit(), C.ScreenSpaceEventType.RIGHT_DOWN);
    h.setInputAction(() => this.stopOrbit(), C.ScreenSpaceEventType.WHEEL);
  }

  static async create(C: CesiumNS, container: HTMLElement, key: string) {
    const sc = new StudioScene(C, container);
    const ts = await C.createGooglePhotorealistic3DTileset({ key, onlyUsingWithGoogleGeocoder: true }, { maximumScreenSpaceError: 12 });
    if (sc.destroyed) return sc;
    sc.tileset = ts;
    sc.viewer.scene.primitives.add(ts);
    return sc;
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (!this.viewer.isDestroyed()) this.viewer.destroy();
  }

  // ───────────────────────────── geometry helpers ─────────────────────────────

  private pos(x: number, y: number, z = 0): Cartesian3 {
    const p = this.plot!;
    const ll = local(p.at, p.bearing, x, y);
    return this.C.Cartesian3.fromDegrees(ll.lng, ll.lat, p.groundM + z);
  }

  private ring(r: Rect, z = 0) {
    return [this.pos(r.x0, r.y0, z), this.pos(r.x1, r.y0, z), this.pos(r.x1, r.y1, z), this.pos(r.x0, r.y1, z)];
  }

  private col(hex: string, a = 1) {
    return this.C.Color.fromCssColorString(hex).withAlpha(a);
  }

  private box(ds: CustomDataSource, r: Rect, z0: number, z1: number, color: string, alpha: number, outline = true, show?: () => boolean, topFn?: () => number) {
    const C = this.C;
    const p = this.plot!;
    return ds.entities.add({
      polygon: {
        hierarchy: new C.PolygonHierarchy(this.ring(r)),
        height: p.groundM + z0,
        extrudedHeight: topFn ? new C.CallbackProperty(() => p.groundM + topFn(), false) : p.groundM + z1,
        material: this.col(color, alpha),
        outline,
        outlineColor: this.col(color, Math.min(1, alpha + 0.5)),
        show: show ? new C.CallbackProperty(show, false) : true,
        shadows: C.ShadowMode.ENABLED,
      },
    });
  }

  private flat(ds: CustomDataSource, r: Rect, z: number, color: string, alpha: number) {
    const C = this.C;
    return ds.entities.add({ polygon: { hierarchy: new C.PolygonHierarchy(this.ring(r)), height: this.plot!.groundM + z, material: this.col(color, alpha) } });
  }

  private line(ds: CustomDataSource, pts: Cartesian3[], color: string, width: number, kind: "glow" | "dash" | "solid" = "solid") {
    const C = this.C;
    const material =
      kind === "glow"
        ? new C.PolylineGlowMaterialProperty({ glowPower: 0.22, color: this.col(color) })
        : kind === "dash"
          ? new C.PolylineDashMaterialProperty({ color: this.col(color), dashLength: 12 })
          : this.col(color);
    // depthFailMaterial keeps plot lines readable where they pass under trees and roofs
    return ds.entities.add({ polyline: { positions: pts, width, material, depthFailMaterial: kind === "glow" ? new C.PolylineGlowMaterialProperty({ glowPower: 0.22, color: this.col(color, 0.55) }) : this.col(color, 0.45), arcType: C.ArcType.NONE } });
  }

  private label(ds: CustomDataSource, at: Cartesian3, text: string, color = "#f4f3ff", size = 13): Entity {
    const C = this.C;
    return ds.entities.add({
      position: at,
      label: {
        text,
        font: `600 ${size}px Geist, Inter, system-ui, sans-serif`,
        fillColor: this.col(color),
        showBackground: true,
        backgroundColor: this.col("#0a0c1c", 0.78),
        backgroundPadding: new C.Cartesian2(9, 6),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        pixelOffset: new C.Cartesian2(0, -6),
        verticalOrigin: C.VerticalOrigin.BOTTOM,
        distanceDisplayCondition: new C.DistanceDisplayCondition(0, 420),
      },
    });
  }

  // ───────────────────────────── camera ─────────────────────────────

  flyToSite(at: LatLng, groundM = 20, duration = 5) {
    const C = this.C;
    this.stopOrbit();
    return new Promise<void>((resolve) =>
      this.viewer.camera.flyTo({
        destination: C.Cartesian3.fromDegrees(at.lng, at.lat - 0.0028, groundM + 260),
        orientation: { heading: 0, pitch: C.Math.toRadians(-42), roll: 0 },
        duration,
        maximumHeight: 9_000_000,
        complete: () => resolve(),
        cancel: () => resolve(),
      }),
    );
  }

  view(name: ViewName, buildingH = 8, duration = 1.8) {
    const p = this.plot;
    if (!p) return;
    const C = this.C;
    this.stopOrbit();
    const center = this.pos(0, 0, Math.max(3, buildingH / 2));
    const b = p.bearing;
    const R = Math.max(30, Math.max(p.width, p.depth) * 1.8);
    const presets: Record<ViewName, [number, number, number]> = {
      aerial: [b + 180 + 38, -36, R * 1.7],
      front: [b + 180, -24, R * 1.35],
      back: [b, -26, R * 1.4],
      side1: [b - 90, -24, R * 1.35],
      side2: [b + 90, -24, R * 1.35],
      top: [b + 180, -89.5, R * 2.4],
      street: [b + 180 + 28, -13, R * 1.05],
    };
    const [hd, pt, r] = presets[name];
    // Keep the building clear of the side panel on wide screens: aim a little to its right.
    const shift = this.panelShift * r * (name === "top" ? 0.5 : 1);
    const aim = shift ? local(p.at, hd, shift, 0) : p.at;
    const centerAim = shift ? C.Cartesian3.fromDegrees(aim.lng, aim.lat, p.groundM + Math.max(3, buildingH / 2)) : center;
    this.viewer.camera.flyToBoundingSphere(new C.BoundingSphere(centerAim, 1), {
      offset: new C.HeadingPitchRange(C.Math.toRadians(hd), C.Math.toRadians(pt), r),
      duration,
    });
  }

  orbit(on: boolean, buildingH = 8) {
    const p = this.plot;
    if (!p) return;
    const C = this.C;
    if (!on) return this.stopOrbit();
    this.orbitOn = true;
    this.orbitHeading = C.Math.toRadians(p.bearing + 180 + 30);
    const center = this.pos(0, 0, buildingH / 2);
    const range = Math.max(55, Math.max(p.width, p.depth) * 3);
    const tick = () => {
      if (!this.orbitOn || this.destroyed) return;
      this.orbitHeading += 0.0035;
      this.viewer.camera.lookAt(center, new C.HeadingPitchRange(this.orbitHeading, C.Math.toRadians(-28), range));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  stopOrbit() {
    if (!this.orbitOn) return;
    this.orbitOn = false;
    cancelAnimationFrame(this.raf);
    this.viewer.camera.lookAtTransform(this.C.Matrix4.IDENTITY);
    this.onOrbitStop?.();
  }

  // ───────────────────────────── environment ─────────────────────────────

  sun(on: boolean, hour = 15, dateISO = "2026-12-21") {
    const C = this.C;
    this.viewer.shadows = on;
    if (this.tileset) this.tileset.shadows = on ? C.ShadowMode.ENABLED : C.ShadowMode.DISABLED;
    const hh = Math.floor(hour);
    const mm = Math.round((hour - hh) * 60);
    const d = new Date(`${dateISO}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+05:30`);
    this.viewer.clock.currentTime = C.JulianDate.fromDate(d);
  }

  /** Cut the existing photogrammetry out of the plot so the design stands alone. */
  xray(on: boolean) {
    const C = this.C;
    this.clipped = on;
    if (this.pad) this.pad.show = on;
    if (!this.tileset || !this.plot) return;
    const p = this.plot;
    const r: Rect = { x0: -p.width / 2, x1: p.width / 2, y0: -p.depth / 2, y1: p.depth / 2 };
    this.tileset.clippingPolygons = new C.ClippingPolygonCollection({
      polygons: [new C.ClippingPolygon({ positions: this.ring(r, 0) })],
      enabled: on,
    });
  }

  // ───────────────────────────── scan ─────────────────────────────

  /** Street level (ellipsoid metres) at a point, from the finest Google terrain/imagery tiles. */
  async groundAt(at: LatLng, hint?: number): Promise<number> {
    const C = this.C;
    const s = this.viewer.scene;
    const camH = C.Cartographic.fromCartesian(this.viewer.camera.position).height;
    const ok = (h: unknown): h is number => typeof h === "number" && Number.isFinite(h) && h < camH && h > -500 && h < 9000;
    // 1. rendered tiles (instant once the camera is over the site)
    try {
      const h = s.sampleHeightSupported ? s.sampleHeight(C.Cartographic.fromDegrees(at.lng, at.lat), this.exclude()) : undefined;
      if (ok(h)) return h;
    } catch {
      /* next */
    }
    // 2. finest tiles, bounded wait
    try {
      const one = await Promise.race([
        s.sampleHeightMostDetailed([C.Cartographic.fromDegrees(at.lng, at.lat)], this.exclude()),
        new Promise<undefined>((r) => setTimeout(() => r(undefined), 6000)),
      ]);
      const h = one?.[0]?.height;
      if (ok(h)) return h;
    } catch {
      /* next */
    }
    return hint ?? camH - 260;
  }

  private exclude() {
    return [...this.ds.mass.entities.values, ...this.ds.plot.entities.values, ...this.ds.city.entities.values, ...this.ds.ghost.entities.values, ...this.ds.fx.entities.values];
  }

  /**
   * Raise the neighbourhood: OSM footprints extruded to their recorded or
   * estimated heights, rippling outward from the plot.
   */
  drawCity(nb: Neighbour[], groundM: number, origin: LatLng, ripple = true) {
    const C = this.C;
    const ds = this.ds.city;
    ds.entities.removeAll();
    this.cityToken++;
    const token = this.cityToken;
    const sorted = [...nb].sort((a, b) => a.distM - b.distM);
    const add = (n: Neighbour) => {
      const est = n.source === "estimate";
      const pos = n.ring.map((p) => C.Cartesian3.fromDegrees(p.lng, p.lat, groundM));
      ds.entities.add({
        id: `osm-${n.id}`,
        polygon: {
          hierarchy: new C.PolygonHierarchy(pos),
          height: groundM,
          extrudedHeight: groundM + n.heightM,
          material: n.onPlot ? this.col(AMBER, 0.4) : this.col(est ? "#dfe4ff" : "#ffffff", est ? 0.26 : 0.36),
          outline: true,
          outlineColor: n.onPlot ? this.col(AMBER, 0.95) : this.col(CY, est ? 0.5 : 0.7),
          shadows: C.ShadowMode.ENABLED,
        },
      });
    };
    if (!ripple) return sorted.forEach(add);
    let i = 0;
    const t0 = performance.now();
    const step = () => {
      if (this.destroyed || token !== this.cityToken) return;
      const due = Math.ceil((sorted.length * (performance.now() - t0)) / 1400);
      for (; i < Math.min(due, sorted.length); i++) add(sorted[i]);
      if (i < sorted.length) setTimeout(step, 16);
    };
    void origin;
    step();
  }

  /** Hide the footprint standing on the plot (it is replaced by the design). */
  setOnPlotVisible(id: number | null, visible: boolean) {
    if (id === null) return;
    const e = this.ds.city.entities.getById(`osm-${id}`);
    if (e) e.show = visible;
  }

  clearCity() {
    this.cityToken++;
    this.ds.city.entities.removeAll();
  }

  scanRing(at: LatLng, groundM: number, on: boolean) {
    const C = this.C;
    this.ds.fx.entities.removeAll();
    if (!on) return;
    const t0 = performance.now();
    const r = () => 4 + (((performance.now() - t0) / 1600) % 1) * 56;
    this.ds.fx.entities.add({
      position: C.Cartesian3.fromDegrees(at.lng, at.lat, groundM + 0.6),
      ellipse: {
        semiMajorAxis: new C.CallbackProperty(r, false),
        semiMinorAxis: new C.CallbackProperty(r, false),
        height: groundM + 0.6,
        material: new C.ColorMaterialProperty(new C.CallbackProperty(() => this.col(CY, 0.35 * (1 - (r() - 4) / 56)), false)),
        outline: false,
      },
    });
    this.ds.fx.entities.add({
      position: C.Cartesian3.fromDegrees(at.lng, at.lat, groundM),
      cylinder: { length: 60, topRadius: 0.25, bottomRadius: 0.25, material: this.col(CY, 0.6) },
    });
  }

  // ───────────────────────────── plot + buildings ─────────────────────────────

  setPlot(p: Plot | null) {
    this.plot = p;
    this.ds.plot.entities.removeAll();
    if (!p) return;
    const C = this.C;
    const hw = p.width / 2;
    const hd = p.depth / 2;
    const r: Rect = { x0: -hw, x1: hw, y0: -hd, y1: hd };
    // Site pad under the plot: only shown while the existing ground is cut away
    this.pad = this.flat(this.ds.plot, r, 0.02, "#2a2f55", 0.94);
    this.pad.show = this.clipped;
    const loop = [...this.ring(r, 0.12), this.pos(-hw, -hd, 0.12)];
    this.line(this.ds.plot, loop, SAFFRON, 9, "glow");
    // Road measure
    const roadEnd = hd + p.roadWidthM;
    this.line(this.ds.plot, [this.pos(0, hd, 0.3), this.pos(0, roadEnd, 0.3)], "#ffffff", 2.5, "dash");
    this.line(this.ds.plot, [this.pos(-hw - 6, hd, 0.15), this.pos(hw + 6, hd, 0.15)], AMBER, 3, "dash");
    this.line(this.ds.plot, [this.pos(-hw - 6, roadEnd, 0.15), this.pos(hw + 6, roadEnd, 0.15)], AMBER, 3, "dash");
    this.label(this.ds.plot, this.pos(0, hd + p.roadWidthM / 2, 0.6), `Road ≈ ${p.roadWidthM.toFixed(1)} m`, AMBER, 12);
    this.label(this.ds.plot, this.pos(0, -hd - 1, 0.4), `${p.width.toFixed(1)} × ${p.depth.toFixed(1)} m plot`, SAFFRON, 12);
    void C;
  }

  private footprint(s: { front: number; rear: number; side1: number; side2: number }): Rect {
    const p = this.plot!;
    return { x0: -p.width / 2 + s.side2, x1: p.width / 2 - s.side1, y0: -p.depth / 2 + s.rear, y1: p.depth / 2 - s.front };
  }

  /** Animate the proposed floors rising from the ground. */
  grow(ms = 1600) {
    const t0 = performance.now();
    this.growth = 0;
    const step = () => {
      if (this.destroyed) return;
      const t = Math.min(1, (performance.now() - t0) / ms);
      this.growth = 1 - Math.pow(1 - t, 3);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  private floors(ds: CustomDataSource, fp: Rect, n: number, fh: number, stilt: boolean, colorOf: (i: number) => [string, number], animate: boolean) {
    const base = PLINTH_M + (stilt ? STILT_HEIGHT_M : 0);
    for (let i = 0; i < n; i++) {
      const z0 = base + i * fh;
      const vis = animate ? () => this.growth * n > i + 0.02 : undefined;
      const top = animate ? () => z0 + 0.2 + Math.max(0.05, Math.min(1, this.growth * n - i)) * (fh - 0.25) : undefined;
      const [c, a] = colorOf(i);
      this.box(ds, fp, z0, z0 + 0.22, "#f6f7ff", 0.97, false, vis); // slab
      this.box(ds, { x0: fp.x0 + 0.15, x1: fp.x1 - 0.15, y0: fp.y0 + 0.15, y1: fp.y1 - 0.15 }, z0 + 0.22, z0 + fh - 0.03, c, a, true, vis, top);
    }
    // roof slab
    const zr = base + n * fh;
    this.box(ds, fp, zr, zr + 0.25, "#eef0ff", 0.92, false, animate ? () => this.growth > 0.98 : undefined);
    return zr + 0.25;
  }

  /** The proposal as designed, coloured by what the rules allow. */
  drawDesign(pr: Proposal, f: Feasibility, highlight: Highlight = null, animate = false) {
    if (!this.plot) return;
    const ds = this.ds.mass;
    ds.entities.removeAll();
    this.ds.ghost.entities.removeAll();
    if (animate) this.grow();
    else this.growth = 1;
    const fp = this.footprint(pr.setbacks);
    const env = f.envelope;
    const okFloors = Math.min(env.maxFloors, Math.floor((env.maxHeightM - PLINTH_M - (pr.stilt ? STILT_HEIGHT_M : 0) + 1e-6) / pr.floorHeightM));
    const base = PLINTH_M + (pr.stilt ? STILT_HEIGHT_M : 0);
    this.box(ds, fp, 0.02, PLINTH_M, "#b9b2c9", 0.95, false);
    if (pr.stilt) this.stiltColumns(ds, fp, PLINTH_M, base);
    const roofZ = this.floors(ds, fp, pr.storeys, pr.floorHeightM, pr.stilt, (i) => (i >= okFloors ? [ROSE, highlight === "floors" || highlight === "height" ? 0.8 : 0.62] : [CY, 0.46]), animate);
    // rooftop structure
    if (pr.rooftop !== "none") {
      const w = pr.rooftop === "room" ? (fp.x1 - fp.x0) * 0.6 : Math.min(3, fp.x1 - fp.x0);
      const d = pr.rooftop === "room" ? (fp.y1 - fp.y0) * 0.45 : Math.min(3.2, fp.y1 - fp.y0);
      const r: Rect = { x0: fp.x1 - w, x1: fp.x1, y0: fp.y0, y1: fp.y0 + d };
      const bad = pr.rooftop === "room" && f.checks.some((c) => c.id === "floors" && c.status === "fail");
      this.box(ds, r, roofZ, roofZ + 2.7, bad ? ROSE : "#d9d4e8", bad ? 0.6 : 0.85, true, animate ? () => this.growth > 0.98 : undefined);
    }
    // parapet
    this.box(ds, fp, roofZ, roofZ + 1.0, "#ffffff", 0.12, true, animate ? () => this.growth > 0.98 : undefined);

    // Buildable envelope
    const er = this.footprint({ front: env.front, rear: env.rear, side1: env.side1, side2: env.side2 });
    this.box(this.ds.ghost, er, 0.05, env.maxHeightM, MINT, highlight === "height" ? 0.12 : 0.045, true);
    this.label(this.ds.ghost, this.pos(er.x0, er.y1, env.maxHeightM), `Height cap ${env.maxHeightM} m`, MINT, 12);

    // Setback strips
    const p = this.plot;
    const hw = p.width / 2, hd = p.depth / 2;
    const strips: { k: "front" | "rear" | "side1" | "side2"; need: Rect; have: number; req: number; at: [number, number] }[] = [
      { k: "front", need: { x0: -hw, x1: hw, y0: hd - env.front, y1: hd }, have: pr.setbacks.front, req: env.front, at: [0, hd - Math.max(env.front, pr.setbacks.front) / 2] },
      { k: "rear", need: { x0: -hw, x1: hw, y0: -hd, y1: -hd + env.rear }, have: pr.setbacks.rear, req: env.rear, at: [0, -hd + Math.max(env.rear, pr.setbacks.rear) / 2] },
      { k: "side1", need: { x0: hw - env.side1, x1: hw, y0: -hd, y1: hd }, have: pr.setbacks.side1, req: env.side1, at: [hw - Math.max(env.side1, pr.setbacks.side1) / 2, 0] },
      { k: "side2", need: { x0: -hw, x1: -hw + env.side2, y0: -hd, y1: hd }, have: pr.setbacks.side2, req: env.side2, at: [-hw + Math.max(env.side2, pr.setbacks.side2) / 2, 0] },
    ];
    for (const s of strips) {
      const bad = s.have + 1e-6 < s.req;
      if (s.req > 0) this.flat(ds, s.need, 0.06, bad ? ROSE : MINT, bad ? (highlight === s.k ? 0.85 : 0.6) : highlight === s.k ? 0.5 : 0.22);
      const name = s.k === "side1" ? "Side L" : s.k === "side2" ? "Side R" : s.k === "front" ? "Front" : "Rear";
      if (s.req > 0 || s.have > 0 || highlight === s.k)
        this.label(ds, this.pos(s.at[0], s.at[1], 0.5), `${name} ${s.have.toFixed(1)} m${s.req > 0 ? ` / ${s.req} req` : ""} ${bad ? "✕" : "✓"}`, bad ? ROSE : MINT, 11);
    }
    // Height label
    const hOk = f.heightM <= env.maxHeightM + 1e-6;
    this.label(ds, this.pos(fp.x0, fp.y1, roofZ + 1.2), `${f.heightM.toFixed(2)} m · ${pr.stilt ? "S+" : ""}${pr.storeys <= 1 ? "G" : `G+${pr.storeys - 1}`}`, hOk ? "#f4f3ff" : ROSE, 14);
    void base;
  }

  private stiltColumns(ds: CustomDataSource, fp: Rect, z0: number, z1: number) {
    const nx = Math.max(2, Math.round((fp.x1 - fp.x0) / 3.5) + 1);
    const ny = Math.max(2, Math.round((fp.y1 - fp.y0) / 4) + 1);
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        const x = fp.x0 + 0.2 + (i / (nx - 1)) * (fp.x1 - fp.x0 - 0.4);
        const y = fp.y0 + 0.2 + (j / (ny - 1)) * (fp.y1 - fp.y0 - 0.4);
        this.box(ds, { x0: x - 0.15, x1: x + 0.15, y0: y - 0.15, y1: y + 0.15 }, z0, z1, "#d9d4e8", 0.95, false);
      }
  }

  /** The sanctioned design as a locked cyan glass twin. */
  drawSanctioned(pr: Proposal, f: Feasibility) {
    if (!this.plot) return;
    this.ds.mass.entities.removeAll();
    this.ds.ghost.entities.removeAll();
    this.growth = 1;
    const fp = this.footprint(pr.setbacks);
    const ds = this.ds.mass;
    this.box(ds, fp, 0.02, PLINTH_M, "#b9b2c9", 0.95, false);
    if (pr.stilt) this.stiltColumns(ds, fp, PLINTH_M, PLINTH_M + STILT_HEIGHT_M);
    const roofZ = this.floors(ds, fp, pr.storeys, pr.floorHeightM, pr.stilt, () => [CY, 0.5], false);
    if (pr.rooftop === "stair_head") this.box(ds, { x0: fp.x1 - Math.min(3, fp.x1 - fp.x0), x1: fp.x1, y0: fp.y0, y1: fp.y0 + 3.2 }, roofZ, roofZ + 2.7, "#d9d4e8", 0.85);
    this.box(ds, fp, roofZ, roofZ + 1.0, "#ffffff", 0.12, true);
    this.label(ds, this.pos(0, 0, roofZ + 3.4), `Sanctioned · ${f.heightM.toFixed(2)} m`, CY, 14);
  }

  /** What was actually built, over a ghost of what was sanctioned. */
  drawAsBuilt(pr: Proposal, ab: AsBuilt, ghostAlpha = 0.5, highlight: Highlight = null) {
    if (!this.plot) return;
    const C = this.C;
    this.ds.mass.entities.removeAll();
    this.ds.ghost.entities.removeAll();
    this.growth = 1;
    const fh = pr.floorHeightM;
    // Ghost: sanctioned
    const sfp = this.footprint(pr.setbacks);
    const sTop = PLINTH_M + (pr.stilt ? STILT_HEIGHT_M : 0) + pr.storeys * fh;
    if (ghostAlpha > 0.02) {
      this.box(this.ds.ghost, sfp, PLINTH_M, sTop, CY, 0.16 * ghostAlpha, true);
      this.line(this.ds.ghost, [...this.ring(sfp, sTop + 0.05), this.ring(sfp, sTop + 0.05)[0]], CY, 3, "glow");
    }
    // As built
    const afp = this.footprint(ab.setbacks);
    const ds = this.ds.mass;
    const warm = "#f1e3d3";
    this.box(ds, afp, 0.02, PLINTH_M, "#b9b2c9", 0.95, false);
    const extraFrom = pr.storeys;
    const roofZ = this.floors(ds, afp, ab.storeys, fh, false, (i) => (i >= extraFrom ? [ROSE, highlight === "floors" ? 0.85 : 0.7] : i === 0 && ab.groundCommercial ? [AMBER, 0.75] : [warm, 0.86]), false);
    if (ab.rooftop === "room" || ab.rooftop === "partial_floor") {
      const w = (afp.x1 - afp.x0) * 0.55;
      const d = (afp.y1 - afp.y0) * 0.45;
      this.box(ds, { x0: afp.x1 - w, x1: afp.x1, y0: afp.y0, y1: afp.y0 + d }, roofZ, roofZ + 2.7, ROSE, 0.75);
    }
    this.box(ds, afp, roofZ, roofZ + 1.0, warm, 0.5, false);
    // Encroachment strips: where the as-built footprint is outside the sanctioned one
    const enc: { k: Highlight; r: Rect | null }[] = [
      { k: "front", r: afp.y1 > sfp.y1 + 0.05 ? { x0: afp.x0, x1: afp.x1, y0: sfp.y1, y1: afp.y1 } : null },
      { k: "rear", r: afp.y0 < sfp.y0 - 0.05 ? { x0: afp.x0, x1: afp.x1, y0: afp.y0, y1: sfp.y0 } : null },
      { k: "side1", r: afp.x1 > sfp.x1 + 0.05 ? { x0: sfp.x1, x1: afp.x1, y0: afp.y0, y1: afp.y1 } : null },
      { k: "side2", r: afp.x0 < sfp.x0 - 0.05 ? { x0: afp.x0, x1: sfp.x0, y0: afp.y0, y1: afp.y1 } : null },
    ];
    for (const e of enc) if (e.r) this.box(ds, e.r, 0.05, Math.min(roofZ, PLINTH_M + fh * ab.storeys), ROSE, highlight === e.k ? 0.7 : 0.4, true);
    // Deviation tags
    const tags: Record<string, [number, number, number]> = {
      floors: [afp.x0, afp.y1, PLINTH_M + fh * (extraFrom + 0.5)],
      height: [afp.x0, afp.y1, roofZ + 1.5],
      rooftop: [afp.x1, afp.y0, roofZ + 3.2],
      use: [0, afp.y1, PLINTH_M + fh * 0.5],
      front: [0, afp.y1 + 0.2, 0.8],
      rear: [0, afp.y0, 0.8],
      side1: [afp.x1, 0, 0.8],
      side2: [afp.x0, 0, 0.8],
    };
    ab.deviations.forEach((d) => {
      const t = tags[d.id] ?? tags[d.target ?? "height"];
      if (!t) return;
      const e = this.label(ds, this.pos(t[0], t[1], t[2]), `⚠ ${d.title}`, ROSE, highlight && d.target === highlight ? 14 : 12);
      e.label!.pixelOffset = new C.ConstantProperty(new C.Cartesian2(0, -14));
    });
  }

  clearBuildings() {
    this.ds.mass.entities.removeAll();
    this.ds.ghost.entities.removeAll();
  }

  get isClipped() {
    return this.clipped;
  }
}
