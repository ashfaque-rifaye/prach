import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  turbopack: {
    // Live photo mode: see src/lib/shims/three-webgpu.mjs. Remove when three is r188 or later.
    resolveAlias: { "three/webgpu": "./src/lib/shims/three-webgpu.mjs" },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
