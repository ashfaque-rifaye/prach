import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { fleet, PALETTE, type VKind } from "./twinVehicles";
import { crowd } from "./twinPeople";
import type { Region } from "./twinRegion";

/**
 * Street life for the Real look: what makes an Indian residential street read as one.
 * Parapet walls on every terrace, cars and scooters parked along the kerb, concrete
 * electric poles with sagging overhead wires. All instanced / merged: a few draw calls.
 */

export interface RoadSeg {
  a: THREE.Vector3;
  b: THREE.Vector3;
  w: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** 0.9 m parapets around each roof, set just inside the outline. */
export function parapets(buildings: { ring: THREE.Vector3[]; h: number }[]) {
  const geoms: THREE.BufferGeometry[] = [];
  for (const { ring, h } of buildings) {
    if (ring.length < 3 || Math.hypot(ring[0].x, ring[0].z) > 170) continue;
    const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 0.4) continue;
      const g = new THREE.BoxGeometry(len + 0.15, 0.9, 0.15);
      g.rotateY(-Math.atan2(b.z - a.z, b.x - a.x));
      // nudge 7 cm towards the centre so the wall sits on the roof, not outside it
      const m = new THREE.Vector3((a.x + b.x) / 2, h + 0.45, (a.z + b.z) / 2);
      const toC = c.clone().sub(m).setY(0).normalize().multiplyScalar(0.07);
      g.translate(m.x + toC.x, m.y, m.z + toC.z);
      geoms.push(g);
    }
  }
  if (!geoms.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(geoms), new THREE.MeshStandardMaterial({ color: 0xd8cdbb, roughness: 0.92 }));
  mesh.castShadow = mesh.receiveShadow = true;
  geoms.forEach((g) => g.dispose());
  return mesh;
}

const CAR_COLOURS = [0xf2f2ef, 0xf2f2ef, 0xc9ccd0, 0xc9ccd0, 0x8d9297, 0x2b2d30, 0x9b2a24, 0x2f4f7a, 0xe8e2d2, 0x6b4a32];

/** Cars and two-wheelers parked along both kerbs, poles and wires along one side. */
export function streetLife(roads: RoadSeg[], seed: number, avoid: (p: THREE.Vector3) => boolean, region: Region) {
  const R = rng(seed);
  const group = new THREE.Group();
  const cars: THREE.Matrix4[] = [],
    carCols: THREE.Color[] = [],
    autos: THREE.Matrix4[] = [],
    bikes: THREE.Matrix4[] = [],
    poles: THREE.Vector3[][] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const r of roads) {
    const dir = r.b.clone().sub(r.a);
    const len = dir.length();
    if (len < 4 || Math.hypot(r.a.x, r.a.z) > 160) continue;
    dir.normalize();
    const side = new THREE.Vector3().crossVectors(up, dir).normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    for (const s of [-1, 1]) {
      let t = 3 + R() * 6;
      while (t < len - 3) {
        const p = r.a.clone().addScaledVector(dir, t);
        const kerb = p.clone().addScaledVector(side, s * (r.w / 2 - (R() < 0.7 ? 0.95 : 1.2)));
        if (!avoid(kerb)) {
          const roll = R();
          if (roll < 0.035 && r.w >= 5 && region.auto !== null) {
            // an autorickshaw waiting at the kerb
            autos.push(new THREE.Matrix4().compose(kerb.clone().setY(0), new THREE.Quaternion().setFromAxisAngle(up, yaw + (R() < 0.5 ? 0 : Math.PI)), new THREE.Vector3(1, 1, 1)));
            t += 4 + R() * 3;
            continue;
          }
          if (roll < 0.24 && r.w >= 5) {
            const m = new THREE.Matrix4().compose(kerb.setY(0), new THREE.Quaternion().setFromAxisAngle(up, yaw + (R() < 0.5 ? 0 : Math.PI)), new THREE.Vector3(1, 1, 1));
            cars.push(m);
            carCols.push(new THREE.Color(CAR_COLOURS[Math.floor(R() * CAR_COLOURS.length)]));
            t += 5 + R() * 3;
            continue;
          }
          if (roll < 0.42) {
            // two-wheelers park at an angle to the kerb, often in twos and threes
            const n = 1 + Math.floor(R() * 3);
            for (let k = 0; k < n; k++) {
              const q = kerb.clone().addScaledVector(dir, k * 0.75).addScaledVector(side, s * 0.25);
              bikes.push(new THREE.Matrix4().compose(q.setY(0), new THREE.Quaternion().setFromAxisAngle(up, yaw + Math.PI / 2 + s * 0.5 + (R() - 0.5) * 0.3), new THREE.Vector3(1, 1, 1)));
            }
            t += 2 + n * 0.8;
            continue;
          }
        }
        t += 3 + R() * 8;
      }
    }
    // poles every ~30 m on one side, just off the tarmac
    const ps: THREE.Vector3[] = [];
    const ps0 = R() < 0.5 ? -1 : 1;
    for (let t = 4 + R() * 10; t < len; t += 26 + R() * 8) {
      const p = r.a.clone().addScaledVector(dir, t).addScaledVector(side, ps0 * (r.w / 2 + 0.7));
      if (!avoid(p)) ps.push(p.setY(0));
    }
    if (ps.length) poles.push(ps);
  }

  // parked cars (hatchbacks, sedans, SUVs), autos and two-wheelers: real models, instanced
  if (cars.length) {
    const kinds: VKind[] = ["hatch", "sedan", "hatch", "suv", "sedan", "hatch"];
    for (const k of ["hatch", "sedan", "suv"] as VKind[]) {
      const idx = cars.map((_, i) => i).filter((i) => kinds[i % kinds.length] === k);
      if (!idx.length) continue;
      const f = fleet(k, idx.length);
      idx.forEach((ci, j) => f.set(j, cars[ci], carCols[ci].getHex()));
      f.commit();
      group.add(f.group);
    }
  }
  if (autos.length) {
    const f = fleet("auto", autos.length, [region.auto ?? 0xf2c418]);
    autos.forEach((m, i) => f.set(i, m));
    f.commit();
    group.add(f.group);
  }
  if (bikes.length) {
    const f = fleet("scooter", bikes.length);
    bikes.forEach((m, i) => f.set(i, m));
    f.commit();
    group.add(f.group);
  }
  // poles + wires
  const all = poles.flat();
  if (all.length) {
    const poleG = new THREE.CylinderGeometry(0.09, 0.14, 8.5, 8);
    poleG.translate(0, 4.25, 0);
    const armG = new THREE.BoxGeometry(1.4, 0.1, 0.1);
    armG.translate(0, 7.9, 0);
    const pm = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x9c978d, roughness: 0.9 }), all.length);
    const am = new THREE.InstancedMesh(armG, new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.7, metalness: 0.3 }), all.length);
    all.forEach((p, i) => {
      const m = new THREE.Matrix4().makeTranslation(p.x, 0, p.z);
      pm.setMatrixAt(i, m);
      am.setMatrixAt(i, m);
    });
    pm.castShadow = true;
    group.add(pm, am);
    // three sagging wires between neighbouring poles
    const pts: number[] = [];
    for (const ps of poles)
      for (let i = 0; i < ps.length - 1; i++) {
        const a = ps[i],
          b = ps[i + 1];
        for (const off of [-0.6, 0, 0.6]) {
          const dirAB = b.clone().sub(a).normalize();
          const sx = -dirAB.z * off,
            sz = dirAB.x * off;
          let prev: THREE.Vector3 | null = null;
          for (let k = 0; k <= 8; k++) {
            const t = k / 8;
            const q = new THREE.Vector3(a.x + (b.x - a.x) * t + sx, 7.9 - Math.sin(Math.PI * t) * 0.55, a.z + (b.z - a.z) * t + sz);
            if (prev) pts.push(prev.x, prev.y, prev.z, q.x, q.y, q.z);
            prev = q;
          }
        }
      }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1e1d1c, transparent: true, opacity: 0.55 })));
  }
  return group;
}

