"use client";

// CesiumJS is loaded as a static global from /cesium (copied there by
// scripts/copy-cesium.mjs) rather than bundled: its workers and assets need a
// stable base URL and the bundle is large. Types come from the npm package.

export type CesiumNS = typeof import("cesium");

declare global {
  interface Window {
    Cesium?: CesiumNS;
    CESIUM_BASE_URL?: string;
  }
}

let loading: Promise<CesiumNS> | null = null;

export function loadCesium(): Promise<CesiumNS> {
  if (typeof window === "undefined") return Promise.reject(new Error("browser only"));
  if (window.Cesium) return Promise.resolve(window.Cesium);
  if (loading) return loading;
  window.CESIUM_BASE_URL = "/cesium/";
  loading = new Promise<CesiumNS>((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/cesium/Widgets/widgets.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "/cesium/Cesium.js";
    s.async = true;
    s.onload = () => (window.Cesium ? resolve(window.Cesium) : reject(new Error("Cesium failed to initialise")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Could not load the 3D engine"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const GOOGLE_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";
