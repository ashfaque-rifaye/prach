import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Prach — from an address to a building permit",
    short_name: "Prach",
    description: "Pin the plot, plan in 3D on the real street, check every building rule, file with the authority, and prove it was built that way.",
    start_url: "/",
    display: "standalone",
    background_color: "#efe9df",
    theme_color: "#efe9df",
    icons: [
      { src: "/icons/logo-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/logo-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
