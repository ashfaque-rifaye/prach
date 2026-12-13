"use client";

/// <reference types="google.maps" />

import { useEffect, useRef, useState } from "react";
import { loadMaps } from "@/lib/gmaps";
import type { LatLng } from "@/lib/site/geo";

/**
 * The proposal in Google's photorealistic 3D city (Map Tiles API via the
 * Maps JavaScript 3D library). The real buildings on the plot are flattened
 * away, the proposed building stands in their place as warm glass, and the plot
 * boundary is drawn on the ground. The camera orbits slowly.
 */
const groundCache = new Map<string, number>();
/** Indore sits about 553 m up; used when the elevation service is slow or offline around the city. */
const INDORE_GROUND_M = 553;
const nearIndore = (c: LatLng) => Math.abs(c.lat - 22.75) < 0.6 && Math.abs(c.lng - 75.89) < 0.6;
/** Ground height above sea level, from Open-Meteo's free elevation service (no key). */
async function groundAt(c: LatLng): Promise<number> {
  const k = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
  if (groundCache.has(k)) return groundCache.get(k)!;
  try {
    // never hold the 3D view hostage to a slow lookup
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${c.lat.toFixed(5)}&longitude=${c.lng.toFixed(5)}`, { signal: AbortSignal.timeout(2500) });
    const j = (await r.json()) as { elevation?: number[] };
    const e = j.elevation?.[0];
    if (typeof e === "number" && Number.isFinite(e)) {
      groundCache.set(k, e);
      return e;
    }
  } catch {
    /* slow or offline: fall back below */
  }
  // Indore's known height keeps the camera above the rooftops; elsewhere fall back to sea level
  return nearIndore(c) ? INDORE_GROUND_M : 0;
}

export function Real3D({ plot, building, heightM, bearing, label }: { plot: LatLng[]; building: LatLng[]; heightM: number; bearing: number; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const key = JSON.stringify([plot, building, heightM]);

  useEffect(() => {
    let dead = false;
    let map: HTMLElement | null = null;
    let raf = 0;
    (async () => {
      try {
        await loadMaps();
        const lib = (await google.maps.importLibrary("maps3d")) as google.maps.Maps3DLibrary;
        if (dead || !host.current) return;
        const c = { lat: plot.reduce((s, p) => s + p.lat, 0) / plot.length, lng: plot.reduce((s, p) => s + p.lng, 0) / plot.length };
        // the camera looks at an absolute altitude: aim at the real ground (Indore is ~550 m up; at 0 the camera sits underground)
        const ground = await groundAt(c);
        if (dead || !host.current) return;
        // Open-Meteo gives height above sea level; Google's 3D tiles sit about 28 m higher here (a datum offset,
        // measured on the Indore sample), so the camera aims at the real rooftops instead of under the street.
        const m = new lib.Map3DElement({ center: { ...c, altitude: ground + 28 }, range: 160, tilt: 62, heading: (bearing + 200) % 360, defaultUIHidden: true, mode: "SATELLITE" as google.maps.maps3d.MapModeString });
        m.style.width = "100%";
        m.style.height = "100%";
        map = m;
        host.current.append(m);
        // flatten what stands on the plot today (to be demolished)
        try {
          const Flat = (lib as unknown as { FlattenerElement?: new (o: { path: LatLng[] }) => HTMLElement }).FlattenerElement;
          if (Flat) m.append(new Flat({ path: plot }));
        } catch {
          /* flattening is optional */
        }
        // plot boundary on the ground
        const outline = new lib.Polyline3DElement({ path: [...plot, plot[0]].map((p) => ({ ...p, altitude: 0.4 })), altitudeMode: "RELATIVE_TO_GROUND" as google.maps.maps3d.AltitudeModeString, strokeColor: "#ff7a3c", strokeWidth: 6, drawsOccludedSegments: true });
        m.append(outline);
        // the proposed building as warm glass
        const mass = new lib.Polygon3DElement({
          outerCoordinates: building.map((p) => ({ ...p, altitude: heightM })),
          altitudeMode: "RELATIVE_TO_GROUND" as google.maps.maps3d.AltitudeModeString,
          extruded: true,
          fillColor: "rgba(240,150,100,0.72)",
          strokeColor: "#fff3e2",
          strokeWidth: 2,
          drawsOccludedSegments: false,
        });
        m.append(mass);
        // slow orbit
        let h = (bearing + 200) % 360;
        // A handle for scripted camera moves (demo recordings set __prachCamHold to steer it themselves).
        const w = window as unknown as { __prachReal3D?: HTMLElement; __prachCamHold?: boolean };
        w.__prachReal3D = m;
        const spin = () => {
          h = (h + 0.06) % 360;
          if (!w.__prachCamHold) (m as unknown as { heading: number }).heading = h;
          raf = requestAnimationFrame(spin);
        };
        const stop = () => cancelAnimationFrame(raf);
        m.addEventListener("pointerdown", stop, { once: true });
        raf = requestAnimationFrame(spin);
      } catch (e) {
        setErr((e as Error).message ?? "3D map unavailable");
      }
    })();
    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, bearing]);

  return (
    <div className="absolute inset-0">
      <div ref={host} className="absolute inset-0" />
      <div className="pointer-events-none absolute left-4 top-4 rounded-full bg-[#1f160e]/80 px-3 py-1.5 text-[11.5px] font-semibold text-white backdrop-blur">{label}</div>
      {err && (
        <div className="absolute inset-0 grid place-items-center bg-[#efe9df] p-6 text-center text-[13px] text-[#6b6257]">
          <p>
            Google photorealistic 3D could not load here ({err}). The clay model and every other step still work.
          </p>
        </div>
      )}
    </div>
  );
}
