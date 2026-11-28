import { record } from "./ai/meter";

/**
 * Google Maps Platform calls from the server, each one logged in the usage meter
 * with its list price, so Maps spend shows next to AI spend. Uses GOOGLE_MAPS_KEY.
 */
export const mapsKey = () => process.env.GOOGLE_MAPS_KEY ?? "";

export async function mapsFetch(feature: string, model: string, url: string, init?: RequestInit) {
  const t0 = Date.now();
  let status: number | "error" = "error";
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
    status = r.status;
    record({ provider: "google-maps", endpoint: new URL(url).host + new URL(url).pathname, model, feature, inTok: r.ok ? 1 : 0, outTok: 0, ms: Date.now() - t0, status });
    return r;
  } catch (e) {
    record({ provider: "google-maps", endpoint: new URL(url).host, model, feature, inTok: 0, outTok: 0, ms: Date.now() - t0, status, note: e instanceof Error ? e.message.slice(0, 100) : undefined });
    throw e;
  }
}