/**
 * Details that make a building read as lived-in: a darker plinth band at the base,
 * AC outdoor units hung on the walls, and DTH satellite dishes on the terraces.
 */
export function buildingDetails(buildings: { ring: THREE.Vector3[]; h: number }[], seed: number) {
  const R = rng(seed ^ 0x5bd1);
  const group = new THREE.Group();
  const plinth: THREE.BufferGeometry[] = [];
  const acs: THREE.Matrix4[] = [];
  const dishes: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const { ring, h } of buildings) {
    if (ring.length < 3 || Math.hypot(ring[0].x, ring[0].z) > 150) continue;
    const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    let longest = { len: 0, i: 0 };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > longest.len) longest = { len, i };
      if (len < 0.4) continue;
      // plinth: 0.45 m, 4 cm proud of the wall
      const g = new THREE.BoxGeometry(len + 0.08, 0.45, 0.08);
      g.rotateY(-Math.atan2(b.z - a.z, b.x - a.x));
      const m = new THREE.Vector3((a.x + b.x) / 2, 0.225, (a.z + b.z) / 2);
      const out = m.clone().sub(c).setY(0).normalize().multiplyScalar(0.03);
      g.translate(m.x + out.x, m.y, m.z + out.z);
      plinth.push(g);
      // an AC unit on some walls, at a random floor
      if (len > 3 && h > 3.5 && R() < 0.28) {
        const floors = Math.max(1, Math.floor(h / 3.2));
        const f = Math.floor(R() * floors);
        const t = 0.2 + R() * 0.6;
        const p = new THREE.Vector3(a.x + (b.x - a.x) * t, f * 3.2 + 2.1, a.z + (b.z - a.z) * t);
        const n = p.clone().sub(c).setY(0).normalize();
        p.addScaledVector(n, 0.22);
        acs.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(n.x, n.z)), new THREE.Vector3(1, 1, 1)));
      }
    }
    // a DTH dish on many terraces, near the longest edge, facing roughly south-ish
    if (R() < 0.45) {
      const a = ring[longest.i],
        b = ring[(longest.i + 1) % ring.length];
      const p = new THREE.Vector3((a.x + b.x) / 2, h + 1.0, (a.z + b.z) / 2).lerp(new THREE.Vector3(c.x, h + 1.0, c.z), 0.25);
      dishes.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, R() * 0.8 - 0.4, 0)), new THREE.Vector3(1, 1, 1)));
    }
  }
  if (plinth.length) {
    const pm = new THREE.Mesh(mergeGeometries(plinth), new THREE.MeshStandardMaterial({ color: 0x7c766c, roughness: 0.95 }));
    pm.receiveShadow = true;
    plinth.forEach((g) => g.dispose());
    group.add(pm);
  }
  if (acs.length) {
    const g = new THREE.BoxGeometry(0.8, 0.55, 0.3);
    const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xe9e7e2, roughness: 0.6 }), acs.length);
    // the fan grille, darker, on the front face
    const gr = new THREE.CircleGeometry(0.19, 16);
    gr.translate(0.12, 0, 0.152);
    const gm = new THREE.InstancedMesh(gr, new THREE.MeshStandardMaterial({ color: 0x3b3d40, roughness: 0.7 }), acs.length);
    acs.forEach((m, i) => {
      im.setMatrixAt(i, m);
      gm.setMatrixAt(i, m);
    });
    im.castShadow = true;
    group.add(im, gm);
  }
  if (dishes.length) {
    const dish = new THREE.SphereGeometry(0.38, 16, 8, 0, Math.PI * 2, 0, 0.55);
    const im = new THREE.InstancedMesh(dish, new THREE.MeshStandardMaterial({ color: 0xd9d9d6, roughness: 0.5, side: THREE.DoubleSide }), dishes.length);
    const pole = new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6);
    pole.translate(0, -0.5, 0);
    const pm = new THREE.InstancedMesh(pole, new THREE.MeshStandardMaterial({ color: 0x55575a }), dishes.length);
    dishes.forEach((m, i) => {
      im.setMatrixAt(i, m);
      const p = new THREE.Vector3().setFromMatrixPosition(m);
      pm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z));
    });
    im.castShadow = true;
    group.add(im, pm);
  }
  return group;
}

