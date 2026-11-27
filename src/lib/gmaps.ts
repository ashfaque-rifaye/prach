"use client";

/// <reference types="google.maps" />

/**
 * Google Maps JavaScript API, loaded once on demand. Used for the satellite
 * pin-and-frame map (never the globe). The browser key must be restricted by
 * HTTP referrer in Google Cloud.
 */
export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";

let loading: Promise<typeof google.maps> | null = null;

declare global {
  interface Window {
    __prachMapsReady?: () => void;
  }
}

export function loadMaps(): Promise<typeof google.maps> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser only"));
  if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
  if (loading) return loading;
  if (!MAPS_KEY) return Promise.reject(new Error("No Google Maps key configured"));
  loading = new Promise((resolve, reject) => {
    window.__prachMapsReady = () => resolve(window.google.maps);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(MAPS_KEY)}&v=weekly&libraries=geometry&callback=__prachMapsReady&loading=async`;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error("Google Maps failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}
