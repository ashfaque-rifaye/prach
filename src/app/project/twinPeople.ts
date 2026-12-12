import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pickStyle, type Region, type Style } from "./twinRegion";

/**
 * People on an Indian street: articulated figures (hips, shoulders) that walk with a proper
 * stride and arm swing, stand and chat, or sit astride a scooter. Men in shirts and trousers
 * or kurtas; women in sarees (with the pallu over the shoulder) or salwar kameez.
 * Every body part is one InstancedMesh, so a whole crowd is a handful of draw calls.
 */

export type Pose = "walk" | "stand" | "ride";

const SHIRT = [0xf3f1ec, 0xf3f1ec, 0xdfe7f1, 0x9cb6d8, 0x3b5f9e, 0x7f8c8d, 0xc9b79c, 0x2f8f5b, 0x8b2f3c, 0xe8d9b5];
const TROUSER = [0x24252b, 0x3a3f4b, 0x2c3440, 0x5a4b3c, 0x7d7466, 0x1d2a44];
const SAREE = [0xc0392b, 0xe67e22, 0x8e44ad, 0xd35d8a, 0x16a085, 0xf1c40f, 0x2e86c1, 0xa93226, 0x1e8449, 0xd4ac0d];
const VESHTI_TOP = [0xf4f1e6, 0xf4f1e6, 0xe9eef5, 0xdfe7f1, 0xc9d6c3];
const SALWAR = [0xf5b7b1, 0xaed6f1, 0xf9e79f, 0xd7bde2, 0xa3e4d7, 0xfad7a0];

function cap(r: number, len: number, y: number) {
  const g = new THREE.CapsuleGeometry(r, len, 4, 10);
  g.translate(0, y, 0);
  return g;
}
const flat = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
  return n;
};
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map(flat));

// geometry, in metres, pivots at the origin for limbs
const HIP_Y = 0.9,
  SHOULDER_Y = 1.4;