// ── moving traffic ──
type MKind = "sedan" | "hatch" | "suv" | "scooter" | "auto" | "bus" | "person";
interface Mover {
  seg: RoadSeg;
  t: number; // metres along the segment
  dir: 1 | -1;
  speed: number; // cruising
  v: number; // current
  kind: MKind;
  idx: number;
  off: number; // lateral offset from the centre line, towards the left of travel
  phase: number; // stride
  wait: number; // seconds left standing (people stop to chat, look at shops)
}
const LEN: Record<MKind, number> = { sedan: 4.2, hatch: 3.7, suv: 4.4, scooter: 1.8, auto: 2.7, bus: 10.5, person: 0.5 };

/**
 * Traffic that drives on the left, follows the vehicle ahead, carries on through junctions
 * (or turns round at a dead end), with riders on the scooters and people walking along the edges.
 * Busier near the plot, where the camera looks.
 */
export function movingTraffic(roads: RoadSeg[], seed: number, region: Region) {
  const keep = region.keepLeft ? 1 : -1;
  const R = rng(seed ^ 0x77a1);
  const group = new THREE.Group();
  // long streets in ~25 m pieces (joined end to end), so traffic gathers near the plot
  const pieces: RoadSeg[] = [];
  for (const r of roads) {
    const L = r.a.distanceTo(r.b);
    const n = Math.max(1, Math.round(L / 25));
    for (let i = 0; i < n; i++) pieces.push({ a: r.a.clone().lerp(r.b, i / n), b: r.a.clone().lerp(r.b, (i + 1) / n), w: r.w });
  }
  const segs = pieces.filter((r) => r.a.distanceTo(r.b) > 8 && Math.hypot((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2) < 95);
  if (!segs.length) return { group, tick: () => {} };
  const lenOf = (r: RoadSeg) => r.a.distanceTo(r.b);
  const weight = (r: RoadSeg) => lenOf(r) * (r.w >= 7 ? 1.6 : 1) / (1 + Math.hypot((r.a.x + r.b.x) / 2, (r.a.z + r.b.z) / 2) / 35);
  const total = segs.reduce((s2, r) => s2 + weight(r), 0);
  const pick = () => {
    let x = R() * total;
    for (const r of segs) if ((x -= weight(r)) <= 0) return r;
    return segs[0];
  };
  const lane = (w: number) => (w >= 7 ? Math.max(0.95, (w / 2 - 1.9) / 2 + 0.15) : Math.max(0.8, w / 4 - 0.2));
  const roadLen = segs.reduce((s2, r) => s2 + lenOf(r), 0);
  const NV = Math.min(64, Math.max(14, Math.round(roadLen / 11)));
  const NP = Math.min(44, Math.max(10, Math.round(roadLen / 18)));
  const movers: Mover[] = [];
  const count: Record<MKind, number> = { sedan: 0, hatch: 0, suv: 0, scooter: 0, auto: 0, bus: 0, person: 0 };
  const add = (kind: MKind, seg: RoadSeg) => {
    const speed = kind === "person" ? 1.1 + R() * 0.5 : kind === "scooter" ? 7 + R() * 4 : kind === "auto" ? 5.5 + R() * 2.5 : kind === "bus" ? 5.5 + R() * 2 : 6.5 + R() * 4;
    const dir: 1 | -1 = R() < 0.5 ? 1 : -1;
    const off = kind === "person" ? seg.w / 2 - 0.35 + R() * 0.45 : kind === "scooter" ? lane(seg.w) + 0.5 + R() * 0.3 : lane(seg.w);
    movers.push({ seg, t: R() * lenOf(seg), dir, speed, v: speed, kind, idx: count[kind]++, off: kind === "person" && R() < 0.5 ? -off : off, phase: R() * 6.28, wait: kind === "person" && R() < 0.25 ? 2 + R() * 8 : 0 });
  };
  for (let i = 0; i < NV; i++) {
    const seg = pick();
    const r = R();
    const kind: MKind = r < 0.36 ? "scooter" : r < 0.55 ? "hatch" : r < 0.68 ? "sedan" : r < 0.76 ? "suv" : r < 0.94 || seg.w < 7 ? (region.auto === null ? "hatch" : "auto") : "bus";
    add(kind, seg);
  }
  for (let i = 0; i < NP; i++) add("person", pick());
  const fleets = {} as Record<MKind, ReturnType<typeof fleet>>;
  const people = count.person ? crowd(count.person, seed ^ 0x9e37, region) : null;
  if (people) group.add(people.group);
  for (const k of Object.keys(count) as MKind[]) {
    if (!count[k] || k === "person") continue;
    fleets[k] = fleet(k, count[k], k === "auto" ? [region.auto ?? 0xf2c418] : k === "bus" ? region.bus : PALETTE[k], true);
    group.add(fleets[k].group);
  }
  // a rider on every moving scooter, sometimes a pillion
  const riders = movers.filter((m) => m.kind === "scooter");
  const pillion = riders.map(() => R() < 0.3);
  const nR = riders.length + pillion.filter(Boolean).length;
  // riders: the driver mostly a man; pillions anyone, women in sarees sitting side-saddle
  const riderStyle: ("man" | undefined)[] = [];
  const sideSaddle: boolean[] = [];
  riders.forEach((_, i) => {
    riderStyle.push(R() < 0.85 ? "man" : undefined);
    if (pillion[i]) riderStyle.push(undefined);
  });
  const riderF = nR ? crowd(nR, seed ^ 0x51ed, region, false, (i) => riderStyle[i]) : null;
  if (riderF) group.add(riderF.group);
  for (let i = 0; i < nR; i++) sideSaddle.push(R() < 0.5);
  const seat = new THREE.Matrix4().makeTranslation(0, -0.03, -0.22);
  const seat2 = new THREE.Matrix4().makeTranslation(0, 0.02, -0.62);
  const side2 = new THREE.Matrix4().compose(new THREE.Vector3(0.16, -0.02, -0.6), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), new THREE.Vector3(1, 1, 1));

  const up = new THREE.Vector3(0, 1, 0),
    m4 = new THREE.Matrix4(),
    tmp = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    one = new THREE.Vector3(1, 1, 1),
    p = new THREE.Vector3(),
    d = new THREE.Vector3(),
    side = new THREE.Vector3();
  let clock = 0;
  const place = (mv: Mover) => {
    const { a, b } = mv.seg;
    d.copy(b).sub(a).normalize();
    side.crossVectors(up, d).normalize();
    p.copy(a).addScaledVector(d, mv.t).addScaledVector(side, keep * mv.dir * mv.off);
    p.y = 0.02;
    q.setFromAxisAngle(up, Math.atan2(d.x, d.z) + (mv.dir === 1 ? 0 : Math.PI));
    m4.compose(p, q, one);
    if (mv.kind === "person") people!.set(mv.idx, m4, mv.phase, mv.v < 0.3 ? "stand" : "walk", mv.wait > 0 && mv.idx % 2 ? clock * 3 + mv.idx : 0);
    else fleets[mv.kind].set(mv.idx, m4);
  };
  movers.forEach((mv) => place(mv));
  // which segments meet at each end, for carrying on through junctions
  const near = (x: THREE.Vector3, y: THREE.Vector3) => Math.hypot(x.x - y.x, x.z - y.z) < 4;
  const tick = (dt: number) => {
    clock += dt;
    for (const mv of movers) {
      // follow the one ahead in the same lane
      let target = mv.speed;
      if (mv.kind !== "person")
        for (const o of movers) {
          if (o === mv || o.seg !== mv.seg || o.dir !== mv.dir || o.kind === "person") continue;
          if (Math.abs(o.off - mv.off) > 0.9) continue;
          const gap = (o.t - mv.t) * mv.dir - (LEN[o.kind] + LEN[mv.kind]) / 2;
          if (gap > 0 && gap < 8) target = Math.min(target, gap < 2 ? 0 : o.v * 0.95);
        }
      if (mv.kind === "person") {
        if (mv.wait > 0) {
          mv.wait -= dt;
          target = 0;
        } else if (R() < dt * 0.03) mv.wait = 3 + R() * 7;
      }
      mv.v += (target - mv.v) * Math.min(1, dt * (mv.kind === "person" ? 4 : 2.5));
      if (mv.kind === "person") mv.phase += mv.v * dt * 4.2;
      mv.t += mv.dir * mv.v * dt;
      const len = lenOf(mv.seg);
      if (mv.t > len || mv.t < 0) {
        const end = mv.dir === 1 ? mv.seg.b : mv.seg.a;
        const next = mv.kind === "person" ? [] : segs.filter((r) => r !== mv.seg && (near(end, r.a) || near(end, r.b)));
        if (next.length) {
          const r = next[Math.floor(R() * next.length)];
          mv.seg = r;
          if (near(end, r.a)) {
            mv.dir = 1;
            mv.t = 0;
          } else {
            mv.dir = -1;
            mv.t = lenOf(r);
          }
          if (mv.kind !== "person") mv.off = mv.kind === "scooter" ? lane(r.w) + 0.5 : lane(r.w);
        } else {
          mv.dir = (mv.dir * -1) as 1 | -1;
          mv.t = Math.max(0, Math.min(len, mv.t));
        }
      }
      // people bob a little as they walk
      place(mv);
    }
    if (riderF) {
      let j = 0;
      riders.forEach((mv, i) => {
        const { a, b } = mv.seg;
        d.copy(b).sub(a).normalize();
        side.crossVectors(up, d).normalize();
        p.copy(a).addScaledVector(d, mv.t).addScaledVector(side, keep * mv.dir * mv.off);
        p.y = 0.02;
        q.setFromAxisAngle(up, Math.atan2(d.x, d.z) + (mv.dir === 1 ? 0 : Math.PI));
        m4.compose(p, q, one);
        riderF.set(j, tmp.multiplyMatrices(m4, seat), 0, "ride");
        j++;
        if (pillion[i]) {
          riderF.set(j, tmp.multiplyMatrices(m4, sideSaddle[j] ? side2 : seat2), 0, "ride");
          j++;
        }
      });
      riderF.commit();
    }
    for (const k of Object.keys(fleets) as MKind[]) fleets[k].commit();
  };
  tick(0);
  return { group, tick };
}

