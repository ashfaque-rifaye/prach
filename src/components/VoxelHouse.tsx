"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * The Indore sample as soft studio cubes: the site, the street around it,
 * the rule frame and the house itself, each a layer that drops into place.
 * One instanced mesh, one draw call; it only renders while on screen.
 *
 *   built  how many layers are standing (0–4); layers fall in and lift out
 *   focus  a layer to light up in the accent colour, or null
 */
export type VoxelLayer = 0 | 1 | 2 | 3;

type Cube = { p: THREE.Vector3; s: THREE.Vector3; c: THREE.Color; layer: VoxelLayer; order: number };

const C = {
  ground: new THREE.Color("#d9cfbf"),
  road: new THREE.Color("#c8bba6"),
  plot: new THREE.Color("#efe6d6"),
  nb: new THREE.Color("#f3eee6"),
  nbDark: new THREE.Color("#e2d8c9"),
  wall: new THREE.Color("#fbf8f2"),
  slab: new THREE.Color("#e9e1d3"),
  glass: new THREE.Color("#3e4a52"),
  rule: new THREE.Color("#e8501e"),
  tank: new THREE.Color("#1f1a16"),
  sun: new THREE.Color("#2c3b63"),
  hot: new THREE.Color("#ff8a4c"),
};

function buildCubes(): Cube[] {
  const out: Cube[] = [];
  const add = (layer: VoxelLayer, x: number, y: number, z: number, c: THREE.Color, sx = 1, sy = 1, sz = 1) =>
    out.push({ p: new THREE.Vector3(x, y, z), s: new THREE.Vector3(sx, sy, sz), c, layer, order: y + Math.abs(x) * 0.02 + z * 0.01 });

  // layer 0 — the site: ground tiles, the street in front, the plot slab
  for (let x = -14; x <= 13; x += 2) for (let z = -12; z <= 15; z += 2) {
    const road = z >= 11;
    add(0, x + 0.5, -0.35, z + 0.5, road ? C.road : C.ground, 1.94, 0.3, 1.94);
  }
  for (let x = -4; x <= 3; x++) for (let z = -9; z <= 8; z++) add(0, x + 0.5, 0.05, z + 0.5, C.plot, 0.96, 0.1, 0.96);

  // layer 1 — the street as it stands: neighbours on both sides, coarse cubes
  const nb = (x0: number, x1: number, z0: number, z1: number, h: number) => {
    for (let x = x0; x <= x1; x += 2) for (let z = z0; z <= z1; z += 2) for (let y = 0; y < h; y += 2) {
      const face = x === x0 || x + 2 > x1 || z === z0 || z + 2 > z1 || y + 2 >= h;
      if (!face) continue;
      add(1, x + 1, y + 1, z + 1, (y / 2) % 2 ? C.nbDark : C.nb, 1.9, 1.9, 1.9);
    }
  };
  nb(-14, -6, -9, 7, 6);
  nb(5, 13, -9, 7, 8);
  nb(-14, -6, -12, -11, 4);
  nb(5, 13, -12, -11, 4);

  // layer 2 — the rule frame: boundary, the open spaces, four GPS corners
  for (let x = -4; x <= 4; x++) {
    add(2, x, 0.32, -9, C.rule, 0.34, 0.34, 0.34);
    add(2, x, 0.32, 9, C.rule, 0.34, 0.34, 0.34);
    add(2, x, 0.32, 6, C.rule, 0.22, 0.22, 0.22); // front open space line (3 m)
    add(2, x, 0.32, -7.5, C.rule, 0.22, 0.22, 0.22); // rear open space line (1.5 m)
  }
  for (let z = -9; z <= 9; z++) {
    add(2, -4, 0.32, z, C.rule, 0.34, 0.34, 0.34);
    add(2, 4, 0.32, z, C.rule, 0.34, 0.34, 0.34);
  }
  for (const [x, z] of [[-4, -9], [4, -9], [4, 9], [-4, 9]]) for (let y = 0; y < 4; y++) add(2, x, 0.6 + y * 0.6, z, C.rule, 0.42, 0.5, 0.42);

  // layer 3 — the house: G+1, front at z = +5, party walls left and right
  const X0 = -4, X1 = 3, Z0 = -7, Z1 = 5;
  for (let f = 0; f < 2; f++) {
    const base = f * 3.2;
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) add(3, x + 0.5, base + 0.15, z + 0.5, C.slab, 1, 0.3, 1);
    for (let y = 0; y < 3; y++) {
      for (let x = X0; x <= X1; x++) {
        const win = y === 1 && (x === -2 || x === -1 || x === 1 || x === 2);
        add(3, x + 0.5, base + 0.8 + y, Z1 + 0.5, win ? C.glass : C.wall, 1, 1, win ? 0.6 : 1);
        const rwin = y === 1 && (x === -1 || x === 1);
        add(3, x + 0.5, base + 0.8 + y, Z0 + 0.5, rwin ? C.glass : C.wall, 1, 1, rwin ? 0.6 : 1);
      }
      for (let z = Z0 + 1; z < Z1; z++) {
        add(3, X0 + 0.5, base + 0.8 + y, z + 0.5, C.wall);
        add(3, X1 + 0.5, base + 0.8 + y, z + 0.5, C.wall);
      }
    }
  }
  for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) add(3, x + 0.5, 6.55, z + 0.5, C.slab, 1, 0.3, 1);
  for (let x = X0; x <= X1; x++) {
    add(3, x + 0.5, 7.05, Z1 + 0.5, C.rule, 1, 0.7, 0.35);
    add(3, x + 0.5, 7.05, Z0 + 0.5, C.wall, 1, 0.7, 0.35);
  }
  for (let z = Z0 + 1; z < Z1; z++) {
    add(3, X0 + 0.5, 7.05, z + 0.5, C.wall, 0.35, 0.7, 1);
    add(3, X1 + 0.5, 7.05, z + 0.5, C.wall, 0.35, 0.7, 1);
  }
  add(3, -2.5, 7.4, -4.5, C.tank, 1.6, 1.4, 1.6);
  for (let k = 0; k < 3; k++) add(3, 0.2 + k * 1.05, 7.0, -1, C.sun, 0.95, 0.12, 1.6);
  // boundary wall and gate in front
  for (let x = X0; x <= X1; x++) if (x !== 0) add(3, x + 0.5, 0.55, 8.6, C.wall, 1, 1, 0.3);
  return out;
}

