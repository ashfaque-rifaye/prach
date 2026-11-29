"use client";

import { useEffect, useState } from "react";
import { Camera, CloudSun, LoaderCircle, Sun, Wind } from "lucide-react";
import type { LatLng } from "@/lib/site/geo";

/**
 * "Living here": the plot's air, weather, rooftop solar and street frontage,
 * live from Google Maps Platform (Air Quality, Weather, Solar, Street View).
 */
export type SiteEnv = {
  air: { aqi: number; category: string; index: string; dominant: string | null; color: string | null } | null;
  weather: { text: string | null; tempC: number | null; feelsC: number | null; humidity: number | null; uv: number | null; windKmh: number | null; rainChance: number | null } | null;
  solar: { quality: string | null; roofM2: number | null; maxPanels: number | null; sunHours: number | null; maxKwhYear: number | null; kw3: { panels: number; kwhYear: number } | null; co2KgPerMwh: number | null } | null;
  streetView: { date: string | null; at: LatLng | null } | null;
};

const memo = new Map<string, SiteEnv>();
export const envFor = (p: LatLng) => memo.get(`${p.lat.toFixed(4)},${p.lng.toFixed(4)}`) ?? null;

export function envText(e: SiteEnv | null) {
  if (!e) return "";
  return [
    e.air && `Air now: ${e.air.index === "ind_cpcb" ? "India CPCB" : "local"} AQI ${e.air.aqi} (${e.air.category}${e.air.dominant ? `, mostly ${e.air.dominant.toUpperCase()}` : ""}).`,
    e.weather && `Weather now: ${e.weather.text ?? ""} ${e.weather.tempC ?? "?"}°C, feels ${e.weather.feelsC ?? "?"}°C, humidity ${e.weather.humidity ?? "?"}%.`,
    e.solar && `Rooftop solar (Google Solar API): ${e.solar.roofM2 ? Math.round(e.solar.roofM2) : "?"} sq m roof, ${e.solar.sunHours ? Math.round(e.solar.sunHours) : "?"} sun hours a year, a 3 kW system (${e.solar.kw3?.panels ?? "?"} panels) makes about ${e.solar.kw3?.kwhYear ?? "?"} kWh a year.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export function SiteLife({ pin }: { pin: LatLng }) {
  const k = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
  const [env, setEnv] = useState<SiteEnv | null>(() => memo.get(k) ?? null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (memo.has(k)) return;
    let dead = false;
    fetch(`/api/site/env?lat=${pin.lat}&lng=${pin.lng}`)
      .then((r) => r.json())
      .then((j) => {
        if (dead) return;
        if (j.error) return setErr(j.error);
        memo.set(k, j);
        setEnv(j);
        window.dispatchEvent(new Event("prach-env"));
      })
      .catch(() => !dead && setErr("Could not reach Google Maps Platform"));
    return () => {
      dead = true;
    };
  }, [k, pin.lat, pin.lng]);

  if (err) return <p className="text-[12px] text-[var(--p-muted)]">Living-here data unavailable: {err}</p>;
  if (!env)
    return (
      <p className="flex items-center gap-2 text-[12.5px] text-[var(--p-muted)]">
        <LoaderCircle size={14} className="animate-spin text-[var(--p-accent)]" /> Reading air, weather, sun and street view…
      </p>
    );
  const sv = env.streetView?.at;
  const savings = env.solar?.kw3 ? Math.round(env.solar.kw3.kwhYear * 7.5) : null; // ~₹7.5 per kWh, TN domestic upper slab
  return (
    <div className="space-y-2.5">
      {sv && (
        <figure className="overflow-hidden rounded-2xl ring-1 ring-[var(--p-line)]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/site/streetview?lat=${pin.lat}&lng=${pin.lng}&plat=${sv.lat}&plng=${sv.lng}`} alt="Street View of the plot's frontage" className="h-36 w-full object-cover" loading="lazy" />
          <figcaption className="flex items-center gap-1.5 bg-[var(--p-card)] px-3 py-1.5 text-[11px] text-[var(--p-muted)]">
            <Camera size={12} /> The frontage today · Google Street View{env.streetView?.date ? `, ${env.streetView.date}` : ""}
          </figcaption>
        </figure>
      )}
      <AroundPlot pin={pin} />
      <div className="grid grid-cols-2 gap-2">
        {env.air && (
          <div className="rounded-2xl bg-[var(--p-card)] p-3 ring-1 ring-[var(--p-line)]">
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--p-muted)]">
              <Wind size={12} /> Air now
            </p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-[22px] font-semibold leading-none" style={{ color: env.air.color ?? undefined }}>
                {env.air.aqi}
              </span>
              <span className="text-[10.5px] text-[var(--p-muted)]">{env.air.index === "ind_cpcb" ? "CPCB AQI" : "AQI"}</span>
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug">
              {env.air.category}
              {env.air.dominant ? ` · ${env.air.dominant.toUpperCase()}` : ""}
            </p>
          </div>
        )}
        {env.weather && (
          <div className="rounded-2xl bg-[var(--p-card)] p-3 ring-1 ring-[var(--p-line)]">
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--p-muted)]">
              <CloudSun size={12} /> Weather now
            </p>
            <p className="mt-1 font-mono text-[22px] font-semibold leading-none">{env.weather.tempC ?? "—"}°C</p>
            <p className="mt-0.5 text-[11.5px] leading-snug">
              {env.weather.text} · feels {env.weather.feelsC ?? "—"}° · {env.weather.humidity ?? "—"}% RH
            </p>
          </div>
        )}
      </div>
      {env.solar && (
        <div className="rounded-2xl bg-gradient-to-br from-[#fff4df] to-[#fde6c4] p-3.5 ring-1 ring-[rgba(224,115,74,.25)]">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8a5d0c]">
            <Sun size={13} /> Rooftop solar for this plot
          </p>
          <p className="mt-1.5 text-[13px] leading-snug text-[#3d2e21]">
            {env.solar.sunHours ? `${Math.round(env.solar.sunHours).toLocaleString("en-IN")} sun hours a year. ` : ""}
            {env.solar.kw3 ? (
              <>
                A <b>3 kW system ({env.solar.kw3.panels} panels)</b> makes about <b>{env.solar.kw3.kwhYear.toLocaleString("en-IN")} kWh a year</b>
                {savings ? <>, roughly ₹{savings.toLocaleString("en-IN")} off the power bill</> : null}.
              </>
            ) : (
              "Roof data found."
            )}
          </p>
          <p className="mt-1 text-[10.5px] text-[#8a7560]">Google Solar API · {env.solar.quality?.toLowerCase() ?? "low"}-resolution imagery · the terrace in this design keeps room for panels.</p>
        </div>
      )}
      <p className="text-[10.5px] text-[var(--p-faint)]">Live from Google Maps Platform: Air Quality, Weather, Solar and Street View.</p>
    </div>
  );
}