// ── street lights ──
/** Street lights along every street, on the opposite side to the power poles. Glow at dusk. */
export function streetLights(roads: RoadSeg[], seed: number, avoid: (p: THREE.Vector3) => boolean) {
  const R = rng(seed ^ 0x3c3c);
  const pos: { p: THREE.Vector3; yaw: number }[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const r of roads) {
    const len = r.a.distanceTo(r.b);
    if (len < 8 || Math.hypot(r.a.x, r.a.z) > 150) continue;
    const d = r.b.clone().sub(r.a).normalize();
    const side = new THREE.Vector3().crossVectors(up, d).normalize();
    const s = R() < 0.5 ? -1 : 1;
    for (let t = 8 + R() * 8; t < len - 2; t += 24 + R() * 6) {
      const p = r.a.clone().addScaledVector(d, t).addScaledVector(side, s * (r.w / 2 + 0.5));
      if (avoid(p)) continue;
      // the arm reaches out over the road
      const toward = side.clone().multiplyScalar(-s);
      pos.push({ p: p.setY(0), yaw: Math.atan2(toward.x, toward.z) });
    }
  }
  const group = new THREE.Group();
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xf4efe2, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  if (pos.length) {
    const pole = new THREE.CylinderGeometry(0.06, 0.1, 7.5, 8);
    pole.translate(0, 3.75, 0);
    const arm = new THREE.BoxGeometry(0.07, 0.07, 1.8);
    arm.translate(0, 7.3, 0.85);
    const head = new THREE.BoxGeometry(0.32, 0.12, 0.6);
    head.translate(0, 7.22, 1.7);
    const metal = new THREE.MeshStandardMaterial({ color: 0x8e9196, roughness: 0.5, metalness: 0.6 });
    const pm = new THREE.InstancedMesh(pole, metal, pos.length);
    const am = new THREE.InstancedMesh(arm, metal, pos.length);
    const hm = new THREE.InstancedMesh(head, lampMat, pos.length);
    const m = new THREE.Matrix4(),
      q = new THREE.Quaternion();
    pos.forEach(({ p, yaw }, i) => {
      m.compose(p, q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1));
      pm.setMatrixAt(i, m);
      am.setMatrixAt(i, m);
      hm.setMatrixAt(i, m);
    });
    pm.castShadow = true;
    group.add(pm, am, hm);
  }
  /** 0 = day … 1 = night */
  const setNight = (k: number) => {
    lampMat.emissiveIntensity = 2.2 * k;
  };
  return { group, setNight };
}

