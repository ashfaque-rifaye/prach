"use client";

import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll } from "motion/react";
import { RealHouse } from "@/components/RealHouse";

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
  { name: "Gemini TTS + Chirp 3", does: "The guide's voice (Gemini) and listening (Chirp 3)", live: true, kind: "google" },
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

/** The four layers of the house, bottom to top, and what each is built on. */
const LAYERS: { n: string; title: string; line: string; names: string[] }[] = [
  { n: "01", title: "The site", line: "The plot, pinned on satellite and framed by four GPS corners.", names: ["Maps JavaScript · satellite", "Places API", "Photorealistic 3D Tiles", "Solar API", "Air Quality · Weather", "Street View", "Google Earth Engine", "ISRO Bhuvan"] },
  { n: "02", title: "The street", line: "Every building within 100 m, raised to its real height.", names: ["OpenStreetMap · Overpass", "three.js", "Turso (libSQL)", "IfcOpenShell (BIM)"] },
  { n: "03", title: "The rules & the state", line: "The envelope the law allows, and the systems that file it.", names: ["ABPAS · e-Nagarpalika (MP)", "SAMPADA 2.0 · Bhulekh", "ULPIN · Bhu-Aadhar", "DigiLocker · Aadhaar e-Sign", "AAI NOCAS", "Firebase phone auth", "Google Calendar · Workspace"] },
  { n: "04", title: "The house, with AI", line: "Read the drawings, speak the guide, act in the app.", names: ["Gemini on Vertex AI", "Claude Haiku", "Gemini TTS + Chirp 3"] },
];

/**
 * Built on: the house on its real lane builds up as you scroll, one layer per
 * chapter, and each chapter names what that layer runs on.
 */
export function Integrations() {
  const wrap = useRef<HTMLElement>(null);
  const [k, setK] = useState(0);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => setK(Math.min(3, Math.max(0, Math.floor(p * 4)))));
  const by = (n: string) => ITEMS.find((i) => i.name === n)!;
  const liveN = ITEMS.filter((i) => i.live).length;
  return (
    <section id="integrations" ref={wrap} className="relative" style={{ height: "380vh" }}>
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden bg-[radial-gradient(120%_90%_at_70%_40%,#24180f,#0e0906_72%)] text-white">
        <div className="pointer-events-none absolute inset-0 opacity-[.06] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:44px_44px]" />
        <div className="relative mx-auto grid h-full w-full max-w-[1240px] grid-rows-[auto_1fr] gap-2 px-4 pt-[84px] md:grid-cols-[1fr_1.1fr] md:grid-rows-1 md:items-center md:gap-10 md:px-10 md:pt-0">
          <div className="relative z-10">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#ffb48c]">Built on · {liveN} live today</p>
            <div className="mt-3 flex items-baseline gap-4">
              <motion.span key={LAYERS[k].n} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="font-serif text-[88px] leading-[0.8] tracking-[-0.04em] md:text-[140px]" style={{ background: "linear-gradient(160deg,#e8501e,#ffb020)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
                {LAYERS[k].n}
              </motion.span>
              <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-white/40">of 04 layers</span>
            </div>
            <motion.h2 key={LAYERS[k].title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="mt-3 font-serif text-[36px] leading-none md:text-[54px]">
              {LAYERS[k].title}
            </motion.h2>
            <p className="mt-2 max-w-[42ch] text-[14px] text-white/65">{LAYERS[k].line}</p>
            <ul className="mt-5 grid max-w-[520px] grid-cols-1 gap-x-6 sm:grid-cols-2">
              {LAYERS[k].names.map((n, j) => {
                const it = by(n);
                return (
                  <motion.li key={n} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: j * 0.05 }} className="flex items-start gap-2.5 border-t border-white/10 py-2">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={it.live ? { background: TONE[it.kind], boxShadow: `0 0 10px ${TONE[it.kind]}` } : { boxShadow: `inset 0 0 0 1.5px ${TONE[it.kind]}` }} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold leading-tight">{n}</span>
                      <span className="block text-[11.5px] text-white/50">
                        {it.does}
                        {!it.live && <span className="ml-1.5 font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#ffb48c]">next</span>}
                      </span>
                    </span>
                  </motion.li>
                );
              })}
            </ul>
            <div className="mt-5 hidden gap-3 font-mono text-[10px] uppercase tracking-[0.14em] text-white/45 md:flex">
              {(Object.keys(TONE) as Item["kind"][]).map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: TONE[t] }} /> {t === "gov" ? "government" : t === "ai" ? "AI" : t}
                </span>
              ))}
              <span>● live · ○ next</span>
            </div>
          </div>
          <div className="relative -mx-4 min-h-0 md:mx-0 md:h-[78vh]">
            <RealHouse built={k + 1} focus={k as 0 | 1 | 2 | 3} className="absolute inset-0" />
            <div className="absolute bottom-4 right-4 hidden flex-col items-end gap-1.5 md:flex">
              {LAYERS.map((l, j) => (
                <span key={l.n} className={`font-mono text-[10px] uppercase tracking-[0.16em] transition ${j === k ? "text-[#ffb48c]" : j < k ? "text-white/55" : "text-white/20"}`}>
                  {l.n} {l.title}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
