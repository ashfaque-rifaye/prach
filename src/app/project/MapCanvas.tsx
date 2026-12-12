"use client";

/// <reference types="google.maps" />

import { useEffect, useRef, useState } from "react";
import { loadMaps } from "@/lib/gmaps";
import { SHARP_CREDIT, SHARP_ID, sharpMapType } from "@/lib/sharpImagery";
import { sharpenAround, type SharpState } from "@/lib/streetSharpen";
import type { LatLng } from "@/lib/site/geo";
import type { OsmData } from "@/lib/site/osm";

const SHOW_OSM_ON_PHOTO = false;
import { measureFrame, type PlotFrame } from "@/lib/project/frame";

/**
 * Satellite map pinned on the plot. In "pin" mode a tap drops the pin; in
 * "frame" mode four corner handles shape the plot and each side shows its
 * length live. OpenStreetMap footprints are drawn over Google's imagery so the
 * public data can be checked against the photo.
 */
export function MapCanvas({
  mode,
  pin,
  corners,
  osm,
  onPin,
  onCorners,
}: {
  mode: "pin" | "frame" | "view";
  pin: LatLng | null;
  corners: PlotFrame["corners"] | null;
  osm: OsmData | null;
  onPin: (p: LatLng) => void;
  onCorners: (c: PlotFrame["corners"]) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const g = useRef<typeof google.maps | null>(null);
  const pinMarker = useRef<google.maps.Marker | null>(null);
  const poly = useRef<google.maps.Polygon | null>(null);
  const halo = useRef<google.maps.Polygon | null>(null);
  const handles = useRef<google.maps.Marker[]>([]);
  const sideLabels = useRef<google.maps.Marker[]>([]);
  const dimLines = useRef<google.maps.Polyline[]>([]);
  const osmLayer = useRef<google.maps.Polygon[]>([]);
  const cb = useRef({ onPin, onCorners, mode });
  const fitted = useRef("");
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  // sharper Esri close-up by default; Google's layer one tap away
  const [sharp, setSharp] = useState(true);
  // the close-up around the pinned plot, sharpened by AI on this device
  const [ai, setAi] = useState<SharpState>({ phase: "idle" });
  const [aiNote, setAiNote] = useState(false);
  const live = useRef({ corners, pin });
  useEffect(() => {
    live.current = { corners, pin };
  });
  useEffect(() => {
    cb.current = { onPin, onCorners, mode };
  });

  // boot
  useEffect(() => {
    let dead = false;
    loadMaps()
      .then((gm) => {
        if (dead || !el.current) return;
        g.current = gm;
        map.current = new gm.Map(el.current, {
          center: pin ?? { lat: 22.7196, lng: 75.8577 }, // Indore
          zoom: pin ? 19 : 12,
          // past 21 there is no more detail in either photo, only blur
          maxZoom: 21,
          mapTypeId: "satellite",
          tilt: 0,
          heading: 0,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: "greedy",
          clickableIcons: false,
          rotateControl: false,
          keyboardShortcuts: false,
        });
        map.current.mapTypes.set(SHARP_ID, sharpMapType());
        map.current.addListener("click", (e: google.maps.MapMouseEvent) => {
          if (cb.current.mode === "pin" && e.latLng) cb.current.onPin({ lat: e.latLng.lat(), lng: e.latLng.lng() });
        });
        setReady(true);
      })
      .catch((e) => setErr(String(e?.message ?? e)));
    return () => {
      dead = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // sharpen the street around the pin once, in the background
  const pinKey = pin ? `${pin.lat.toFixed(5)},${pin.lng.toFixed(5)}` : "";
  useEffect(() => {
    if (!ready || !pin) return;
    let on = true;
    sharpenAround(pin.lat, pin.lng, (st) => {
      if (!on) return;
      setAi(st);
      if (st.phase === "done" && !st.cached) {
        setAiNote(true);
        setTimeout(() => on && setAiNote(false), 4500);
      }
    });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, pinKey]);

  // which photo
  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    m.setMapTypeId(sharp ? SHARP_ID : "satellite");
    // keep the close-up inside what the photo can actually show
    m.setOptions({ maxZoom: 21 });
    if ((m.getZoom() ?? 0) > 21) m.setZoom(21);
  }, [ready, sharp]);

  // pin + camera
  useEffect(() => {
    const gm = g.current,
      m = map.current;
    if (!ready || !gm || !m || !pin) return;
    if (!pinMarker.current)
      pinMarker.current = new gm.Marker({
        map: m,
        position: pin,
        icon: { path: gm.SymbolPath.CIRCLE, scale: 9, fillColor: "#e0734a", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 3 },
        zIndex: 5,
      });
    pinMarker.current.setPosition(pin);
    pinMarker.current.setVisible(mode === "pin");
    if (mode !== "pin") return;
    m.panTo(pin);
    if ((m.getZoom() ?? 0) < 18) m.setZoom(19);
  }, [ready, pin, mode]);

  // OSM footprints over the photo
  useEffect(() => {
    const gm = g.current,
      m = map.current;
    if (!ready || !gm || !m) return;
    osmLayer.current.forEach((p) => p.setMap(null));
    osmLayer.current = [];
    // OSM footprints are often metres off Google's imagery (crude in Indore), so they are
    // not drawn over the photo; the 3D street uses them where small errors do not show.
    if (!osm || mode === "view" || !SHOW_OSM_ON_PHOTO) return;
    for (const b of osm.buildings) {
      osmLayer.current.push(new gm.Polygon({ map: m, paths: b.ring, strokeColor: "#ffffff", strokeOpacity: 0.55, strokeWeight: 1, fillColor: "#ffffff", fillOpacity: 0.06, clickable: false, zIndex: 1 }));
    }
  }, [ready, osm, mode]);

  // the frame
  useEffect(() => {
    const gm = g.current,
      m = map.current;
    if (!ready || !gm || !m) return;
    const clear = () => {
      handles.current.forEach((h) => h.setMap(null));
      sideLabels.current.forEach((h) => h.setMap(null));
      dimLines.current.forEach((h) => h.setMap(null));
      handles.current = [];
      sideLabels.current = [];
      dimLines.current = [];
    };
    if (!corners || mode === "pin") {
      poly.current?.setMap(null);
      poly.current = null;
      halo.current?.setMap(null);
      halo.current = null;
      fitted.current = "";
      clear();
      return;
    }
    if (!poly.current) {
      poly.current = new gm.Polygon({ map: m, strokeColor: "#ff8a5c", strokeWeight: 3, strokeOpacity: 1, fillColor: "#e0734a", fillOpacity: 0.24, zIndex: 3 });
      // Drag the whole frame to slide it onto the plot.
      poly.current.addListener("dragend", () => {
        const path = poly.current?.getPath();
        if (!path || path.getLength() !== 4) return;
        const next = [0, 1, 2, 3].map((i) => ({ lat: path.getAt(i).lat(), lng: path.getAt(i).lng() })) as PlotFrame["corners"];
        cb.current.onCorners(next);
      });
    }
    if (!halo.current) halo.current = new gm.Polygon({ map: m, strokeColor: "#ffffff", strokeWeight: 7, strokeOpacity: 0.85, fillOpacity: 0, clickable: false, zIndex: 2 });
    poly.current.setPath(corners);
    poly.current.setMap(m);
    poly.current.setOptions({ draggable: mode === "frame", clickable: mode === "frame", cursor: "move" } as google.maps.PolygonOptions);
    halo.current.setPath(corners);
    halo.current.setMap(m);
    clear();
    if (mode !== "frame") return;
    const fitKey = `${mode}-${corners[0].lat.toFixed(5)}`;
    if (fitted.current !== fitKey && !fitted.current.startsWith(`${mode}-`)) {
      const b = new gm.LatLngBounds();
      corners.forEach((c) => b.extend(c));
      m.fitBounds(b, 70);
      // frame closely: a 9 m plot should fill a good part of the view
      gm.event.addListenerOnce(m, "idle", () => {
        if ((m.getZoom() ?? 0) < 20) m.setZoom(20);
      });
    }
    fitted.current = fitKey;
    const names = ["Front left", "Front right", "Rear right", "Rear left"];
    corners.forEach((c, i) => {
      const h = new gm.Marker({
        map: m,
        position: c,
        draggable: true,
        title: `${names[i]} corner — drag to the boundary stone`,
        icon: { path: gm.SymbolPath.CIRCLE, scale: 10, fillColor: "#ffffff", fillOpacity: 1, strokeColor: "#e0734a", strokeWeight: 4 },
        zIndex: 6,
      });
      h.addListener("drag", (e: google.maps.MapMouseEvent) => {
        if (!e.latLng) return;
        const next = [...corners] as PlotFrame["corners"];
        next[i] = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        poly.current?.setPath(next);
        halo.current?.setPath(next);
      });
      h.addListener("dragend", (e: google.maps.MapMouseEvent) => {
        if (!e.latLng) return;
        const next = [...corners] as PlotFrame["corners"];
        next[i] = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        // Never let the frame fold over or collapse: every side at least 2 m, a real area, no crossing edges.
        if (!validFrame(next)) {
          poly.current?.setPath(corners);
          halo.current?.setPath(corners);
          h.setPosition(corners[i]);
          return;
        }
        cb.current.onCorners(next);
      });
      handles.current.push(h);
    });
    const ms = measureFrame(corners);
    const lens = [ms.sides.front, ms.sides.right, ms.sides.rear, ms.sides.left];
    for (let i = 0; i < 4; i++) {
      const a = corners[i],
        b = corners[(i + 1) % 4];
      // label sits just outside its edge, so the long sides of a narrow plot never overlap
      const cLat = corners.reduce((t, q) => t + q.lat, 0) / 4,
        cLng = corners.reduce((t, q) => t + q.lng, 0) / 4;
      const mLat = (a.lat + b.lat) / 2,
        mLng = (a.lng + b.lng) / 2;
      const k = Math.cos((cLat * Math.PI) / 180);
      const dx = (mLng - cLng) * k,
        dy = mLat - cLat;
      const dl = Math.hypot(dx, dy) || 1;
      const M = 111320;
      const along = (q: LatLng, metres: number) => ({ lat: q.lat + (dy / dl) * (metres / M), lng: q.lng + ((dx / dl) * (metres / M)) / k });
      // architect-style dimension line: offset 1.6 m outside the edge, with end ticks; the length sits on it as text
      const a1 = along(a, 1.6), b1 = along(b, 1.6);
      const line = { strokeColor: "#ffffff", strokeOpacity: 0.95, strokeWeight: 1.5, clickable: false, zIndex: 4 };
      dimLines.current.push(new gm.Polyline({ ...line, map: m, path: [a1, b1] }));
      dimLines.current.push(new gm.Polyline({ ...line, map: m, path: [along(a, 0.6), along(a, 2.4)] }));
      dimLines.current.push(new gm.Polyline({ ...line, map: m, path: [along(b, 0.6), along(b, 2.4)] }));
      const mid = along({ lat: mLat, lng: mLng }, 3.4);
      sideLabels.current.push(
        new gm.Marker({
          map: m,
          position: mid,
          clickable: false,
          icon: { path: gm.SymbolPath.CIRCLE, scale: 0 },
          label: { text: `${lens[i].toFixed(2)} m`, color: "#ffffff", fontSize: "13px", fontWeight: "700", className: "map-dim-label" },
          zIndex: 7,
        }),
      );
      // the corner's letter (its GPS point is listed in the panel), diagonally outside the plot
      const ox = (a.lng - cLng) * k, oy = a.lat - cLat;
      const ol = Math.hypot(ox, oy) || 1;
      sideLabels.current.push(
        new gm.Marker({
          map: m,
          position: { lat: a.lat + (oy / ol) * (2.6 / M), lng: a.lng + ((ox / ol) * (2.6 / M)) / k },
          clickable: false,
          icon: { path: gm.SymbolPath.CIRCLE, scale: 0 },
          label: { text: "ABCD"[i], color: "#ffe2d3", fontSize: "12px", fontWeight: "600", className: "map-corner-label" },
          zIndex: 7,
        }),
      );
    }
  }, [ready, corners, mode]);

  return (
    <div className="absolute inset-0">
      <div ref={el} className="absolute inset-0" />
      {ready && !err && (
        <>
          <div className="absolute right-3 top-3 z-[2] flex rounded-full bg-white/90 p-0.5 text-[11.5px] font-semibold shadow-md ring-1 ring-black/10 backdrop-blur">
            {[
              [true, "Sharp"],
              [false, "Google"],
            ].map(([v, t]) => (
              <button key={String(t)} onClick={() => setSharp(v as boolean)} className={`rounded-full px-3 py-1 transition ${sharp === v ? "bg-[#1f160e] text-white" : "text-[#5b4a3a] hover:text-[#1f160e]"}`} aria-pressed={sharp === v}>
                {t as string}
              </button>
            ))}
          </div>
          {sharp && (ai.phase === "working" || aiNote) && (
            <div className="pointer-events-none absolute left-1/2 top-3 z-[3] flex -translate-x-1/2 items-center gap-2 overflow-hidden rounded-full bg-[#1f160e]/85 py-1.5 pl-2.5 pr-3.5 text-[11.5px] font-semibold text-white shadow-lg backdrop-blur">
              <span className={`h-2 w-2 rounded-full ${ai.phase === "working" ? "animate-pulse bg-[#ff8a4c]" : "bg-[#6fd3a2]"}`} />
              {ai.phase === "working" ? (ai.tier === "fast" ? `AI is sharpening your street · ${Math.round(ai.p * 100)}%` : ai.tier === "hd" ? "Adding HD detail on a cloud GPU…" : `Adding finer detail · ${Math.round(ai.p * 100)}%`) : ai.phase === "done" && ai.ep === "cloud" ? "Street sharpened in HD by AI" : "Street sharpened by AI, on this device"}
              {ai.phase === "working" && <span className="absolute bottom-0 left-0 h-[2px] bg-[#ff8a4c] transition-[width] duration-300" style={{ width: `${Math.round(ai.p * 100)}%` }} />}
            </div>
          )}
          {sharp && <p className="pointer-events-none absolute bottom-1 right-[60px] z-[2] rounded bg-white/75 px-1.5 py-0.5 text-[10px] text-[#3d3d3d]">{SHARP_CREDIT}</p>}
        </>
      )}
      {err && (
        <div className="absolute inset-0 grid place-items-center bg-[#efe9df] p-6 text-center text-[14px] text-[#6b6257]">
          <div>
            <p className="font-semibold text-[#1b1a17]">The map could not load</p>
            <p className="mt-1">{err}. The 3D model and every later step still work.</p>
          </div>
        </div>
      )}
    </div>
  );
}

/** A frame is usable when it is a simple quadrilateral with sides of at least 2 m and some area. */
export function validFrame(c: PlotFrame["corners"]) {
  const ms = measureFrame(c);
  const sides = [ms.sides.front, ms.sides.right, ms.sides.rear, ms.sides.left];
  if (Math.min(...sides) < 2 || ms.areaM2 < 12) return false;
  const P = c.map((p) => ({ x: p.lng * Math.cos((p.lat * Math.PI) / 180), y: p.lat }));
  const cross = (a: { x: number; y: number }, b: { x: number; y: number }, q: { x: number; y: number }) => (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
  const hit = (a: number, b: number, c2: number, d: number) => cross(P[a], P[b], P[c2]) * cross(P[a], P[b], P[d]) < 0 && cross(P[c2], P[d], P[a]) * cross(P[c2], P[d], P[b]) < 0;
  return !hit(0, 1, 2, 3) && !hit(1, 2, 3, 0);
}