// ── shops and billboards ──
const SHOPS_SOUTH = ["Sri Murugan Stores", "Annapoorna Tiffin Centre", "Lakshmi Medicals", "New Star Tailors", "Ganesh Hardwares", "Royal Mobiles", "Fresh Juice Corner", "Balaji Xerox & Prints", "Sai Sweets & Bakery", "Kumar Electricals", "Velan Provision Store", "Meenakshi Silks"];
const SHOPS_NORTH = ["Sharma General Store", "Shree Krishna Sweets", "Gupta Medical Hall", "Jain Hardware", "New Bombay Tailors", "Agrawal Kirana", "Royal Mobile Point", "Indore Namkeen Bhandar", "Sai Xerox Centre", "Verma Electricals", "Maa Durga Dairy", "Fresh Fruits Corner"];
const SHOPS_INTL = ["Corner Grocery", "City Pharmacy", "Main St Cafe", "Fresh Market", "Hardware & Tools", "Mobile Repairs", "Bakery", "Laundry", "Books & Stationery", "Florist", "Barber", "Deli"];
const SIGN_COLOURS = [
  ["#b3261e", "#fff4d6"],
  ["#1f4e9c", "#ffffff"],
  ["#f2c418", "#2a1d0e"],
  ["#1d7a46", "#ffffff"],
  ["#7a1f6b", "#ffe9a8"],
  ["#e5e1d6", "#a3201b"],
];
const ADS = [
  { t: "PLOTS FOR SALE", s: "Approved layout · Call 98XXX XXXXX", bg: ["#0f5c3a", "#1d8a56"], fg: "#fff7d6" },
  { t: "ADMISSIONS OPEN", s: "Bright Future School · 2027-28", bg: ["#1f3f8f", "#3d6fd1"], fg: "#ffffff" },
  { t: "STRONG HOMES", s: "Sunrise Cement · Built to last", bg: ["#9c2a1d", "#e0502c"], fg: "#fff3e0" },
  { t: "GRAND OPENING", s: "Mega Mart · Fresh every day", bg: ["#e8b512", "#f5d04a"], fg: "#3a1f00" },
  { t: "HOME LOANS", s: "Low EMI · Quick approval", bg: ["#5a1e78", "#8b3bb3"], fg: "#ffffff" },
];

