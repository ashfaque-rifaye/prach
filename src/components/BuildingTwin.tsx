"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Clapperboard, Eye, Layers, ScanEye } from "lucide-react";
import { C, CameraGlide, FLOOR_H, PLINTH, buildEnvelope, buildHouse, createRenderer, createScene, dashedRect, disposeScene, groundPatch, roseSlice, tree } from "@/lib/twin/kit";
import { PACKS } from "@/lib/rules/packs";
import type { Check, Observation, Permit } from "@/lib/types";

type Mode = "xray" | "sanctioned" | "built";

/**
 * The memo's 3D twin of one building. Built from the permit and the agreed
 * observation; every deviation is a pickable object that the memo cards can
 * fly the camera to, and vice versa.
 */
export function BuildingTwin({
  permit,
  obs,
  checks,
  focus,
  onPick,
  className = "",
}: {
  permit: Permit;
  obs?: Observation;
  checks: Check[];
  focus: string | null;
  onPick: (checkId: string) => void;
  className?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<{ focus: (id: string | null) => void; mode: (m: Mode) => void; replay: () => void } | null>(null);
  const [mode, setMode] = useState<Mode>("xray");
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const el = wrap.current!;
    const cv = canvas.current!;
    const renderer = createRenderer(cv);
    const { scene } = createScene(renderer);
    scene.background = new THREE.Color(0x0a0b17);
    scene.fog = new THREE.Fog(0x0a0b17, 70, 160);
    const camera = new THREE.PerspectiveCamera(36, 1, 0.3, 400);
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = true;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 10;
    controls.maxDistance = 90;
    controls.enablePan = false;
    const glide = new CameraGlide(camera, controls.target);

    const pack = PACKS[permit.jurisdiction];
    const status = (id: string) => checks.find((c) => c.id === id)?.status;
    const pw = permit.plotWidthM;
    const pd = Math.max(12, Math.min(40, (permit.plotAreaSqft * 0.0929) / pw));
    const val = (o: { value: number | null } | undefined, d: number) => (o && o.value !== null ? o.value : d);
    const builtFloors = obs?.storeys.agreement === "agree" && obs.storeys.value ? obs.storeys.value : permit.sanctionedStoreys;
    const bFront = val(obs?.setbacks.front, permit.setbacks.front);
    const bRear = val(obs?.setbacks.rear, permit.setbacks.rear);
    const bS1 = val(obs?.setbacks.side1, permit.setbacks.side1);
    const bS2 = val(obs?.setbacks.side2, permit.setbacks.side2);
    const reqFront = Math.max(permit.setbacks.front, pack.status === "ready" ? pack.frontSetbackM(permit.areaClass, permit.roadWidthM) : 0);
    const shop = obs?.groundFloorUse.value === "commercial" || obs?.groundFloorUse.value === "mixed";
    const roof = obs?.rooftop.value;
    const terrace = roof === "partial_floor" ? "partial" : roof === "room" ? "room" : "none";

    // ground, road, plot
    const base = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshBasicMaterial({ color: 0x0b0c18 }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.03;
    scene.add(base);
    const road = groundPatch(120, permit.roadWidthM, C.road, 1, 0);
    road.position.z = -permit.roadWidthM / 2 - 1.2;
    scene.add(road);
    for (let x = -60; x < 60; x += 6) {
      const d = groundPatch(2.6, 0.16, 0xffffff, 0.5, 0.02);
      d.position.set(x, 0.02, road.position.z);
      scene.add(d);
    }
    const plot = new THREE.Group();
    const pg = groundPatch(pw, pd, C.plot, 1, 0.03);
    pg.position.z = pd / 2;
    plot.add(pg, dashedRect(pw, pd, 0x8890b8));
    // neighbours, faded, for context
    for (const s of [-1, 1]) {
      const n = buildHouse({ width: pw - 1.7, depth: pd - 3.5, sanctionedFloors: 2, builtFloors: 2, shop: false, terrace: "none", seed: s + 40 });
      n.group.position.set(s * (pw + 0.2), 0, 1.8);
      n.group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = (m.material as THREE.Material).clone();
          (m.material as THREE.Material).transparent = true;
          (m.material as THREE.MeshStandardMaterial).opacity = 0.18;
          m.castShadow = false;
        }
      });
      plot.add(n.group);
    }
    plot.add(tree(pw / 2 + 2.2, -1.6, 1));
    scene.add(plot);

    const hw = pw - bS1 - bS2;
    const hd = pd - bFront - bRear;
    const house = buildHouse({ width: hw, depth: hd, sanctionedFloors: permit.sanctionedStoreys, builtFloors, shop, terrace, seed: 3 });
    house.group.position.set(-pw / 2 + bS1 + hw / 2, 0, bFront);
    scene.add(house.group);

    const sanH = permit.sanctionedHeightM;
    const ew = pw - permit.setbacks.side1 - permit.setbacks.side2;
    const ed = pd - reqFront - permit.setbacks.rear;
    const envelope = buildEnvelope(ew, ed, sanH);
    envelope.position.set(-pw / 2 + permit.setbacks.side1 + ew / 2, 0, reqFront);
    scene.add(envelope);

    // pickable deviation zones
    const zones = new Map<string, THREE.Object3D>();
    const H0 = PLINTH + builtFloors * FLOOR_H;
    const roseZone = (w: number, d: number, x: number, z: number) => {
      const s = roseSlice(Math.max(0.05, w), H0, Math.max(0.05, d));
      s.position.set(x, 0, z - d / 2);
      s.position.z = z;
      (s.userData.fill as THREE.Mesh).position.z = 0;
      scene.add(s);
      (s.userData.fill as THREE.Mesh).userData.group = s;
      return s.userData.fill as THREE.Mesh;
    };
    if (status("setback_front") === "deviation" && bFront < reqFront) zones.set("setback_front", roseZone(hw, reqFront - bFront, house.group.position.x, bFront + (reqFront - bFront) / 2));
    const statSides = pack.sideSetbacksM(pw, val(obs?.heightM, sanH)) ?? [permit.setbacks.side1, permit.setbacks.side2];
    const reqS1 = Math.max(permit.setbacks.side1, statSides[0]);
    const reqS2 = Math.max(permit.setbacks.side2, statSides[1]);
    if (status("setback_side1") === "deviation") zones.set("setback_side1", roseZone(reqS1 - bS1, hd, -pw / 2 + bS1 + (reqS1 - bS1) / 2, bFront + hd / 2));
    if (status("setback_side2") === "deviation") zones.set("setback_side2", roseZone(reqS2 - bS2, hd, pw / 2 - bS2 - (reqS2 - bS2) / 2, bFront + hd / 2));
    const reqRear = Math.max(permit.setbacks.rear, pack.status === "ready" ? pack.rearSetbackM(val(obs?.heightM, sanH)) : 0);
    if (status("setback_rear") === "deviation") zones.set("setback_rear", roseZone(hw, reqRear - bRear, house.group.position.x, pd - bRear - (reqRear - bRear) / 2));
    const extraFloors = house.floors.slice(permit.sanctionedStoreys);
    if (extraFloors.length) {
      zones.set("floors", extraFloors[extraFloors.length - 1]);
      zones.set("height", extraFloors[extraFloors.length - 1]);
    }
    if (house.terrace) zones.set("rooftop", house.terrace);
    if (house.shopFront) zones.set("use", house.shopFront);
    for (const [id, o] of zones) o.traverse((x) => (x.userData.check = id));

    // camera framing per check
    const hc = new THREE.Vector3(house.group.position.x, 0, bFront + hd / 2);
    const H = PLINTH + builtFloors * FLOOR_H;
    const shots: Record<string, [THREE.Vector3, THREE.Vector3]> = {
      home: [new THREE.Vector3(-24, 22, -26).add(hc), hc.clone().setY(H * 0.45)],
      floors: [new THREE.Vector3(-22, H + 8, -26).add(hc), hc.clone().setY(H - 3)],
      height: [new THREE.Vector3(-26, H * 0.6, -6).add(hc), hc.clone().setY(H * 0.5)],
      setback_front: [new THREE.Vector3(hc.x - 9, 15, -13), new THREE.Vector3(hc.x, 0, (bFront + reqFront) / 2 + 1.5)],
      setback_rear: [new THREE.Vector3(8, 12, pd + 14), new THREE.Vector3(hc.x, 0, pd - 1)],
      setback_side1: [new THREE.Vector3(-pw / 2 - 12, 10, bFront + hd / 2 - 6), new THREE.Vector3(-pw / 2 + bS1, 0, bFront + hd / 2)],
      setback_side2: [new THREE.Vector3(pw / 2 + 12, 10, bFront + hd / 2 - 6), new THREE.Vector3(pw / 2 - bS2, 0, bFront + hd / 2)],
      use: [new THREE.Vector3(hc.x - 3, 3.2, -9), new THREE.Vector3(hc.x, 1.6, bFront)],
      stilt: [new THREE.Vector3(hc.x - 3, 3.2, -9), new THREE.Vector3(hc.x, 1.6, bFront)],
      basement: [new THREE.Vector3(hc.x - 3, 3.2, -9), new THREE.Vector3(hc.x, 1.0, bFront)],
      rooftop: [new THREE.Vector3(hc.x - 8, H + 9, bFront + hd + 6), new THREE.Vector3(hc.x, H + 1, bFront + hd - 2)],
    };
    camera.position.set(-60, 55, -70).add(hc);
    controls.target.copy(hc);

    let modeNow: Mode = "xray";
    let focused: THREE.Object3D | null = null;
    const applyMode = (m: Mode) => {
      modeNow = m;
      envelope.visible = m !== "built";
      for (const f of extraFloors) f.visible = m !== "sanctioned";
      if (house.terrace) house.terrace.visible = m !== "sanctioned";
      for (const z of zones.values()) if (z.userData.group) (z.userData.group as THREE.Object3D).visible = m === "xray";
      for (const mm of house.extraMats) {
        mm.color.set(m === "xray" ? C.rose : C.concrete);
        mm.emissiveIntensity = m === "xray" ? 0.5 : 0;
      }
    };
    applyMode("xray");

    const focusOn = (id: string | null) => {
      focused = id ? zones.get(id) ?? null : null;
      const s = (id && shots[id]) || shots.home;
      controls.enabled = false;
      glide.to(s[0], s[1]);
    };

    // build-up replay: floors rise one by one, extra floors flash in rose
    let replayT = -1;
    const replay = () => {
      replayT = 0;
      house.floors.forEach((f) => (f.visible = false));
      if (house.terrace) house.terrace.visible = false;
      focusOn(null);
    };

    // picking
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pickables: THREE.Object3D[] = [];
    for (const z of zones.values()) z.traverse((o) => (o as THREE.Mesh).isMesh && pickables.push(o));
    const pickAt = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return (ray.intersectObjects(pickables, false)[0]?.object.userData.check as string | undefined) ?? null;
    };
    let down = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return; // was a drag
      const id = pickAt(e);
      if (id) pickRef.current(id);
    };
    const onMove = (e: PointerEvent) => (cv.style.cursor = pickAt(e) ? "pointer" : "grab");
    cv.addEventListener("pointerdown", onDown);
    cv.addEventListener("pointerup", onUp);
    cv.addEventListener("pointermove", onMove);

    const resize = () => {
      renderer.setSize(el.clientWidth, el.clientHeight, false);
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    api.current = { focus: focusOn, mode: applyMode, replay };
    focusOn(null);

    const clock = new THREE.Clock();
    let raf = 0;
    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      if (!glide.tick(dt)) {
        controls.enabled = true;
        controls.update();
      }
      if (replayT >= 0) {
        replayT += dt;
        const n = Math.floor(replayT / 0.55);
        house.floors.forEach((f, i) => (f.visible = i < n && (modeNow !== "sanctioned" || i < permit.sanctionedStoreys)));
        if (n > house.floors.length) {
          if (house.terrace) house.terrace.visible = modeNow !== "sanctioned";
          replayT = -1;
        }
      }
      if (modeNow === "xray") {
        const pulse = 0.4 + 0.3 * Math.sin(t * 3);
        house.extraMats.forEach((m) => (m.emissiveIntensity = pulse));
        for (const z of zones.values()) {
          const m = (z as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (z.userData.group && m) m.opacity = z === focused ? 0.62 + 0.22 * Math.sin(t * 5) : focused ? 0.06 : 0.22 + 0.1 * Math.sin(t * 3);
        }
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      cv.removeEventListener("pointerdown", onDown);
      cv.removeEventListener("pointerup", onUp);
      cv.removeEventListener("pointermove", onMove);
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      api.current = null;
    };
  }, [permit, obs, checks]);

  useEffect(() => {
    api.current?.focus(focus);
  }, [focus]);

  const modes: { m: Mode; label: string; icon: typeof Eye }[] = [
    { m: "xray", label: "X-ray", icon: ScanEye },
    { m: "sanctioned", label: "As sanctioned", icon: Layers },
    { m: "built", label: "As built", icon: Eye },
  ];

  return (
    <div ref={wrap} className={`relative overflow-hidden rounded-[20px] ${className}`}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" />
      <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
        {modes.map(({ m, label, icon: Icon }) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              api.current?.mode(m);
            }}
            className="glass glass-pill flex h-8 items-center gap-1.5 px-3 text-[11.5px] font-medium"
            style={{ color: mode === m ? (m === "xray" ? "var(--rose)" : m === "sanctioned" ? "var(--cyan)" : "var(--ink)") : "var(--muted)" }}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>
      <button onClick={() => api.current?.replay()} className="glass glass-pill absolute bottom-2.5 left-2.5 flex h-8 items-center gap-1.5 px-3 text-[11.5px] font-medium">
        <Clapperboard size={13} /> Replay construction
      </button>
      <p className="pointer-events-none absolute bottom-3 right-3 font-mono text-[9.5px] text-faint">tap a rose part · drag to orbit</p>
    </div>
  );
}
