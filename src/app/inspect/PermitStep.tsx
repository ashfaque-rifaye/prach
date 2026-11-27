"use client";

import { motion } from "motion/react";
import { FileText, Info, Wand2 } from "lucide-react";
import { Glass } from "@/components/ui";
import { DEMO_PERMIT } from "@/lib/demo";
import { PACKS } from "@/lib/rules/packs";
import type { Jurisdiction, Permit } from "@/lib/types";

function Seg<T extends string>({ value, options, onChange, id }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; id: string }) {
  return (
    <div className="flex rounded-2xl bg-white/[0.04] p-1 ring-1 ring-white/10">
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onChange(o.v)} className="relative flex-1 rounded-xl px-3 py-2.5 text-[13px] font-medium">
          {value === o.v && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-xl" style={{ background: "linear-gradient(160deg, rgba(255,255,255,.18), rgba(255,255,255,.06))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.3)" }} transition={{ type: "spring", stiffness: 420, damping: 34 }} />
          )}
          <span className={`relative ${value === o.v ? "text-ink" : "text-muted"}`}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

function Num({ label, value, onChange, unit, step = 0.1 }: { label: string; value: number; onChange: (n: number) => void; unit?: string; step?: number }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <input className="field num pr-12" type="number" inputMode="decimal" step={step} value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(parseFloat(e.target.value))} />
        {unit && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-faint">{unit}</span>}
      </div>
    </label>
  );
}