const signTex = new Map<string, THREE.CanvasTexture>();
function signTexture(text: string, i: number) {
  const key = `${text}|${i}`;
  const hit = signTex.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  const [bg, fg] = SIGN_COLOURS[i % SIGN_COLOURS.length];
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.strokeStyle = fg;
  g.globalAlpha = 0.5;
  g.lineWidth = 3;
  g.strokeRect(6, 6, 500, 84);
  g.globalAlpha = 1;
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = 46;
  g.font = `800 ${size}px system-ui, sans-serif`;
  while (g.measureText(text).width > 470 && size > 20) g.font = `800 ${(size -= 2)}px system-ui, sans-serif`;
  g.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  signTex.set(key, t);
  return t;
}

const adTex = new Map<number, THREE.CanvasTexture>();
function adTexture(i: number) {
  const hit = adTex.get(i);
  if (hit) return hit;
  const a = ADS[i % ADS.length];
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 512, 256);
  gr.addColorStop(0, a.bg[0]);
  gr.addColorStop(1, a.bg[1]);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 256);
  // a bold swoosh
  g.fillStyle = "rgba(255,255,255,.12)";
  g.beginPath();
  g.ellipse(420, 230, 220, 90, -0.3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = a.fg;
  g.textAlign = "left";
  g.font = "900 62px system-ui, sans-serif";
  g.fillText(a.t, 28, 112, 460);
  g.font = "600 28px system-ui, sans-serif";
  g.fillText(a.s, 30, 168, 460);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  adTex.set(i, t);
  return t;
}

let shutterT: THREE.CanvasTexture | null = null;
function shutterTexture() {
  if (shutterT) return shutterT;
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#9da1a3";
  g.fillRect(0, 0, 64, 128);
  for (let y = 0; y < 128; y += 4) {
    g.fillStyle = "rgba(255,255,255,.18)";
    g.fillRect(0, y, 64, 1);
    g.fillStyle = "rgba(0,0,0,.18)";
    g.fillRect(0, y + 2, 64, 1);
  }
  shutterT = new THREE.CanvasTexture(c);
  shutterT.colorSpace = THREE.SRGBColorSpace;
  shutterT.wrapS = shutterT.wrapT = THREE.RepeatWrapping;
  return shutterT;
}

let openT: THREE.CanvasTexture | null = null;
/** An open shop front: lit interior, shelves of goods, a counter. */
function openShopTexture() {
  if (openT) return openT;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, "#f3e4c4");
  gr.addColorStop(1, "#9c8a6c");
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 128);
  const R = rng(9);
  const cols = ["#c0392b", "#2e86c1", "#f1c40f", "#27ae60", "#8e44ad", "#e67e22", "#ecf0f1"];
  for (let row = 0; row < 3; row++) {
    g.fillStyle = "#6b5232";
    g.fillRect(0, 22 + row * 28, 256, 3);
    for (let x = 4; x < 252; x += 6 + R() * 6) {
      g.fillStyle = cols[Math.floor(R() * cols.length)];
      const h = 8 + R() * 14;
      g.fillRect(x, 22 + row * 28 - h, 4 + R() * 3, h);
    }
  }
  g.fillStyle = "#5a4530";
  g.fillRect(20, 96, 216, 32);
  openT = new THREE.CanvasTexture(c);
  openT.colorSpace = THREE.SRGBColorSpace;
  return openT;
}

/**
 * Shops on the ground floor of buildings facing a street: a painted signboard over a rolling
 * shutter (some open, lit, with goods on the shelves). Billboards on poles by the wider streets
 * and a few on rooftops facing them.
 */