function parts(style: Style) {
  // torso: a slightly flattened capsule, narrower at the waist for women
  const torso = cap(0.155, 0.36, 1.18);
  const male = style === "man" || style === "veshti";
  torso.scale(male ? 1.18 : 1.05, 1, 0.72);
  const neck = cap(0.05, 0.06, 1.43);
  const head = new THREE.SphereGeometry(0.105, 14, 12);
  head.scale(0.92, 1.08, 1);
  head.translate(0, 1.56, 0);
  // hair: a cap on the back and top; women's with a bun / plait
  const hairCap = new THREE.SphereGeometry(0.112, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  hairCap.scale(0.94, 1.05, 1.04);
  hairCap.rotateX(-0.25);
  hairCap.translate(0, 1.575, -0.01);
  const hair: THREE.BufferGeometry[] = [hairCap];
  if (!male) {
    const bun = new THREE.SphereGeometry(0.06, 10, 8);
    bun.translate(0, 1.55, -0.11);
    const plait = cap(0.03, 0.3, 1.33);
    plait.translate(0, 0, -0.1);
    hair.push(bun, plait);
  }
  const arm = cap(0.042, 0.56, -0.32); // hangs from the shoulder
  const hand = new THREE.SphereGeometry(0.045, 8, 6);
  hand.translate(0, -0.66, 0);
  const sleeve = cap(0.055, 0.16, -0.12);
  const leg = cap(0.068, 0.74, -0.45); // hangs from the hip
  const foot = new THREE.BoxGeometry(0.09, 0.06, 0.22);
  foot.translate(0, -0.87, 0.05);
  const clothes: THREE.BufferGeometry[] = [torso];
  if (style === "saree") {
    // pleated skirt to the ankles, and the pallu across the chest over the left shoulder
    const skirt = new THREE.CylinderGeometry(0.17, 0.27, 0.92, 16, 1, true);
    skirt.translate(0, 0.5, 0);
    const pallu = new THREE.BoxGeometry(0.16, 0.62, 0.02);
    pallu.rotateZ(0.55);
    pallu.translate(0.02, 1.2, 0.12);
    const drape = new THREE.BoxGeometry(0.18, 0.6, 0.02);
    drape.translate(-0.12, 1.05, -0.12);
    clothes.push(skirt, pallu, drape);
  } else if (style === "salwar") {
    // a long kameez to the knee, dupatta over the shoulders
    const kameez = new THREE.CylinderGeometry(0.17, 0.23, 0.55, 14, 1, true);
    kameez.translate(0, 0.78, 0);
    const dupatta = new THREE.TorusGeometry(0.17, 0.025, 6, 16, Math.PI);
    dupatta.rotateX(Math.PI / 2 + 0.3);
    dupatta.translate(0, 1.33, 0.02);
    clothes.push(kameez, dupatta);
  }
  return {
    clothes: merge(clothes),
    skin: merge([neck, head]),
    hair: merge(hair),
    armSkin: merge([arm, hand]),
    sleeve: merge([sleeve]),
    leg: merge([leg]),
    foot: merge([foot]),
  };
}

const cache = new Map<Style, ReturnType<typeof parts>>();
const geo = (s: Style) => {
  let g = cache.get(s);
  if (!g) cache.set(s, (g = parts(s)));
  return g;
};

let blob: THREE.CanvasTexture | null = null;
function blobTex() {
  if (blob) return blob;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(16, 16, 2, 16, 16, 16);
  gr.addColorStop(0, "rgba(0,0,0,1)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return (blob = new THREE.CanvasTexture(c));
}

/** A crowd of one style: n people, each posed every frame from a base matrix and a stride phase. */
function styleCrowd(style: Style, n: number, R: () => number, ground: boolean, skinSet: number[]) {
  const g = geo(style);
  const group = new THREE.Group();
  const mk = (geom: THREE.BufferGeometry, m: THREE.Material) => {
    const im = new THREE.InstancedMesh(geom, m, Math.max(1, n));
    im.count = n;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    group.add(im);
    return im;
  };
  const cloth = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  const skinM = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const clothes = mk(g.clothes, cloth);
  const skin = mk(g.skin, skinM);
  const hair = mk(g.hair, new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.7 }));
  const armL = mk(g.armSkin, skinM),
    armR = mk(g.armSkin, skinM);
  const slL = mk(g.sleeve, cloth),
    slR = mk(g.sleeve, cloth);
  // men show trousers; under a saree or kameez the legs still move (trousers / salwar below)
  const legM = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const legL = mk(g.leg, legM),
    legR = mk(g.leg, legM);
  const footM = new THREE.MeshStandardMaterial({ color: 0x2a1f18, roughness: 0.7 });
  const ftL = mk(g.foot, footM),
    ftR = mk(g.foot, footM);
  const sg = new THREE.PlaneGeometry(0.75, 0.75);
  sg.rotateX(-Math.PI / 2);
  sg.translate(0, 0.03, 0);
  const sh = mk(sg, new THREE.MeshBasicMaterial({ map: blobTex(), color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
  sh.visible = ground;
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const top = style === "saree" ? SAREE : style === "salwar" ? SALWAR : style === "veshti" ? VESHTI_TOP : SHIRT;
    const col = top[Math.floor(R() * top.length)];
    clothes.setColorAt(i, c.set(col));
    slL.setColorAt(i, c);
    slR.setColorAt(i, c);
    const sk = skinSet[Math.floor(R() * skinSet.length)];
    skin.setColorAt(i, c.set(sk));
    armL.setColorAt(i, c);
    armR.setColorAt(i, c);
    // veshti / dhoti: white cotton to the ankle; western women: jeans or dark trousers
    const lw = style === "man" || style === "woman" ? TROUSER[Math.floor(R() * TROUSER.length)] : style === "veshti" ? 0xf4f1e6 : style === "salwar" ? 0xf2efe8 : col;
    legL.setColorAt(i, c.set(lw));
    legR.setColorAt(i, c);
  }
  const L = new THREE.Matrix4(),
    T = new THREE.Matrix4(),
    Rx = new THREE.Matrix4(),
    Rz = new THREE.Matrix4(),
    out = new THREE.Matrix4();
  const limb = (im: THREE.InstancedMesh, i: number, base: THREE.Matrix4, x: number, y: number, ax: number, az = 0) => {
    T.makeTranslation(x, y, 0);
    Rx.makeRotationX(ax);
    Rz.makeRotationZ(az);
    L.multiplyMatrices(T, Rx).multiply(Rz);
    im.setMatrixAt(i, out.multiplyMatrices(base, L));
  };
  const lift = new THREE.Matrix4();
  return {
    group,
    /** phase: stride angle in radians; pose decides the limbs. */
    set(i: number, base: THREE.Matrix4, phase: number, pose: Pose, talk = 0) {
      let legA = 0,
        legB = 0,
        armA = 0,
        armB = 0,
        bob = 0;
      if (pose === "walk") {
        const s = Math.sin(phase);
        legA = s * 0.42;
        legB = -s * 0.42;
        armA = -s * 0.38;
        armB = s * 0.38;
        bob = Math.abs(Math.cos(phase)) * 0.03;
      } else if (pose === "ride") {
        legA = legB = -1.25;
        armA = armB = -0.95;
      } else {
        // standing: weight on one leg, a hand moving while talking
        legA = 0.04;
        legB = -0.04;
        armA = talk ? -0.5 - Math.sin(talk) * 0.25 : 0.05;
        armB = -0.05;
      }
      lift.makeTranslation(0, bob, 0);
      const b = out.clone().multiplyMatrices(base, lift);
      clothes.setMatrixAt(i, b);
      skin.setMatrixAt(i, b);
      hair.setMatrixAt(i, b);
      sh.setMatrixAt(i, base);
      limb(armL, i, b, 0.215, SHOULDER_Y, armA, 0.08);
      limb(armR, i, b, -0.215, SHOULDER_Y, armB, -0.08);
      limb(slL, i, b, 0.215, SHOULDER_Y, armA, 0.08);
      limb(slR, i, b, -0.215, SHOULDER_Y, armB, -0.08);
      limb(legL, i, b, 0.095, HIP_Y, legA);
      limb(legR, i, b, -0.095, HIP_Y, legB);
      limb(ftL, i, b, 0.095, HIP_Y, legA);
      limb(ftR, i, b, -0.095, HIP_Y, legB);
    },
    commit() {
      for (const im of group.children as THREE.InstancedMesh[]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
    },
  };
}

/** A mixed crowd: about half men, the rest in sarees or salwar kameez. */
export function crowd(n: number, seed: number, region: Region, ground = true, force?: (i: number) => Style | undefined) {
  let s = seed >>> 0 || 7;
  const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const styles: Style[] = [];
  for (let i = 0; i < n; i++) {
    const r = R();
    styles.push(force?.(i) ?? pickStyle(region, r));
  }
  const groups = new THREE.Group();
  const by: Record<Style, { c: ReturnType<typeof styleCrowd>; idx: number[] }> = {} as never;
  const slot: [Style, number][] = [];
  for (const st of ["man", "veshti", "saree", "salwar", "woman"] as Style[]) {
    const ids = styles.map((x, i) => (x === st ? i : -1)).filter((i) => i >= 0);
    if (!ids.length) continue;
    const c = styleCrowd(st, ids.length, R, ground, region.skin);
    by[st] = { c, idx: ids };
    ids.forEach((id, j) => (slot[id] = [st, j]));
    groups.add(c.group);
  }
  return {
    group: groups,
    set(i: number, base: THREE.Matrix4, phase: number, pose: Pose, talk = 0) {
      const [st, j] = slot[i];
      by[st].c.set(j, base, phase, pose, talk);
    },
    commit() {
      for (const st of Object.keys(by) as Style[]) by[st].c.commit();
    },
  };
}
