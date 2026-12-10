"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ArrowRight, Box, Download, Eye, Map as MapIcon, RotateCcw } from "lucide-react";
import {
  C,
  CameraGlide,
  FLOOR_H,
  PLINTH,
  buildEnvelope,
  buildHouse,
  car,
  createRenderer,
  createScene,
  dashedRect,
  disposeScene,
  groundPatch,
  roseSlice,
  screenBox,
  tree,
  type HouseHandles,
} from "@/lib/twin/kit";
import { FOOTPATH, ROAD_W, STREET, floorsLabel, plotIssues, type StreetPlot } from "@/lib/twin/street";
import { download } from "@/lib/evidence";

interface PlotRuntime {
  plot: StreetPlot;
  group: THREE.Group;
  house: HouseHandles;
  envelope: THREE.Group;
  encroach?: THREE.Group;
  top: THREE.Vector3; // world point for the hover card
}

const VIEWS = {
  intro: { pos: new THREE.Vector3(-95, 120, -150), look: new THREE.Vector3(0, 0, 0) },
  three4: { pos: new THREE.Vector3(-34, 56, -74), look: new THREE.Vector3(4, 0, 2) },
  plan: { pos: new THREE.Vector3(0, 112, -5), look: new THREE.Vector3(0, 0, 0) },
};