export function shopsAndBillboards(buildings: { ring: THREE.Vector3[]; h: number }[], roads: RoadSeg[], seed: number, region: Region, avoid: (p: THREE.Vector3) => boolean) {
  const R = rng(seed ^ 0x51a9);
  const group = new THREE.Group();
  const names = region.shops === "south" ? SHOPS_SOUTH : region.shops === "north" ? SHOPS_NORTH : SHOPS_INTL;
  const up = new THREE.Vector3(0, 1, 0);
  const nearRoad = (p: THREE.Vector3) => {
    let best = { d: 1e9, w: 0, dir: new THREE.Vector3() };
    for (const r of roads) {
      const ab = r.b.clone().sub(r.a);
      const L2 = ab.lengthSq() || 1;
      const t = Math.max(0, Math.min(1, p.clone().sub(r.a).dot(ab) / L2));
      const q = r.a.clone().addScaledVector(ab, t);
      const d = Math.hypot(p.x - q.x, p.z - q.z) - r.w / 2;
      if (d < best.d) best = { d, w: r.w, dir: ab.normalize() };
    }
    return best;
  };
  const shutterM = new THREE.MeshStandardMaterial({ map: shutterTexture(), roughness: 0.55, metalness: 0.5 });
  const openM = new THREE.MeshStandardMaterial({ map: openShopTexture(), emissive: 0xffffff, emissiveMap: openShopTexture(), emissiveIntensity: 0.25, roughness: 0.8 });
  const boardBack = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.7 });
  let shops = 0;
  const roofAds: { p: THREE.Vector3; yaw: number; h: number }[] = [];
  for (const { ring, h } of buildings) {
    if (ring.length < 3 || Math.hypot(ring[0].x, ring[0].z) > 130) continue;
    const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len < 3.2) continue;
      const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      const nr = nearRoad(mid);
      if (nr.d > 5 || nr.w < 4.5 || avoid(mid)) continue;
      const out = mid.clone().sub(c).setY(0).normalize();
      // only the face that looks at the street
      const along = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
      if (Math.abs(along.dot(nr.dir)) < 0.6) continue;
      if (R() > (nr.w >= 6.5 ? 0.75 : 0.45)) continue;
      const yaw = Math.atan2(out.x, out.z);
      const q = new THREE.Quaternion().setFromAxisAngle(up, yaw);
      const sw = Math.min(len * 0.85, 7.5);
      // shutter / open front
      const open = R() < 0.55;
      const front = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.94, 2.6), open ? openM : shutterM);
      front.position.copy(mid).addScaledVector(out, 0.04).setY(1.35);
      front.quaternion.copy(q);
      group.add(front);
      // signboard over it
      const board = new THREE.Mesh(new THREE.BoxGeometry(sw, 0.8, 0.08), boardBack);
      board.position.copy(mid).addScaledVector(out, 0.08).setY(3.05);
      board.quaternion.copy(q);
      const face = new THREE.Mesh(new THREE.PlaneGeometry(sw * 0.98, 0.76), new THREE.MeshStandardMaterial({ map: signTexture(names[shops % names.length], shops + Math.floor(R() * 3)), roughness: 0.6 }));
      face.position.copy(mid).addScaledVector(out, 0.13).setY(3.05);
      face.quaternion.copy(q);
      group.add(board, face);
      shops++;
      if (nr.w >= 7 && h >= 6 && R() < 0.12 && roofAds.length < 4 && Math.hypot(mid.x, mid.z) > 28) roofAds.push({ p: mid.clone().addScaledVector(out, -1.5), yaw, h });
      break; // one shopfront per building
    }
  }
  // billboards: on poles by the wider streets, facing the traffic
  const adPos: { p: THREE.Vector3; yaw: number; y: number }[] = roofAds.map((r) => ({ p: r.p, yaw: r.yaw, y: r.h + 2.6 }));
  const wide = roads.filter((r) => r.w >= 6.5 && r.a.distanceTo(r.b) > 25 && Math.hypot(r.a.x, r.a.z) < 140);
  for (const r of wide) {
    if (adPos.length >= 8) break;
    if (R() > 0.55) continue;
    const d = r.b.clone().sub(r.a).normalize();
    const side = new THREE.Vector3().crossVectors(up, d).normalize();
    const s = R() < 0.5 ? -1 : 1;
    const p = r.a.clone().addScaledVector(d, 6 + R() * (r.a.distanceTo(r.b) - 12)).addScaledVector(side, s * (r.w / 2 + 2.2));
    if (avoid(p) || Math.hypot(p.x, p.z) < 28) continue;
    // angled ~35° to the road so drivers see it
    adPos.push({ p: p.setY(0), yaw: Math.atan2(d.x, d.z) + s * 0.6, y: 6.2 });
  }
  const legM = new THREE.MeshStandardMaterial({ color: 0x9a9ea2, roughness: 0.5, metalness: 0.6 });
  adPos.forEach(({ p, yaw, y }, i) => {
    const q = new THREE.Quaternion().setFromAxisAngle(up, yaw);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.2, 0.2), legM);
    frame.position.set(p.x, y, p.z);
    frame.quaternion.copy(q);
    frame.castShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: adTexture(i + Math.floor(seed % 5)), roughness: 0.5, emissive: 0xffffff, emissiveMap: adTexture(i + Math.floor(seed % 5)), emissiveIntensity: 0.08 }));
    face.position.set(p.x, y, p.z).add(new THREE.Vector3(0, 0, 0.11).applyQuaternion(q));
    face.quaternion.copy(q);
    const back = face.clone();
    back.position.set(p.x, y, p.z).add(new THREE.Vector3(0, 0, -0.11).applyQuaternion(q));
    back.rotateY(Math.PI);
    group.add(frame, face, back);
    const base = y - 1.6;
    for (const off of [-1.8, 1.8]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, base, 8), legM);
      leg.position.set(p.x, base / 2, p.z).add(new THREE.Vector3(off, 0, 0).applyQuaternion(q));
      leg.castShadow = true;
      group.add(leg);
    }
  });
  return { group, shops, billboards: adPos.length, openMat: openM };
}

