"use client";

/// <reference types="google.maps" />

import { useEffect, useRef, useState } from "react";
import { loadMaps } from "@/lib/gmaps";
import type { LatLng } from "@/lib/site/geo";
import type { OsmData } from "@/lib/site/osm";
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
  const handles = useRef<google.maps.Marker[]>([]);
  const sideLabels = useRef<google.maps.Marker[]>([]);
  const osmLayer = useRef<google.maps.Polygon[]>([]);
  const cb = useRef({ onPin, onCorners, mode });
  const fitted = useRef("");
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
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
          center: pin ?? { lat: 13.0827, lng: 80.2707 },
          zoom: pin ? 19 : 12,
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
    if (!osm || mode === "view") return;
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
      handles.current = [];
      sideLabels.current = [];
    };
    if (!corners || mode === "pin") {
      poly.current?.setMap(null);
      poly.current = null;
      fitted.current = "";
      clear();
      return;
    }
    if (!poly.current) poly.current = new gm.Polygon({ map: m, strokeColor: "#e0734a", strokeWeight: 3, fillColor: "#e0734a", fillOpacity: 0.18, clickable: false, zIndex: 3 });
    poly.current.setPath(corners);
    poly.current.setMap(m);
    clear();
    if (mode !== "frame") return;
    const fitKey = `${mode}-${corners[0].lat.toFixed(5)}`;
    if (fitted.current !== fitKey && !fitted.current.startsWith(`${mode}-`)) {
      const b = new gm.LatLngBounds();
      corners.forEach((c) => b.extend(c));
      m.fitBounds(b, 140);
    }
    fitted.current = fitKey;
    const names = ["Front left", "Front right", "Rear right", "Rear left"];
    corners.forEach((c, i) => {
      const h = new gm.Marker({
        map: m,
        position: c,
        draggable: true,
        title: `${names[i]} corner — drag to the boundary stone`,
        icon: { path: gm.SymbolPath.CIRCLE, scale: 8, fillColor: "#ffffff", fillOpacity: 1, strokeColor: "#e0734a", strokeWeight: 3 },
        zIndex: 6,
      });
      h.addListener("drag", (e: google.maps.MapMouseEvent) => {
        if (!e.latLng) return;
        const next = [...corners] as PlotFrame["corners"];
        next[i] = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        poly.current?.setPath(next);
      });
      h.addListener("dragend", (e: google.maps.MapMouseEvent) => {
        if (!e.latLng) return;
        const next = [...corners] as PlotFrame["corners"];
        next[i] = { lat: e.latLng.lat(), lng: e.latLng.lng() };
        cb.current.onCorners(next);
      });
      handles.current.push(h);
    });
    const ms = measureFrame(corners);
    const lens = [ms.sides.front, ms.sides.right, ms.sides.rear, ms.sides.left];
    for (let i = 0; i < 4; i++) {
      const a = corners[i],
        b = corners[(i + 1) % 4];
      const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
      sideLabels.current.push(
        new gm.Marker({
          map: m,
          position: mid,
          clickable: false,
          icon: { path: gm.SymbolPath.CIRCLE, scale: 0 },
          label: { text: `${lens[i].toFixed(2)} m`, color: "#ffffff", fontSize: "13px", fontWeight: "700", className: "map-side-label" },
          zIndex: 7,
        }),
      );
    }
  }, [ready, corners, mode]);

  return (
    <div className="absolute inset-0">
      <div ref={el} className="absolute inset-0" />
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