export function PermitStep({ permit, onChange, demo }: { permit: Permit; onChange: (p: Permit) => void; demo: boolean }) {
  const set = <K extends keyof Permit>(k: K, v: Permit[K]) => onChange({ ...permit, [k]: v });
  const pack = PACKS[permit.jurisdiction];
  const sc = permit.route === "self-certified" ? pack.selfCert : undefined;
  const front = pack.frontSetbackM(permit.areaClass, permit.roadWidthM);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Glass className="p-5 sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Step 1</p>
            <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">The sanctioned permit</h2>
            <p className="mt-1 text-sm text-muted">What the authority approved. Every check compares against this and the rule table.</p>
          </div>
          {!demo && (
            <button type="button" className="btn-ghost h-10 shrink-0 text-[13px]" onClick={() => onChange({ ...DEMO_PERMIT, id: "" })}>
              <Wand2 size={15} /> Sample
            </button>
          )}
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <span className="label">Rule pack</span>
            <Seg<Jurisdiction>
              id="j"
              value={permit.jurisdiction}
              onChange={(v) => set("jurisdiction", v)}
              options={[
                { v: "TN-CDBR-2019", label: "Tamil Nadu" },
                { v: "MP-BVN-2012", label: "Madhya Pradesh" },
              ]}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="label">Permit route</span>
              <Seg
                id="r"
                value={permit.route}
                onChange={(v) => set("route", v)}
                options={[
                  { v: "self-certified", label: "Self-certified" },
                  { v: "regular", label: "Regular" },
                ]}
              />
            </div>
            <div>
              <span className="label">Area class</span>
              <select className="field" value={permit.areaClass} onChange={(e) => set("areaClass", e.target.value as Permit["areaClass"])}>
                <option value="other">Other areas</option>
                <option value="continuous">Continuous building area</option>
                <option value="ews">EWS area</option>
              </select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="label">Permit number</span>
              <input className="field font-mono" value={permit.permitNo} onChange={(e) => set("permitNo", e.target.value)} placeholder="e.g. SC/2025/0142" />
            </label>
            <label className="block">
              <span className="label">Issued on</span>
              <input className="field" type="date" value={permit.issuedOn} onChange={(e) => set("issuedOn", e.target.value)} />
            </label>
          </div>
          <label className="block">
            <span className="label">Site address</span>
            <input className="field" value={permit.address} onChange={(e) => set("address", e.target.value)} placeholder="Plot, street, locality, city" />
          </label>

          <div className="h-px bg-white/10" />
          <p className="eyebrow">Sanctioned building</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Num label="Floors (G = 1)" value={permit.sanctionedStoreys} step={1} onChange={(n) => set("sanctionedStoreys", Math.round(n))} />
            <Num label="Height" unit="m" value={permit.sanctionedHeightM} onChange={(n) => set("sanctionedHeightM", n)} />
            <Num label="Dwelling units" value={permit.dwellingUnits} step={1} onChange={(n) => set("dwellingUnits", Math.round(n))} />
            <Num label="Plot area" unit="sq ft" step={10} value={permit.plotAreaSqft} onChange={(n) => set("plotAreaSqft", n)} />
            <Num label="Plot width" unit="m" value={permit.plotWidthM} onChange={(n) => set("plotWidthM", n)} />
            <Num label="Road width" unit="m" value={permit.roadWidthM} onChange={(n) => set("roadWidthM", n)} />
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              ["sanctionedStilt", "Stilt parking"],
              ["sanctionedBasement", "Basement"],
            ].map(([k, l]) => {
              const on = permit[k as "sanctionedStilt"];
              return (
                <button key={k} type="button" onClick={() => set(k as "sanctionedStilt", !on)} className={`rounded-full px-4 py-2 text-[13px] font-medium ring-1 transition ${on ? "bg-white/15 text-ink ring-white/30" : "text-muted ring-white/10"}`}>
                  {on ? "✓ " : ""}
                  {l}
                </button>
              );
            })}
            <select className="field !h-9 !w-auto !rounded-full !py-0 text-[13px]" value={permit.use} onChange={(e) => set("use", e.target.value as Permit["use"])}>
              <option value="residential">Residential use</option>
              <option value="mixed">Mixed use</option>
              <option value="commercial">Commercial use</option>
            </select>
          </div>

          <p className="eyebrow pt-2">Sanctioned setbacks</p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {(["front", "rear", "side1", "side2"] as const).map((k) => (
              <Num key={k} label={k === "side1" ? "Side (left)" : k === "side2" ? "Side (right)" : k[0].toUpperCase() + k.slice(1)} unit="m" value={permit.setbacks[k]} onChange={(n) => onChange({ ...permit, setbacks: { ...permit.setbacks, [k]: n } })} />
            ))}
          </div>
        </div>
      </Glass>

      <div className="space-y-4">
        <Glass className="p-5">
          <div className="flex items-center gap-2">
            <FileText size={16} className="text-cyan" />
            <p className="text-sm font-semibold">{pack.short}</p>
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[10.5px] font-medium ${pack.status === "ready" ? "bg-mint/15 text-mint" : "bg-amber/15 text-amber"}`}>{pack.status === "ready" ? "Rule table loaded" : "Partial"}</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{pack.statusNote}</p>
          {pack.status === "ready" && (
            <dl className="mt-4 grid grid-cols-2 gap-2 text-[13px]">
              {[
                ["Max height", `${Math.min(pack.maxHeightM(permit.areaClass), sc?.maxHeightM ?? Infinity)} m`],
                ["Max floors", `${Math.min(pack.maxStoreys(permit.areaClass, permit.sanctionedStilt), sc?.maxStoreys ?? Infinity)}`],
                ["Min front setback", `${front} m`],
                ["Rear (≤ 7 m tall)", "Nil"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
                  <dt className="text-[11px] text-faint">{k}</dt>
                  <dd className="num mt-0.5 font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </Glass>
        {sc && (
          <Glass className="p-5">
            <div className="flex items-center gap-2">
              <Info size={16} className="text-amber" />
              <p className="text-sm font-semibold">Self-certified route</p>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              Tamil Nadu has issued these instantly since July 2024 for plots up to {sc.maxPlotSqft.toLocaleString("en-IN")} sq ft, G+1, {sc.maxHeightM} m, with <span className="text-ink">no completion certificate</span>. Nobody checks what gets built. That is the gap Prach fills.
            </p>
            {permit.plotAreaSqft > sc.maxPlotSqft && <p className="mt-2 text-[12.5px] text-rose">Plot is larger than the self-certification limit.</p>}
          </Glass>
        )}
      </div>
    </div>
  );
}