/**
 * Depth on the facades, the way Indian buildings actually look: a projecting slab (chajja)
 * at every floor on the long faces, balconies with MS railings on some of them, and a
 * staircase room (mumty) with its door on most terraces.
 */
export function buildingDepth(buildings: { ring: THREE.Vector3[]; h: number }[], seed: number, withMumty: boolean, keepClear: (p: THREE.Vector3) => boolean = () => false) {
  const R = rng(seed ^ 0x2f17);
  const slabs: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  const mumty: THREE.BufferGeometry[] = [];
  const doors: THREE.BufferGeometry[] = [];
  for (const { ring, h } of buildings) {
    if (ring.length < 3 || h < 5 || Math.hypot(ring[0].x, ring[0].z) > 140) continue;
    const c = ring.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
    const floors = Math.max(1, Math.round(h / 3.2));
    let longest = { len: 0, i: 0 };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        b = ring[(i + 1) % ring.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      if (len > longest.len) longest = { len, i };
      if (len < 4.5) continue;
      const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
      const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      const out = mid.clone().sub(c).setY(0).normalize();
      const along = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
      if (keepClear(mid)) continue;
      const balcony = R() < 0.55;
      for (let f = 1; f < floors; f++) {
        const y = f * 3.2;
        // sunshade slab along the face
        const sl = new THREE.BoxGeometry(len * 0.92, 0.1, 0.5);
        sl.rotateY(yaw);
        sl.translate(mid.x + out.x * 0.25, y + 0.05, mid.z + out.z * 0.25);
        slabs.push(sl);
        if (balcony && len > 6 && R() < 0.8) {
          // a 3–4 m balcony: deeper slab, parapet with a railing above it
          const bw = 3 + R() * 1.2;
          const off = (R() - 0.5) * (len - bw - 1);
          const p = mid.clone().addScaledVector(along, off);
          const deck = new THREE.BoxGeometry(bw, 0.14, 1.1);
          deck.rotateY(yaw);
          deck.translate(p.x + out.x * 0.55, y - 0.02, p.z + out.z * 0.55);
          slabs.push(deck);
          const wall = new THREE.BoxGeometry(bw, 0.45, 0.1);
          wall.rotateY(yaw);
          wall.translate(p.x + out.x * 1.08, y + 0.27, p.z + out.z * 1.08);
          slabs.push(wall);
          const bar = new THREE.BoxGeometry(bw, 0.04, 0.04);
          bar.rotateY(yaw);
          bar.translate(p.x + out.x * 1.08, y + 0.98, p.z + out.z * 1.08);
          rails.push(bar);
          for (let k = 0; k <= Math.floor(bw / 0.15); k++) {
            const v = new THREE.BoxGeometry(0.025, 0.5, 0.025);
            const q = p.clone().addScaledVector(along, -bw / 2 + k * 0.15);
            v.translate(q.x + out.x * 1.08, y + 0.74, q.z + out.z * 1.08);
            rails.push(v);
          }
        }
      }
    }
    // staircase room on the terrace, door facing the middle of the roof
    if (withMumty && R() < 0.75 && longest.len > 5) {
      const a = ring[longest.i],
        b = ring[(longest.i + 1) % ring.length];
      const yaw = -Math.atan2(b.z - a.z, b.x - a.x);
      const t = 0.2 + R() * 0.6;
      const edge = new THREE.Vector3(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t);
      const inward = c.clone().setY(0).sub(edge).normalize();
      const p = edge.addScaledVector(inward, 1.7);
      const m = new THREE.BoxGeometry(2.8, 2.5, 3.2);
      m.rotateY(yaw);
      m.translate(p.x, h + 1.25, p.z);
      mumty.push(m);
      const roof = new THREE.BoxGeometry(3.2, 0.12, 3.6);
      roof.rotateY(yaw);
      roof.translate(p.x, h + 2.56, p.z);
      mumty.push(roof);
      const d = new THREE.BoxGeometry(0.9, 2.0, 0.05);
      d.rotateY(yaw);
      d.translate(p.x + inward.x * 1.62, h + 1.0, p.z + inward.z * 1.62);
      doors.push(d);
    }
  }
  const group = new THREE.Group();
  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, shadow = true) => {
    if (!gs.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g))), m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(slabs, new THREE.MeshStandardMaterial({ color: 0xe4ddd0, roughness: 0.9 }));
  add(rails, new THREE.MeshStandardMaterial({ color: 0x3a3c3f, roughness: 0.5, metalness: 0.6 }));
  add(mumty, new THREE.MeshStandardMaterial({ color: 0xd9d0c0, roughness: 0.92 }));
  add(doors, new THREE.MeshStandardMaterial({ color: 0x5b3b26, roughness: 0.7 }), false);
  return group;
}
