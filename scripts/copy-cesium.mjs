// Copies the CesiumJS runtime (workers, assets, widgets) into public/cesium so
// the browser can load it as a static global. Runs before dev and build.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "cesium", "Build", "Cesium");
const dest = join(root, "public", "cesium");
const version = JSON.parse(readFileSync(join(root, "node_modules", "cesium", "package.json"), "utf8")).version;
const stamp = join(dest, ".version");
if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) process.exit(0);
cpSync(src, dest, { recursive: true });
writeFileSync(stamp, version);
console.log(`cesium ${version} copied to public/cesium`);