type Around = { plat: number; plng: number; date: string | null; distM: number; side: string };
const aroundMemo = new Map<string, Around[]>();

/** Street View photos from the panoramas around the plot, each looking towards it. */
function AroundPlot({ pin }: { pin: LatLng }) {
  const k = `${pin.lat.toFixed(4)},${pin.lng.toFixed(4)}`;
  const [views, setViews] = useState<Around[] | null>(() => aroundMemo.get(k) ?? null);
  useEffect(() => {
    if (aroundMemo.has(k)) return;
    let dead = false;
    fetch(`/api/site/around?lat=${pin.lat}&lng=${pin.lng}`)
      .then((r) => r.json())
      .then((j) => {
        const v = (j.views ?? []) as Around[];
        aroundMemo.set(k, v);
        if (!dead) setViews(v);
      })
      .catch(() => !dead && setViews([]));
    return () => {
      dead = true;
    };
  }, [k, pin.lat, pin.lng]);
  if (!views?.length) return null;
  return (
    <div>
      <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--p-faint)]">
        <Camera size={12} /> Around the plot · {views.length} street views
      </p>
      <div className="grid grid-cols-3 gap-1.5">
        {views.map((v) => (
          <figure key={`${v.plat},${v.plng}`} className="relative overflow-hidden rounded-xl ring-1 ring-[var(--p-line)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/site/streetview?lat=${pin.lat}&lng=${pin.lng}&plat=${v.plat}&plng=${v.plng}`} alt={`Street View ${v.distM} m ${v.side} of the plot, looking towards it`} className="aspect-[4/3] w-full object-cover" loading="lazy" title={v.date ? `Street View, ${v.date}` : undefined} />
            <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-1.5 pb-1 pt-3 text-[9.5px] font-medium text-white">
              {v.distM} m {v.side}
              
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
