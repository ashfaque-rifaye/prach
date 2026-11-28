import { z } from "zod";
import { mapsFetch, mapsKey } from "@/lib/maps-server";

/**
 * What it is like to live on this plot, from Google Maps Platform:
 * air quality now (Air Quality API), weather now (Weather API), the rooftop's
 * solar potential (Solar API, building insights) and whether Street View sees
 * the frontage. Cached per ~11 m cell for six hours; every call is metered.
 */
export const maxDuration = 30;
const Q = z.object({ lat: z.coerce.number().min(-85).max(85), lng: z.coerce.number().min(-180).max(180) });
const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 6 * 3600_000;
const hits = new Map<string, number[]>();

type Aq = { indexes?: { code: string; aqi: number; category: string; color?: { red?: number; green?: number; blue?: number }; dominantPollutant?: string }[] };
type Wx = { weatherCondition?: { description?: { text?: string } }; temperature?: { degrees?: number }; feelsLikeTemperature?: { degrees?: number }; relativeHumidity?: number; uvIndex?: number; wind?: { speed?: { value?: number } }; precipitation?: { probability?: { percent?: number } } };
type Solar = {
  imageryQuality?: string;
  solarPotential?: { maxArrayPanelsCount?: number; maxArrayAreaMeters2?: number; maxSunshineHoursPerYear?: number; carbonOffsetFactorKgPerMwh?: number; panelCapacityWatts?: number; solarPanelConfigs?: { panelsCount: number; yearlyEnergyDcKwh: number }[]; wholeRoofStats?: { areaMeters2?: number } };
};

export async function GET(req: Request) {
  const u = new URL(req.url);
  const q = Q.safeParse({ lat: u.searchParams.get("lat"), lng: u.searchParams.get("lng") });
  if (!q.success) return Response.json({ error: "lat,lng required" }, { status: 400 });
  if (!mapsKey()) return Response.json({ error: "Maps key not configured" }, { status: 503 });
  const { lat, lng } = q.data;
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return Response.json(hit.body, { headers: { "x-cache": "hit" } });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 20) return Response.json({ error: "Too many site lookups, try again shortly" }, { status: 429 });
  hits.set(ip, [...recent, now]);

  const k = mapsKey();
  const [aqR, wxR, solR, svR] = await Promise.allSettled([
    mapsFetch("site-env", "air-quality", `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${k}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ location: { latitude: lat, longitude: lng }, extraComputations: ["DOMINANT_POLLUTANT_CONCENTRATION", "LOCAL_AQI"], languageCode: "en" }) }).then((r) => (r.ok ? (r.json() as Promise<Aq>) : null)),
    mapsFetch("site-env", "weather-current", `https://weather.googleapis.com/v1/currentConditions:lookup?location.latitude=${lat}&location.longitude=${lng}&key=${k}`).then((r) => (r.ok ? (r.json() as Promise<Wx>) : null)),
    mapsFetch("site-env", "solar-insights", `https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=${lat}&location.longitude=${lng}&requiredQuality=LOW&key=${k}`).then((r) => (r.ok ? (r.json() as Promise<Solar>) : null)),
    mapsFetch("site-env", "streetview-meta", `https://maps.googleapis.com/maps/api/streetview/metadata?location=${lat},${lng}&radius=60&source=outdoor&key=${k}`).then((r) => (r.ok ? (r.json() as Promise<{ status: string; date?: string; location?: { lat: number; lng: number } }>) : null)),
  ]);
  const val = <T,>(x: PromiseSettledResult<T | null>) => (x.status === "fulfilled" ? x.value : null);
  const aq = val(aqR),
    wx = val(wxR),
    sol = val(solR),
    sv = val(svR);

  const local = aq?.indexes?.find((i) => i.code !== "uaqi") ?? aq?.indexes?.[0];
  const sp = sol?.solarPotential;
  const best = sp?.solarPanelConfigs?.slice(-1)[0];
  // A typical 3 kW rooftop system, the size most Chennai homes install.
  const panelW = sp?.panelCapacityWatts ?? 400;
  const n3 = Math.max(1, Math.round(3000 / panelW));
  const c3 = sp?.solarPanelConfigs?.find((c) => c.panelsCount >= n3);
  const body = {
    air: local ? { aqi: local.aqi, category: local.category, index: local.code, dominant: local.dominantPollutant ?? null, color: local.color ? `rgb(${Math.round((local.color.red ?? 0) * 255)},${Math.round((local.color.green ?? 0) * 255)},${Math.round((local.color.blue ?? 0) * 255)})` : null } : null,
    weather: wx ? { text: wx.weatherCondition?.description?.text ?? null, tempC: wx.temperature?.degrees ?? null, feelsC: wx.feelsLikeTemperature?.degrees ?? null, humidity: wx.relativeHumidity ?? null, uv: wx.uvIndex ?? null, windKmh: wx.wind?.speed?.value ?? null, rainChance: wx.precipitation?.probability?.percent ?? null } : null,
    solar: sp
      ? {
          quality: sol?.imageryQuality ?? null,
          roofM2: sp.wholeRoofStats?.areaMeters2 ?? null,
          maxPanels: sp.maxArrayPanelsCount ?? null,
          sunHours: sp.maxSunshineHoursPerYear ?? null,
          maxKwhYear: best ? Math.round(best.yearlyEnergyDcKwh) : null,
          kw3: c3 ? { panels: c3.panelsCount, kwhYear: Math.round(c3.yearlyEnergyDcKwh) } : null,
          co2KgPerMwh: sp.carbonOffsetFactorKgPerMwh ?? null,
        }
      : null,
    streetView: sv?.status === "OK" ? { date: sv.date ?? null, at: sv.location ?? null } : null,
    source: "Google Maps Platform: Air Quality, Weather, Solar, Street View",
  };
  cache.set(key, { at: Date.now(), body });
  return Response.json(body);
}
