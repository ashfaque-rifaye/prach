"use client";

import { motion } from "motion/react";

/**
 * What Prach plugs into. "Live" ones run in this prototype today; "next"
 * ones are the integrations a state rollout needs, named plainly.
 */
type Item = { name: string; does: string; live: boolean; kind: "google" | "open" | "gov" | "ai" };
const ITEMS: Item[] = [
  { name: "Maps JavaScript · satellite", does: "Pin and frame the plot", live: true, kind: "google" },
  { name: "Places API", does: "Address search", live: true, kind: "google" },
  { name: "Photorealistic 3D Tiles", does: "The house on the real city", live: true, kind: "google" },
  { name: "Solar API", does: "Rooftop solar for the design", live: true, kind: "google" },
  { name: "Air Quality · Weather", does: "Site conditions today", live: true, kind: "google" },
  { name: "Street View", does: "The frontage as it stands", live: true, kind: "google" },
  { name: "Gemini on Vertex AI", does: "Reads drawings and documents", live: true, kind: "ai" },
  { name: "Chirp 3 HD speech", does: "The guide's voice, in and out", live: true, kind: "google" },
  { name: "Claude Haiku", does: "The guide that acts in the app", live: true, kind: "ai" },
  { name: "OpenStreetMap · Overpass", does: "Streets and buildings within 100 m", live: true, kind: "open" },
  { name: "three.js", does: "The live 3D twin", live: true, kind: "open" },
  { name: "Turso (libSQL)", does: "Shared analytics and AI spend cap", live: true, kind: "open" },
  { name: "ABPAS · e-Nagarpalika (MP)", does: "File straight into IMC", live: false, kind: "gov" },
  { name: "SAMPADA 2.0 · Bhulekh", does: "Deed and khasra check", live: false, kind: "gov" },
  { name: "ULPIN · Bhu-Aadhar", does: "Parcel ID from the 4 GPS corners", live: false, kind: "gov" },
  { name: "DigiLocker · Aadhaar e-Sign", does: "Documents and signature", live: false, kind: "gov" },
  { name: "AAI NOCAS", does: "Airport height NOC", live: false, kind: "gov" },
  { name: "Google Earth Engine", does: "Flood and heat layers for the plot", live: false, kind: "google" },
  { name: "Google Calendar · Workspace", does: "Book the site inspection", live: false, kind: "google" },
  { name: "Firebase phone auth", does: "Real OTP sign-in", live: false, kind: "google" },
  { name: "IfcOpenShell (BIM)", does: "Export to IFC for architects", live: false, kind: "open" },
  { name: "ISRO Bhuvan", does: "Land use and zoning maps", live: false, kind: "gov" },
];
const TONE: Record<Item["kind"], string> = { google: "#2a6fd6", open: "#23875c", gov: "#c07f0c", ai: "#8a3dd6" };

export function Integrations() {
  const live = ITEMS.filter((i) => i.live);
  const next = ITEMS.filter((i) => !i.live);
  return (
    <section id="integrations" className="px-4 py-16 md:px-10">
      <div className="mx-auto max-w-[1100px]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="p-kicker">Built on</p>
            <h2 className="mt-2 font-serif text-[40px] leading-none sm:text-[52px]">Google, open data, and the state&apos;s own systems</h2>
          </div>
          <div className="flex flex-wrap gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--p-muted)]">
            {(Object.keys(TONE) as Item["kind"][]).map((k) => (
              <span key={k} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: TONE[k] }} /> {k === "gov" ? "government" : k === "ai" ? "AI" : k}
              </span>
            ))}
          </div>
        </div>
        {[
          ["Live in this prototype", live],
          ["Next, for a state rollout", next],
        ].map(([title, list], g) => (
          <div key={title as string} className="mt-8">
            <p className="mb-3 text-[13px] font-semibold">{title as string}</p>
            <div className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {(list as Item[]).map((it, k) => (
                <motion.div key={it.name} initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (k % 6) * 0.04 }} className="flex items-baseline gap-3 border-b border-[var(--p-line)] py-2.5">
                  <span className={`h-2 w-2 shrink-0 translate-y-[-1px] rounded-full ${g ? "ring-2 ring-offset-1" : ""}`} style={g ? { background: "transparent", ["--tw-ring-color" as string]: TONE[it.kind] } : { background: TONE[it.kind] }} />
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold leading-tight">{it.name}</span>
                    <span className="block text-[12.5px] text-[var(--p-muted)]">{it.does}</span>
                  </span>
                </motion.div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
