// three-gpu-pathtracer 0.0.31 reads THREE.GPUTimer, added in three r188. We run r187, where the
// tracer already falls back when it is missing, but Turbopack rejects the missing export at build
// time. This re-exports the real build (same file, so one copy of three) plus an empty GPUTimer.
export * from "../../../node_modules/three/build/three.webgpu.js";
export const GPUTimer = undefined;