export function StreetTwin({ className = "" }: { className?: string }) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const api = useRef<{ setXray: (v: boolean) => void; setView: (v: "three4" | "plan") => void; replay: () => void; plates: () => void } | null>(null);
  const [xray, setXray] = useState(false);
  const [view, setView] = useState<"three4" | "plan">("three4");
  const [hover, setHover] = useState<StreetPlot | null>(null);
  // ?plates in the URL reveals the export button (render plates for Higgsfield).
  const plates = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).has("plates"),
    () => false,
  );

  useEffect(() => {
    const el = wrap.current!;
    const cv = canvas.current!;
    const renderer = createRenderer(cv);
    const { scene } = createScene(renderer);
    const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 600);
    camera.position.copy(VIEWS.intro.pos);
    const controls = new OrbitControls(camera, cv);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minDistance = 25;
    controls.maxDistance = 170;
    controls.enablePan = false;
    controls.target.copy(VIEWS.intro.look);
    const glide = new CameraGlide(camera, controls.target);

    // ---- ground, road, footpaths ----
    const total = 4 * 9.3 * 2 + 10;
    scene.background = new THREE.Color(0x090a16);
    scene.fog = new THREE.Fog(0x090a16, 95, 210);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0x0b0c18 }));
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.02;
    scene.add(base);
    const road = groundPatch(total + 60, ROAD_W, C.road, 1, 0.0);
    scene.add(road);
    for (let x = -total / 2 - 30; x < total / 2 + 30; x += 6) {
      const dash = groundPatch(2.6, 0.16, 0xffffff, 0.55, 0.02);
      dash.position.x = x;
      scene.add(dash);
    }
    for (const s of [1, -1]) {
      const fp = groundPatch(total + 60, FOOTPATH, 0x3a3d52, 1, 0.06);
      fp.position.z = s * (ROAD_W / 2 + FOOTPATH / 2);
      scene.add(fp);
    }

    // ---- plots ----
    const runtime: PlotRuntime[] = [];
    const bySide: Record<string, StreetPlot[]> = { "1": [], "-1": [] };
    for (const p of STREET) bySide[String(p.side)].push(p);
    for (const side of [1, -1] as const) {
      const list = bySide[String(side)].sort((a, b) => a.slot - b.slot);
      const width = list.reduce((s, p) => s + p.plotWidth, 0);
      let cursor = -width / 2;
      for (const p of list) {
        const g = new THREE.Group();
        const cx = cursor + p.plotWidth / 2;
        cursor += p.plotWidth;
        g.position.set(cx, 0, side * (ROAD_W / 2 + FOOTPATH));
        if (side === -1) g.rotation.y = Math.PI;
        // plot ground + boundary + compound wall
        const pg = groundPatch(p.plotWidth - 0.1, p.plotDepth, C.plot, 1, 0.03);
        pg.position.z = p.plotDepth / 2;
        g.add(pg, dashedRect(p.plotWidth - 0.1, p.plotDepth, 0x8890b8));
        const wallM = new THREE.MeshStandardMaterial({ color: 0xd6cfc5, roughness: 0.9 });
        for (const [x0, w] of [
          [-p.plotWidth / 2 + 0.05, p.plotWidth * 0.35],
          [p.plotWidth / 2 - p.plotWidth * 0.35 - 0.05, p.plotWidth * 0.35],
        ]) {
          const wm = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 0.15), wallM);
          wm.position.set(x0 + w / 2, 0.45, 0.08);
          wm.castShadow = true;
          g.add(wm);
        }
        // house
        const hw = p.plotWidth - p.side1 - p.side2;
        const hd = p.plotDepth - p.builtFront - p.rear;
        const house = buildHouse({ width: hw, depth: hd, sanctionedFloors: p.sanctionedFloors, builtFloors: p.builtFloors, shop: p.shop, terrace: p.terrace, seed: Number(p.id) });
        house.group.position.set(-p.plotWidth / 2 + p.side1 + hw / 2, 0, p.builtFront);
        house.group.traverse((o) => (o.userData.plotId = p.id));
        g.add(house.group);
        // sanctioned envelope (rear nil up to 7 m; 1.5 m above)
        const sanH = PLINTH + p.sanctionedFloors * FLOOR_H + 0.15;
        const reqRear = sanH > 7.2 ? 1.5 : 0;
        const ew = p.plotWidth - 1.5;
        const ed = p.plotDepth - p.reqFront - reqRear;
        const envelope = buildEnvelope(ew, ed, sanH);
        envelope.position.set(-p.plotWidth / 2 + 1.5 + ew / 2, 0, p.reqFront);
        envelope.visible = false;
        g.add(envelope);
        let encroach: THREE.Group | undefined;
        if (p.builtFront < p.reqFront - 0.1) {
          encroach = roseSlice(hw, house.height, p.reqFront - p.builtFront);
          encroach.position.set(house.group.position.x, 0, p.builtFront + (p.reqFront - p.builtFront) / 2);
          encroach.visible = false;
          g.add(encroach);
        }
        // a tree in front of every other plot
        if (Number(p.id) % 2 === 0) g.add(tree(p.plotWidth / 2 - 1.2, -0.6, 0.9));
        scene.add(g);
        const top = new THREE.Vector3(house.group.position.x, house.height + 2, p.builtFront + hd / 2);
        g.localToWorld(top);
        runtime.push({ plot: p, group: g, house, envelope, encroach, top });
      }
    }

    // ---- traffic ----
    const cars = [car(0xff6a8c), car(0x45e0ea), car(0xf4f3ff), car(0xffb46b)];
    cars.forEach((c, i) => {
      c.position.set(-60 + i * 33, 0, i % 2 ? 1.7 : -1.7);
      c.rotation.y = i % 2 ? Math.PI : 0;
      c.userData.v = (i % 2 ? -1 : 1) * (6 + i);
      scene.add(c);
    });

    // ---- state ----
    let xrayOn = false;
    let planOn = false;
    let hovered: PlotRuntime | null = null;
    const deviates = (r: PlotRuntime) => plotIssues(r.plot).length > 0;

    const applyXray = (v: boolean) => {
      xrayOn = v;
      for (const r of runtime) {
        r.envelope.visible = v || r === hovered;
        if (r.encroach) r.encroach.visible = v;
        for (const m of r.house.extraMats) {
          m.color.set(v ? C.rose : C.concrete);
          m.emissiveIntensity = v ? 0.5 : 0;
        }
      }
    };
    const applyPlan = (v: boolean) => {
      planOn = v;
      for (const r of runtime) r.house.roofs.forEach((o) => (o.visible = !v));
      controls.enabled = false;
      glide.to(v ? VIEWS.plan.pos : VIEWS.three4.pos, v ? VIEWS.plan.look : VIEWS.three4.look);
    };
    applyXray(false);

    // ---- picking ----
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const houseMeshes: THREE.Object3D[] = [];
    runtime.forEach((r) => r.house.group.traverse((o) => (o as THREE.Mesh).isMesh && houseMeshes.push(o)));
    const pick = (e: PointerEvent) => {
      const rect = cv.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(houseMeshes, false)[0];
      const id = hit?.object.userData.plotId as string | undefined;
      return runtime.find((r) => r.plot.id === id) ?? null;
    };
    const onMove = (e: PointerEvent) => {
      const r = pick(e);
      if (r !== hovered) {
        if (hovered && !xrayOn) hovered.envelope.visible = false;
        hovered = r;
        if (hovered) hovered.envelope.visible = true;
        setHover(r?.plot ?? null);
        cv.style.cursor = r ? "pointer" : "grab";
      }
    };
    const onClick = (e: PointerEvent) => {
      const r = pick(e);
      if (r?.plot.demo) router.push("/inspect?demo=1");
    };
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("click", onClick);

    // ---- sizing ----
    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    // ---- plates for photoreal rendering (Higgsfield) ----
    const exportPlates = () => {
      const W = 3840, H = 2160;
      const prevBg = scene.background;
      const prevFog = scene.fog;
      scene.fog = null;
      scene.background = new THREE.Color(0x5b8fd6); // flat blue backdrop
      base.visible = false;
      for (const r of runtime) r.house.roofs.forEach((o) => (o.visible = false));
      applyXray(false);
      const shots: [string, THREE.Vector3, THREE.Vector3][] = [
        ["plan", VIEWS.plan.pos, VIEWS.plan.look],
        ["three-quarter", VIEWS.three4.pos, VIEWS.three4.look],
      ];
      const cam = new THREE.PerspectiveCamera(34, W / H, 0.5, 600);
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      for (const [name, pos, look] of shots) {
        cam.position.copy(pos);
        cam.lookAt(look);
        cam.updateMatrixWorld();
        renderer.render(scene, cam);
        const png = renderer.domElement.toDataURL("image/png");
        const boxes = { width: W, height: H, boxes: runtime.map((r) => ({ plot: r.plot.id, demo: !!r.plot.demo, issues: plotIssues(r.plot), box: screenBox(r.house.group, cam, W, H) })) };
        // On the dev server, save straight into public/media/plates; otherwise download.
        const save = (file: string, payload: object) =>
          fetch("/api/dev/plate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file, ...payload }) }).then((r) => r.ok);
        void save(`prach-street-${name}.png`, { dataUrl: png }).then((ok) => {
          if (ok) return save(`prach-street-${name}-boxes.json`, { json: boxes });
          const a = document.createElement("a");
          a.href = png;
          a.download = `prach-street-${name}.png`;
          a.click();
          download(`prach-street-${name}-boxes.json`, JSON.stringify(boxes, null, 2));
        });
      }
      scene.background = prevBg;
      scene.fog = prevFog;
      base.visible = true;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      for (const r of runtime) r.house.roofs.forEach((o) => (o.visible = !planOn));
      resize();
    };

    api.current = {
      setXray: applyXray,
      setView: (v) => applyPlan(v === "plan"),
      replay: () => {
        controls.enabled = false;
        camera.position.copy(VIEWS.intro.pos);
        controls.target.copy(VIEWS.intro.look);
        glide.to(planOn ? VIEWS.plan.pos : VIEWS.three4.pos, planOn ? VIEWS.plan.look : VIEWS.three4.look);
      },
      plates: exportPlates,
    };

    // ---- loop ----
    const clock = new THREE.Clock();
    let raf = 0;
    let revealAt = 2.8; // auto X-ray reveal after the fly-in
    glide.to(VIEWS.three4.pos, VIEWS.three4.look);
    const tmp = new THREE.Vector3();
    // Draw only while the section is on screen.
    let onScreen = true;
    const io = new IntersectionObserver(([e]) => (onScreen = e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    const loop = () => {
      if (!onScreen || document.hidden) {
        clock.getDelta();
        raf = requestAnimationFrame(loop);
        return;
      }
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      if (!glide.tick(dt)) {
        controls.enabled = true;
        controls.update();
      }
      if (revealAt > 0 && t > revealAt) {
        revealAt = 0;
        applyXray(true);
        setXray(true);
      }
      for (const c of cars) {
        c.position.x += c.userData.v * dt;
        if (c.position.x > 75) c.position.x = -75;
        if (c.position.x < -75) c.position.x = 75;
      }
      if (xrayOn) {
        const pulse = 0.45 + 0.35 * Math.sin(t * 3);
        for (const r of runtime) {
          r.house.extraMats.forEach((m) => (m.emissiveIntensity = pulse));
          if (r.encroach) ((r.encroach.userData.fill as THREE.Mesh).material as THREE.MeshStandardMaterial).opacity = 0.35 + 0.25 * Math.sin(t * 3);
        }
      }
      // hover card follows its house
      if (card.current) {
        if (hovered) {
          tmp.copy(hovered.top).project(camera);
          const x = ((tmp.x + 1) / 2) * el.clientWidth;
          const y = ((1 - tmp.y) / 2) * el.clientHeight;
          card.current.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -110%)`;
          card.current.style.opacity = "1";
        } else card.current.style.opacity = "0";
      }
      void deviates;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("click", onClick);
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      api.current = null;
    };
  }, [router]);

  const issues = hover ? plotIssues(hover) : [];
  const deviating = STREET.filter((p) => plotIssues(p).length > 0).length;

  return (
    <div ref={wrap} className={`relative overflow-hidden rounded-[26px] ${className}`}>
      <canvas ref={canvas} className="absolute inset-0 h-full w-full touch-none" />

      {/* top chips */}
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2 sm:left-5 sm:top-5">
        <span className="glass glass-pill px-3 py-1.5 text-[11.5px] text-muted">
          <span className="num text-ink">{STREET.length}</span> plots · synthetic street
        </span>
        <span className="glass glass-pill px-3 py-1.5 text-[11.5px]" style={{ color: xray ? "var(--rose)" : "var(--muted)" }}>
          <span className="num">{xray ? deviating : "?"}</span> outside sanction
        </span>
      </div>

      {/* hover card */}
      <div ref={card} className="pointer-events-none absolute left-0 top-0 z-10 transition-opacity duration-200" style={{ opacity: 0 }}>
        {hover && (
          <div className="glass glass-strong w-[248px] p-3.5" style={{ background: "linear-gradient(160deg, rgba(40,36,70,.92), rgba(14,15,30,.9))" }}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{hover.route} · plot {hover.id}</p>
                <p className="mt-0.5 text-[17px] font-semibold tracking-tight">
                  {floorsLabel(hover.sanctionedFloors)} sanctioned
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">built</p>
                <p className="num text-[20px] font-semibold" style={{ color: hover.builtFloors > hover.sanctionedFloors ? "var(--rose)" : "var(--mint)" }}>
                  {floorsLabel(hover.builtFloors)}
                </p>
              </div>
            </div>
            <div className="mt-2 space-y-1">
              {issues.length === 0 ? (
                <p className="flex items-center gap-1.5 text-[12px] text-mint">
                  <span className="h-1.5 w-1.5 rounded-full bg-mint" /> Matches sanction
                </p>
              ) : (
                issues.map((s) => (
                  <p key={s} className="flex items-center gap-1.5 text-[12px] text-rose">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose" /> {s}
                  </p>
                ))
              )}
            </div>
            {hover.demo && (
              <p className="mt-2.5 flex items-center gap-1 text-[12px] font-medium text-brand">
                Click to inspect <ArrowRight size={13} className="text-violet" />
              </p>
            )}
          </div>
        )}
      </div>

      {/* controls */}
      <div className="absolute bottom-3 left-3 flex flex-wrap gap-2 sm:bottom-5 sm:left-5">
        <button
          className="glass glass-pill flex h-10 items-center gap-2 px-4 text-[12.5px] font-medium"
          onClick={() => {
            api.current?.setXray(!xray);
            setXray(!xray);
          }}
          style={{ color: xray ? "var(--rose)" : "var(--ink)" }}
        >
          <Eye size={15} /> {xray ? "X-ray on" : "X-ray"}
        </button>
        <button
          className="glass glass-pill flex h-10 items-center gap-2 px-4 text-[12.5px] font-medium"
          onClick={() => {
            const v = view === "plan" ? "three4" : "plan";
            api.current?.setView(v);
            setView(v);
          }}
        >
          {view === "plan" ? <Box size={15} /> : <MapIcon size={15} />} {view === "plan" ? "3/4 view" : "Plan, roof off"}
        </button>
        <button className="glass glass-pill flex h-10 w-10 items-center justify-center" onClick={() => api.current?.replay()} aria-label="Replay fly-in">
          <RotateCcw size={15} />
        </button>
        {plates && (
          <button className="glass glass-pill flex h-10 items-center gap-2 px-4 text-[12.5px] font-medium text-amber" onClick={() => api.current?.plates()}>
            <Download size={15} /> Export plates
          </button>
        )}
      </div>
      <p className="pointer-events-none absolute bottom-4 right-4 hidden font-mono text-[10px] text-faint sm:block">drag to orbit · hover a house</p>
    </div>
  );
}
