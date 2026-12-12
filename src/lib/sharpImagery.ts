/// <reference types="google.maps" />

/**
 * A sharper close-up satellite layer for the plot map: Esri World Imagery
 * (Maxar/Vantor, about 30 cm in most Indian cities). Its finest level here is
 * 19. Two things keep the close-up clean instead of grainy:
 *  - on high-density screens every tile is built from the next level's four
 *    tiles, so the photo is drawn at the screen's real pixel density;
 *  - past level 19, around the sample plots, AI-enhanced tiles take over;
 *    elsewhere the z19 photo is enlarged as one image (no sharpening, which
 *    only amplifies the photo's compression noise, and no seams).
 */
export const SHARP_ID = "prach-sharp";
export const SHARP_CREDIT = "Imagery © Esri, Vantor, Earthstar Geographics";
export const SHARP_TILE_URL = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const NATIVE = 19;
/**
 * Sample areas with AI-enhanced close-ups (levels 20–21): the z19 photos around
 * the plot stitched into one mosaic, enlarged 4x with Real-ESRGAN, blended back
 * with the original for texture, and cut into tiles under /public/tiles/<id>.
 * Ranges are z19 tile x/y, inclusive.
 */
export const ENHANCED: { id: string; x: [number, number]; y: [number, number] }[] = [
  // the centre 3×3 around each sample re-done with 4x-UltraSharpV2 on a cloud GPU (11 Dec); Indore's outer ring is Real-ESRGAN
  { id: "indore", x: [372671, 372675], y: [228099, 228103] },
  { id: "velachery", x: [378968, 378970], y: [243076, 243078] },
  { id: "annanagar", x: [378955, 378957], y: [242915, 242917] },
];
const URL = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
// a gentle lift for the haze over Indian cities; stronger contrast brings the noise up
const FILTER = "contrast(1.05) saturate(1.12)";

// ── tiles sharpened on this device (see streetSharpen.ts): key "z/x/y" → object URL ──
const onDevice = new Map<string, string>();
const live = new Map<string, HTMLDivElement>();
export const tileKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`;
export function hasDeviceTile(key: string) {
  return onDevice.has(key);
}
/** Add a sharpened tile; if the map is showing that tile right now, swap it in with a soft fade. */
export function addDeviceTile(key: string, url: string) {
  onDevice.set(key, url);
  const div = live.get(key);
  if (!div) return;
  const i = div.ownerDocument.createElement("img");
  i.alt = "";
  i.draggable = false;
  i.style.cssText = "position:absolute;inset:0;width:100%;height:100%;opacity:0;transition:opacity .6s ease";
  i.onload = () => {
    div.style.filter = "none";
    i.style.opacity = "1";
  };
  i.src = url;
  div.appendChild(i);
}

function img(doc: Document, src: string, onload?: (i: HTMLImageElement) => void) {
  const i = doc.createElement("img");
  i.crossOrigin = "anonymous";
  i.decoding = "async";
  i.draggable = false;
  i.alt = "";
  if (onload) i.onload = () => onload(i);
  i.src = src;
  return i;
}

export function sharpMapType(): google.maps.MapType {
  const size = 256;
  return {
    tileSize: new google.maps.Size(size, size),
    maxZoom: 21,
    minZoom: 0,
    name: "Sharp",
    alt: "Sharper satellite close-up",
    projection: null,
    radius: 6378137,
    getTile(coord, zoom, doc) {
      const n = 1 << zoom;
      const x = ((coord.x % n) + n) % n;
      const y = coord.y;
      const div = doc.createElement("div");
      div.style.cssText = `width:${size}px;height:${size}px;overflow:hidden;position:relative;background:#6b6458;filter:${FILTER}`;
      if (y < 0 || y >= n) return div;
      const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;

      if (zoom < NATIVE && dpr > 1) {
        // retina: four tiles of the next level, each in a quarter of this tile
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const i = img(doc, URL(zoom + 1, x * 2 + dx, y * 2 + dy));
          i.style.cssText = `position:absolute;left:${dx * 128}px;top:${dy * 128}px;width:128px;height:128px`;
          div.appendChild(i);
        }
        return div;
      }
      if (zoom <= NATIVE) {
        const i = img(doc, URL(zoom, x, y));
        i.style.cssText = `position:absolute;inset:0;width:${size}px;height:${size}px`;
        div.appendChild(i);
        return div;
      }
      // past the last level: sharpened on this device for the searched plot
      const own = onDevice.get(tileKey(zoom, x, y));
      live.set(tileKey(zoom, x, y), div);
      div.dataset.key = tileKey(zoom, x, y);
      if (own) {
        const i = img(doc, own);
        i.style.cssText = `position:absolute;inset:0;width:${size}px;height:${size}px`;
        div.style.filter = "none";
        div.appendChild(i);
        return div;
      }
      // inside a sample area, AI-enhanced tiles cut from one seamless mosaic
      const k = 1 << (zoom - NATIVE);
      const px = Math.floor(x / k), py = Math.floor(y / k);
      const area = ENHANCED.find((e) => px >= e.x[0] && px <= e.x[1] && py >= e.y[0] && py <= e.y[1]);
      if (area && zoom <= 21) {
        const i = img(doc, `/tiles/${area.id}/${zoom}/${x}/${y}.jpg`);
        i.style.cssText = `position:absolute;inset:0;width:${size}px;height:${size}px`;
        div.style.filter = "none";
        div.appendChild(i);
        return div;
      }
      // elsewhere: the z19 photo enlarged by the browser as one image, so no seams inside it
      const i = img(doc, URL(NATIVE, px, py));
      i.style.cssText = `position:absolute;left:${-(x - px * k) * size}px;top:${-(y - py * k) * size}px;width:${size * k}px;height:${size * k}px;max-width:none`;
      div.appendChild(i);
      return div;
    },
    releaseTile(tile) {
      const k = (tile as HTMLElement | null)?.dataset?.key;
      if (k && live.get(k) === tile) live.delete(k);
    },
  };
}