const ease = (t: number) => {
  const c1 = 1.2, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

export function VoxelHouse({ built = 4, focus = null, spin = 0.06, dark = false, className = "" }: { built?: number; focus?: VoxelLayer | null; spin?: number; dark?: boolean; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ built, focus });
  useEffect(() => {
    live.current = { built, focus };
  }, [built, focus]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const cubes = buildCubes();
    const n = cubes.length;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = dark ? 1.15 : 1.05;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block";

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(28, 1, 1, 400);
    const rig = new THREE.Group();
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(dark ? "#ffe2c6" : "#fff4e6", dark ? "#2a1f17" : "#cdbfa9", dark ? 1.1 : 1.35));
    const sun = new THREE.DirectionalLight("#fff1dc", dark ? 2.6 : 2.2);
    sun.position.set(-22, 40, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 120 });
    sun.shadow.bias = -0.0004;
    sun.shadow.radius = 4;
    scene.add(sun);
    const rim = new THREE.DirectionalLight(dark ? "#ff9a5c" : "#ffd2b0", dark ? 0.9 : 0.4);
    rim.position.set(26, 12, -30);
    scene.add(rim);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: dark ? 0.35 : 0.16 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.52;
    floor.receiveShadow = true;
    rig.add(floor);

    const geo = new RoundedBoxGeometry(1, 1, 1, 2, 0.12);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.02 });
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    rig.add(mesh);

    // per-cube state: progress toward standing (0 = up in the air, hidden; 1 = in place)
    const prog = new Float32Array(n);
    const wait = new Float32Array(n);
    const want = new Uint8Array(n);
    const drop = new Float32Array(n);
    const spinOff = new Float32Array(n);
    const perLayer = [0, 0, 0, 0];
    const rank = cubes.map((c, i) => ({ i, o: c.order })).sort((a, b) => a.o - b.o);
    const layerIdx: number[][] = [[], [], [], []];
    rank.forEach(({ i }) => layerIdx[cubes[i].layer].push(i));
    layerIdx.forEach((list, L) => {
      perLayer[L] = list.length;
      list.forEach((i, k) => {
        drop[i] = 10 + Math.random() * 9;
        spinOff[i] = (Math.random() - 0.5) * 2.4;
        wait[i] = (k / list.length) * (L === 0 ? 0.5 : 0.9);
      });
    });
    const order = new Float32Array(n);
    layerIdx.forEach((list) => list.forEach((i, k) => (order[i] = k / list.length)));

    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const col = new THREE.Color();
    const tmp = new THREE.Color();
    for (let i = 0; i < n; i++) mesh.setColorAt(i, cubes[i].c);

    const lastWant = [false, false, false, false];
    const glow = [0, 0, 0, 0];
    let w = 0, h = 0;
    const size = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      // keep the whole block in frame on narrow screens
      const far = cam.aspect < 0.9 ? 96 : cam.aspect < 1.3 ? 78 : 66;
      cam.position.set(far * 0.62, far * 0.56, far * 0.62);
      cam.lookAt(0, 2.5, 0);
      cam.updateProjectionMatrix();
    };
    size();
    const ro = new ResizeObserver(size);
    ro.observe(el);

    let px = 0, py = 0, tx = 0, ty = 0;
    const onMove = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((ev.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((ev.clientY - r.top) / r.height - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([x]) => {
      visible = x.isIntersecting;
      if (visible && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    });
    io.observe(el);

    let raf = 0;
    let last = performance.now();
    let angle = -0.5;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tick = (now: number) => {
      raf = 0;
      if (!visible) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { built: b, focus: f } = live.current;
      for (let L = 0; L < 4; L++) {
        const on = L < b;
        if (on !== lastWant[L]) {
          lastWant[L] = on;
          for (const i of layerIdx[L]) {
            want[i] = on ? 1 : 0;
            wait[i] = on ? order[i] * (L === 0 ? 0.45 : 0.85) : (1 - order[i]) * 0.35;
          }
        }
        glow[L] += ((f === L ? 1 : 0) - glow[L]) * Math.min(1, dt * 6);
      }
      for (let i = 0; i < n; i++) {
        if (wait[i] > 0) wait[i] -= dt;
        else if (prog[i] !== want[i]) {
          const sp = want[i] ? 1.6 : 2.4;
          prog[i] = want[i] ? Math.min(1, prog[i] + dt * sp) : Math.max(0, prog[i] - dt * sp);
        }
        const c = cubes[i];
        const t = reduce ? want[i] : prog[i];
        const k = want[i] ? ease(t) : t * t;
        pos.copy(c.p);
        pos.y += (1 - k) * drop[i];
        e.set(0, (1 - k) * spinOff[i], (1 - k) * spinOff[i] * 0.5);
        q.setFromEuler(e);
        const vis = t > 0.001 ? 1 : 0;
        m.compose(pos, q, pos.clone().set(c.s.x * vis, c.s.y * vis, c.s.z * vis));
        mesh.setMatrixAt(i, m);
        const g = glow[c.layer];
        if (g > 0.01 && c.c !== C.glass && c.c !== C.tank) {
          tmp.copy(c.c).lerp(C.hot, g * (c.layer === 2 ? 0.2 : 0.55));
          mesh.setColorAt(i, tmp);
        } else mesh.setColorAt(i, col.copy(c.c));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (!reduce) angle += dt * spin;
      px += (tx - px) * Math.min(1, dt * 3);
      py += (ty - py) * Math.min(1, dt * 3);
      rig.rotation.y = angle + px * 0.18;
      rig.rotation.x = py * 0.04;
      renderer.render(scene, cam);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    void perLayer;

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [spin, dark]);

  return <div ref={host} className={className} aria-hidden />;
}
