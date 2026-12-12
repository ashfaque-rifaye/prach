"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { ArrowRight, BadgeCheck, MapPin, Sparkles } from "lucide-react";
import { FloorSvg } from "../project/PlanSheet";
import { toXY } from "@/lib/site/osm";
import { nearestAerodrome } from "@/lib/site/geo";
import type { Sample } from "./useSample";

/**
 * The reel: one pinned stage that changes scene as you scroll — the whole
 * journey from address to permit on the Indore sample, with its real numbers.
 * The steps sit on the left as a live timeline (no cards); the stage on the right.
 */

const SCENES = [
  { n: "01", title: "Pin the address", body: "Type the address or tap the satellite map. No globe — straight to the plot, with its GPS point.", step: "pin", icon: "pin" },
  { n: "02", title: "Frame the plot", body: "Drag four corners onto the boundary. Each corner keeps its latitude and longitude, ready for the land record's parcel map.", step: "frame", icon: "frame" },
  { n: "03", title: "Read 100 m around", body: "Every building, street and width within 100 m, the airport's height zone, and exactly what the rules let you build.", step: "site", icon: "site" },
  { n: "04", title: "Plan with AI", body: "Describe the family; Prach drafts rule-safe layouts. Or drop your architect's PDF and Gemini reads it into rooms you can edit.", step: "plan", icon: "plan" },
  { n: "05", title: "3D, then photoreal", body: "The roof-off model on its real street, then the same frame as a photograph. Walk in, play the build, export.", step: "3d", icon: "twin" },
  { n: "06", title: "Check every rule", body: "Pass, fail or confirm — pinned on the house with its clause and a one-click fix.", step: "rules", icon: "rules" },
  { n: "07", title: "File, track, approve", body: "The right office and route, its form, documents and fees. The officer reviews live; the permit carries a QR.", step: "approval", icon: "submit" },
] as const;

const ACC = "#e8501e";

/** Phones get a taller stage and stacked scenes (md breakpoint, matches Tailwind). */
const NARROW = "(max-width: 767px)";
function useNarrow() {
  return useSyncExternalStore(
    (f) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener("change", f);
      return () => m.removeEventListener("change", f);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

export function StoryReel({ sample }: { sample: Sample | null }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [local, setLocal] = useState(0);
  const { scrollYProgress } = useScroll({ target: wrap, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    const x = Math.min(SCENES.length - 0.0001, Math.max(0, p * SCENES.length));
    setI(Math.floor(x));
    setLocal(x - Math.floor(x));
  });
  // warm every scene's images as soon as the reel is near, so 5 and 6 never open blank
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        ["/media/project/indore-34.jpg", "/media/project/indore-top.jpg", "/media/reel/indore-3d-top.jpg"].forEach((src) => {
          const im = new Image();
          im.decoding = "async";
          im.src = src;
          im.decode?.().catch(() => {});
        });
        io.disconnect();
      },
      { rootMargin: "1200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const jump = (k: number) => {
    const el = wrap.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + ((k + 0.15) / SCENES.length) * (el.offsetHeight - window.innerHeight), behavior: "smooth" });
  };
  return (
    <section id="story" ref={wrap} className="relative" style={{ height: `${SCENES.length * 90 + 60}vh` }}>
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center px-4 pb-6 pt-[76px] md:px-10 md:pb-8 md:pt-20">
        <div className="mx-auto grid w-full max-w-[1280px] items-center gap-8 md:grid-cols-[minmax(300px,360px)_1fr] md:gap-10">
          {/* timeline: every step, the live one opens */}
          <div className="relative hidden md:block">
            <p className="mb-4 font-mono text-[11px] uppercase tracking-[0.22em] text-[var(--p-muted)]">How it works · Indore sample</p>
            <ol className="relative">
              {SCENES.map((x, k) => {
                const on = k === i;
                return (
                  <li key={x.n} className="relative">
                    <button onClick={() => jump(k)} className="group flex w-full items-baseline gap-4 py-1 text-left">
                      <span
                        className={`w-[64px] shrink-0 font-serif tabular-nums leading-none tracking-[-0.03em] transition-all duration-500 ${on ? "text-[54px]" : k < i ? "text-[22px] text-[#1f160e]/55" : "text-[22px] text-[#1f160e]/25 group-hover:text-[#1f160e]/55"}`}
                        style={on ? { background: `linear-gradient(160deg, ${ACC}, #ffb020)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" } : undefined}
                      >
                        {x.n}
                      </span>
                      <span className={`font-serif leading-none transition-all duration-300 ${on ? "text-[28px] text-[#140d07]" : "text-[17px] text-[#1f160e]/45 group-hover:text-[#1f160e]/80"}`}>{x.title}</span>
                    </button>
                    {on && <span className="absolute left-0 top-[62px] h-px w-[64px] overflow-hidden bg-[#1f160e]/10"><span className="block h-full" style={{ width: `${local * 100}%`, background: ACC }} /></span>}
                    <AnimatePresence initial={false}>
                      {on && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden pl-[80px]">
                          <p className="pb-2 pt-1 text-[14px] leading-relaxed text-[#3d2e21]">{x.body}</p>
                          <Link href={`/project?place=indore&step=${x.step}`} className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#1f160e] px-3.5 py-1.5 text-[12.5px] font-semibold text-white transition hover:gap-2.5">
                            Try this step <ArrowRight size={13} />
                          </Link>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* stage */}
          <div>
            <div className="mb-3 flex items-center gap-3 md:hidden">
              <span className="font-serif text-[46px] leading-none tracking-[-0.03em]" style={{ background: `linear-gradient(160deg, ${ACC}, #ffb020)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{SCENES[i].n}</span>
              <div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-[var(--p-muted)]">of 07</p>
                <p className="font-serif text-[24px] leading-none">{SCENES[i].title}</p>
              </div>
            </div>
            <div className="relative aspect-[4/5] max-h-[calc(100svh-250px)] w-full overflow-hidden rounded-[22px] md:aspect-[16/10] md:max-h-none md:rounded-[28px] bg-[#ece9e3] shadow-[0_40px_120px_-40px_rgba(60,40,20,.55)] ring-1 ring-black/5">
              <AnimatePresence mode="sync">
                <motion.div key={i} className="absolute inset-0" initial={{ opacity: 0, scale: 1.03 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
                  <Scene k={i} t={local} sample={sample} />
                </motion.div>
              </AnimatePresence>
              <div className="pointer-events-none absolute inset-0 rounded-[22px] ring-1 md:rounded-[28px] ring-inset ring-white/50" />
            </div>
            <p className="mt-3 text-[13px] leading-snug text-[var(--p-muted)] md:hidden">{SCENES[i].body}</p>
            <div className="mt-3 flex items-center gap-1.5 md:hidden">
              {SCENES.map((x, k) => (
                <button key={x.n} aria-label={x.title} onClick={() => jump(k)} className="h-1.5 rounded-full transition-all" style={{ width: k === i ? 22 : 8, background: k <= i ? ACC : "rgba(31,22,14,.18)" }} />
              ))}
              <Link href={`/project?place=indore&step=${SCENES[i].step}`} className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#1f160e] px-3 py-1.5 text-[12px] font-semibold text-white">
                Try it <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Img({ src, className = "", fit = "cover" }: { src: string; className?: string; fit?: "cover" | "height" }) {
  // "height": fit to the stage height and centre (so two different-aspect frames of the same house line up)
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={fit === "cover" ? `absolute inset-0 h-full w-full object-cover ${className}` : `absolute left-1/2 top-0 h-full w-auto max-w-none -translate-x-1/2 ${className}`} draggable={false} />;
}

/** A light reading, no box: mono text with a halo, an accent dot. */
function Read({ children, className = "", dark = false }: { children: React.ReactNode; className?: string; dark?: boolean }) {
  return (
    <div className={`absolute flex items-center gap-2 font-mono text-[11.5px] font-semibold ${dark ? "text-white [text-shadow:0_1px_8px_rgba(0,0,0,.6)]" : "text-[#15100b] [text-shadow:0_0_4px_#fffaf2,0_0_10px_#fffaf2]"} ${className}`}>
      {children}
    </div>
  );
}

const fmt = (n: number, d = 5) => n.toFixed(d);

function Scene({ k, t, sample }: { k: number; t: number; sample: Sample | null }) {
  const s = sample?.state;
  switch (k) {
    case 0:
      return (
        <>
          <Img src="/media/project/indore-34.jpg" className="ken-burns" />
          <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
          <div className="absolute left-[50%] top-[46%]">
            <span className="pin-ripple absolute -left-6 -top-6 h-12 w-12 rounded-full bg-[var(--p-accent)]/40" />
            <MapPin size={44} className="pin-drop relative -left-[22px] -top-[44px] fill-[var(--p-accent)] text-white drop-shadow-xl" />
          </div>
          <div className="hero-glass absolute left-3 top-3 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-full px-3 py-2 text-[12px] font-semibold md:left-5 md:top-5 md:px-3.5 md:text-[12.5px]">
            <MapPin size={14} className="text-[var(--p-accent)]" /> <span className="typing">Scheme 54, Vijay Nagar, Indore 452010</span>
          </div>
          <Read dark className="bottom-4 left-4 right-4 flex-wrap md:bottom-5 md:left-5 md:right-auto">
            <span className="h-2 w-2 rounded-full bg-[#ff8a5c]" />
            {s ? `${fmt(s.pin.lat)}° N · ${fmt(s.pin.lng)}° E` : "22.75243° N · 75.89482° E"} · Madhya Pradesh · IMC zone
          </Read>
        </>
      );
    case 1:
      return <FrameScene t={t} sample={sample} />;
    case 2:
      return <SiteRadar sample={sample} t={t} />;
    case 3:
      return <PlanAI sample={sample} t={t} />;
    case 4: {
      const w = Math.min(100, Math.max(0, (t - 0.12) * 150));
      return (
        <>
          {/* the same frame twice, fitted to the same height so the house lines up: the twin's render, then the AI photograph of it */}
          <Img src="/media/reel/indore-3d-top.jpg" fit="height" />
          <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 0 0 ${100 - w}%)` }}>
            <Img src="/media/project/indore-top.jpg" fit="height" />
          </div>
          <div className="absolute inset-y-0 w-[2px] bg-white shadow-[0_0_24px_rgba(255,255,255,.9)]" style={{ left: `${100 - w}%` }}>
            <span className="absolute left-1/2 top-1/2 grid h-9 w-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-[13px] shadow-lg">⇆</span>
          </div>
          <Read className="left-3 top-3 md:left-5 md:top-5">3D MODEL · ROOF OFF</Read>
          <Read dark className="right-3 top-3 md:right-5 md:top-5">PHOTOREAL · AI</Read>
        </>
      );
    }
    case 5:
      return <RuleScene sample={sample} />;
    default:
      return <Approval />;
  }
}

/** Frame: the boundary drawn with architect dimension lines and a GPS point at every corner. */
function FrameScene({ t, sample }: { t: number; sample: Sample | null }) {
  const narrow = useNarrow();
  const s = sample?.state;
  const W = s?.proposal.plotWidthM ?? 7.6;
  const D = s?.proposal.plotDepthM ?? 18.3;
  const areaFt = Math.round(W * D * 10.7639);
  const shown = Math.round(areaFt * Math.min(1, t * 1.6));
  // plot measured on this exact photo (viewBox in image units: 100 × 56.25)
  const L = 37.6, R = 62.4, T = 1.4, B = 55.2;
  const cs = s?.corners ? [...s.corners] : null;
  // front corners at the bottom; the western one is on the left
  const front = cs ? [cs[0], cs[1]].sort((a, b) => a.lng - b.lng) : null;
  const rear = cs ? [cs[2], cs[3]].sort((a, b) => a.lng - b.lng) : null;
  const pts: { x: number; y: number; ll?: { lat: number; lng: number }; side: "l" | "r"; top: boolean }[] = [
    { x: L, y: T, ll: rear?.[0], side: "l", top: true },
    { x: R, y: T, ll: rear?.[1], side: "r", top: true },
    { x: R, y: B, ll: front?.[1], side: "r", top: false },
    { x: L, y: B, ll: front?.[0], side: "l", top: false },
  ];
  return (
    <>
      <Img src="/media/project/indore-top.jpg" />
      <svg viewBox="0 0 100 56.25" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
        <defs>
          <filter id="halo" x="-20%" y="-50%" width="140%" height="200%">
            <feMorphology operator="dilate" radius="0.35" in="SourceAlpha" result="d" />
            <feFlood floodColor="#fffaf2" />
            <feComposite in2="d" operator="in" />
            <feMerge>
              <feMergeNode />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <rect x={L} y={T} width={R - L} height={B - T} fill="rgba(232,80,30,.14)" stroke={ACC} strokeWidth="0.5" className="draw-rect" />
        {/* frontage dimension, inside the top edge */}
        <g stroke="#15100b" strokeWidth="0.18">
          <line x1={L + 0.6} y1={T + 3.2} x2={R - 0.6} y2={T + 3.2} />
          <line x1={L + 0.6} y1={T + 2.3} x2={L + 0.6} y2={T + 4.1} />
          <line x1={R - 0.6} y1={T + 2.3} x2={R - 0.6} y2={T + 4.1} />
        </g>
        <text x={(L + R) / 2} y={T + 2.6} textAnchor="middle" fontSize="1.75" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#15100b" filter="url(#halo)">
          {W.toFixed(2)} m frontage
        </text>
        {/* depth dimension, outside the right edge */}
        <g stroke="#fffaf2" strokeWidth="0.22">
          <line x1={R + 2} y1={T + 0.4} x2={R + 2} y2={B - 0.4} />
          <line x1={R + 1.2} y1={T + 0.4} x2={R + 2.8} y2={T + 0.4} />
          <line x1={R + 1.2} y1={B - 0.4} x2={R + 2.8} y2={B - 0.4} />
        </g>
        <text transform={`translate(${R + 3.6} ${(T + B) / 2}) rotate(90)`} textAnchor="middle" fontSize="1.75" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#fffaf2" style={{ paintOrder: "stroke", stroke: "rgba(0,0,0,.55)", strokeWidth: 0.4 }}>
          {D.toFixed(2)} m depth
        </text>
        {pts.map((p, j) => (
          <g key={j}>
            <circle cx={p.x} cy={p.y} r="0.95" fill="#fff" stroke={ACC} strokeWidth="0.45" />
            {!narrow && <line x1={p.x} y1={p.y} x2={p.x + (p.side === "l" ? -3 : 3)} y2={p.y + (p.top ? 3.5 : -3.5)} stroke="#fffaf2" strokeWidth="0.15" />}
            <text x={p.x + (p.side === "l" ? (narrow ? -1.6 : -3.3) : narrow ? 1.6 : 3.3)} y={p.y + (narrow ? (p.top ? 2.6 : -1.4) : p.top ? 4.6 : -4.6)} textAnchor={p.side === "l" ? "end" : "start"} fontSize="1.35" fontFamily="ui-monospace, monospace" fontWeight="600" fill="#fffaf2" style={{ paintOrder: "stroke", stroke: "rgba(0,0,0,.6)", strokeWidth: 0.35 }}>
              <tspan fontWeight="800" fill="#ffb48f">{["A", "B", "C", "D"][j]} </tspan>
              {narrow ? "" : p.ll ? `${fmt(p.ll.lat, 6)}, ${fmt(p.ll.lng, 6)}` : "…"}
            </text>
          </g>
        ))}
      </svg>
      {narrow && (
        <div className="absolute bottom-3 right-3 rounded-xl bg-black/50 px-2.5 py-2 font-mono text-[9.5px] leading-[1.5] text-white backdrop-blur-sm">
          <p className="mb-0.5 text-[8.5px] uppercase tracking-[0.14em] text-white/70">4 corners · WGS 84</p>
          {pts.map((p, j) => (
            <p key={j}>
              <b className="text-[#ffb48f]">{["A", "B", "C", "D"][j]}</b> {p.ll ? `${fmt(p.ll.lat, 6)}, ${fmt(p.ll.lng, 6)}` : "…"}
            </p>
          ))}
        </div>
      )}
      <div className="absolute bottom-4 left-4 text-white [text-shadow:0_2px_12px_rgba(0,0,0,.6)] md:bottom-5 md:left-5">
        <p className="font-mono text-[32px] font-semibold leading-none md:text-[40px]">{shown.toLocaleString("en-IN")}</p>
        <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.14em] opacity-90">sq ft · {(W * D).toFixed(1)} m²</p>
      </div>
      <p className="absolute bottom-2 right-5 hidden font-mono text-[10px] uppercase md:block tracking-[0.14em] text-white [text-shadow:0_1px_8px_rgba(0,0,0,.8)]">4 vertices · WGS 84 · ULPIN-ready</p>
    </>
  );
}

/** Read 100 m around: the real street from above (AI-sharpened satellite), with the plot, the 100 m ring and what it means. */
function SiteRadar({ sample, t }: { sample: Sample | null; t: number }) {
  const narrow = useNarrow();
  const s = sample?.state;
  const d = sample?.d;
  const data = useMemo(() => {
    if (!sample || !s) return null;
    const at = s.pin;
    const within = sample.osm.buildings.filter((b) => {
      const ring = b.ring.map((p) => toXY(at, p));
      const cx = ring.reduce((a, p) => a + p.x, 0) / ring.length;
      const cy = ring.reduce((a, p) => a + p.y, 0) / ring.length;
      return Math.hypot(cx, cy) < 100;
    }).length;
    // metres east / north of the pin → SVG (y down)
    const plot = s.corners.map((p) => toXY(at, p)).map((p) => ({ X: p.x, Y: -p.y }));
    return { within, plot };
  }, [sample, s]);
  const air = s ? nearestAerodrome(s.pin) : null;
  const airAng = s && air ? Math.atan2((air.at.lng - s.pin.lng) * Math.cos((s.pin.lat * Math.PI) / 180), air.at.lat - s.pin.lat) : 0;
  const pts = (a: { X: number; Y: number }[]) => a.map((p) => `${p.X.toFixed(2)},${p.Y.toFixed(2)}`).join(" ");
  const k = Math.min(1, t * 1.6);
  const ringK = (r: number) => Math.max(0, Math.min(1, 0.45 + t * 4 - r / 200));
  const c = data ? { X: data.plot.reduce((a, p) => a + p.X, 0) / 4, Y: data.plot.reduce((a, p) => a + p.Y, 0) / 4 } : { X: 0, Y: 0 };
  const airIn = { X: Math.sin(airAng) * 100, Y: -Math.cos(airAng) * 100 };
  const airOut = { X: Math.sin(airAng) * 110, Y: -Math.cos(airAng) * 110 };
  const photo = (
    <div className="absolute inset-0 overflow-hidden">
      <div className="absolute inset-0 will-change-transform" style={{ transform: `scale(${1.22 - 0.22 * k})`, transformOrigin: "50% 50%" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/media/real/indore-site.jpg"
          srcSet="/media/real/indore-site-sm.jpg 800w, /media/real/indore-site.jpg 1600w"
          sizes="(min-width: 768px) 60vw, 100vw"
          alt="Satellite view of the plot's street in Vijay Nagar, Indore, sharpened with AI"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <svg viewBox="-115 -115 230 230" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
          {data && (
            <>
              <defs>
                <radialGradient id="sr-dim">
                  <stop offset=".78" stopColor="rgba(10,7,4,0)" />
                  <stop offset="1" stopColor="rgba(10,7,4,.55)" />
                </radialGradient>
              </defs>
              <circle r="160" fill="url(#sr-dim)" />
              {[100, 50, 25].map((r) => (
                <circle key={`s${r}`} r={r} fill="none" stroke="#000" strokeOpacity={0.35 * ringK(r)} strokeWidth={r === 100 ? 2 : 1.4} />
              ))}
              {[100, 50, 25].map((r) => (
                <circle key={r} r={r} fill="none" stroke="#fff" strokeOpacity={(r === 100 ? 0.95 : 0.6) * ringK(r)} strokeWidth={r === 100 ? 1 : 0.6} strokeDasharray={r === 100 ? "3 2" : "1.6 1.6"} />
              ))}
              <circle cx={c.X} cy={c.Y} r={6 + ((t * 40) % 10)} fill="none" stroke={ACC} strokeOpacity={1 - ((t * 40) % 10) / 10} strokeWidth=".7" />
              <polygon points={pts(data.plot)} fill={ACC} fillOpacity={0.35 + 0.15 * Math.sin(t * 9)} stroke="#ffb08a" strokeWidth=".6" strokeLinejoin="round" />
              <g fontFamily="ui-monospace, monospace" fontSize="4.6" fill="#fff" style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,.55)" strokeWidth=".9">
                <text x={72} y={-74} opacity={ringK(100)}>100 m</text>
                <text x={36} y={-38} opacity={ringK(50) * 0.8}>50 m</text>
                <line x1={c.X + 4} y1={c.Y - 4} x2={c.X + 16} y2={c.Y - 16} stroke="#fff" strokeWidth=".45" />
                <text x={c.X + 17} y={c.Y - 18} fontWeight="700">your plot</text>
                <text x={c.X + 17} y={c.Y - 12.5} fill="#ffd9c6">
                  {s?.proposal.plotWidthM.toFixed(1)} × {s?.proposal.plotDepthM.toFixed(1)} m
                </text>
                <line x1={airIn.X} y1={airIn.Y} x2={airOut.X} y2={airOut.Y} stroke="#7fb2ff" strokeWidth=".8" />
                <circle cx={airOut.X} cy={airOut.Y} r="1.4" fill="#7fb2ff" stroke="none" />
                <text x={airOut.X + (airOut.X < 0 ? 3 : -3)} y={airOut.Y + (airOut.Y < 0 ? 7 : -3)} textAnchor={airOut.X < 0 ? "start" : "end"} fill="#cfe1ff" fontWeight="700">
                  {air?.code ?? "IDR"} {air ? `${air.km.toFixed(1)} km` : ""} →
                </text>
              </g>
            </>
          )}
        </svg>
      </div>
    </div>
  );
  return (
    <div className="absolute inset-0 bg-[#120c08]">
      {narrow ? (
        <>
          <div className="absolute inset-x-0 top-0 h-[60%]">{photo}</div>
          <div className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-[#140d07] px-4 pb-3 pt-3 text-white">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-[#ff8a5c]">Read from the map</p>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {[
                [String(data?.within ?? "…"), "buildings in 100 m"],
                [`${s?.proposal.roadWidthM.toFixed(1) ?? "…"} m`, "road in front"],
                [air ? `${air.km.toFixed(1)} km` : "…", `to ${air?.code ?? "IDR"} airport`],
              ].map(([a, b]) => (
                <div key={b}>
                  <p className="font-serif text-[22px] leading-none">{a}</p>
                  <p className="mt-0.5 text-[10.5px] leading-tight text-white/65">{b}</p>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11.5px] font-semibold leading-snug">
              <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-[#6fd3a2]">Rules allow · </span>
              {d ? `${d.feas.envelope.maxHeightM} m high · front ${d.feas.envelope.front} m · rear ${d.feas.envelope.rear} m open` : "…"}
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="absolute inset-y-0 right-0 w-[70%]">{photo}</div>
          <div className="pointer-events-none absolute inset-y-0 left-[29%] w-[24%] bg-gradient-to-r from-[#120c08] via-[#120c08]/70 to-transparent" />
          <div className="absolute left-6 top-6 w-[30%] space-y-2.5 text-white xl:space-y-3.5">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#ff8a5c]">Read from the map</p>
            {[
              [String(data?.within ?? "…"), "buildings within 100 m"],
              [`${s?.proposal.roadWidthM.toFixed(1) ?? "…"} m`, `road in front · ${s?.road?.name ?? "residential lane"}`],
              [air ? `${air.km.toFixed(1)} km` : "…", `to ${air?.code ?? "IDR"} airport · height zone, NOCAS`],
            ].map(([a, b], j) => (
              <motion.div key={b} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + j * 0.12 }}>
                <p className="font-serif text-[24px] leading-none xl:text-[30px]">{a}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-white/65 xl:text-[12px]">{b}</p>
              </motion.div>
            ))}
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="border-t border-white/15 pt-3">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-[#6fd3a2]">So the rules allow</p>
              <p className="mt-1 text-[13px] font-semibold leading-snug">
                {d ? `${d.feas.envelope.maxHeightM} m high · front ${d.feas.envelope.front} m · rear ${d.feas.envelope.rear} m open` : "…"}
              </p>
            </motion.div>
          </div>
          <p className="absolute bottom-3 right-5 font-mono text-[10px] text-white/70">© Esri, Vantor · AI-sharpened</p>
        </>
      )}
    </div>
  );
}

/** Plan with AI: the brief in plain words, the planner's work, and the layout it chose. */
function PlanAI({ sample, t }: { sample: Sample | null; t: number }) {
  const d = sample?.d;
  const steps = ["Read the plot: 7.6 × 18.3 m, MP Bhumi Vikas Rules", "Drafted 3 layouts that keep every open space", "Chose B: most daylight, every room above minimum", "Your architect's PDF? Gemini reads it into rooms"];
  const n = Math.min(steps.length, Math.floor(t * 6) + 1);
  return (
    <div className="paper-grid absolute inset-0 grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[1fr_1.05fr] md:grid-rows-[minmax(0,1fr)]">
      {/* one connected thread: the family's brief, Prach's reply, then the plan it hands over */}
      <div className="relative flex flex-col justify-center p-4 pb-0 md:p-7">
        <div className="relative pl-9">
          <span className="absolute bottom-3 left-[13px] top-3 w-px bg-gradient-to-b from-[#1f160e]/25 via-[#e8501e]/50 to-[#e8501e]" />
          {/* the family */}
          <div className="relative">
            <span className="absolute -left-9 top-0 grid h-7 w-7 place-items-center rounded-full bg-[#1f160e] text-[11px] font-semibold text-white ring-4 ring-[#f6f1e8]">SV</span>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6e5c4a]">The Verma family</p>
            <p className="mt-1 max-w-[340px] rounded-2xl rounded-tl-md bg-[#1f160e] px-3.5 py-2.5 text-[12.5px] leading-snug text-white shadow-lg md:text-[13.5px]">Parents on the ground floor, our family above. 2BHK each, a pooja corner, one car.</p>
          </div>
          {/* Prach */}
          <div className="relative mt-4 md:mt-5">
            <span className="absolute -left-9 top-0 grid h-7 w-7 place-items-center rounded-full text-white ring-4 ring-[#f6f1e8]" style={{ background: `linear-gradient(135deg, ${ACC}, #ffb020)` }}>
              <Sparkles size={13} />
            </span>
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--p-accent)]">Prach planner · rule-aware</p>
            <ol className="mt-1.5 max-w-[360px] space-y-1 rounded-2xl rounded-tl-md bg-white/85 px-3.5 py-2.5 shadow-[0_14px_30px_-18px_rgba(60,40,20,.5)] ring-1 ring-black/5 md:space-y-1.5">
              {steps.slice(0, n).map((x, j) => (
                <motion.li key={x} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-2 text-[12px] leading-snug text-[#2a1d12] md:text-[13px]">
                  <span className="mt-[5px] h-2 w-2 shrink-0 rounded-full" style={{ background: j === n - 1 && n < steps.length ? "#ffb020" : "#23875c" }} />
                  {x}
                </motion.li>
              ))}
            </ol>
          </div>
          {/* hand-off to the plan */}
          <div className="relative mt-3 hidden items-center gap-2 md:flex">
            <span className="absolute -left-[27px] top-1/2 h-2 w-2 -translate-y-1/2 rounded-full" style={{ background: ACC }} />
            <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-[#3d2e21]">Hands over Option B</span>
            <span className="h-px flex-1 bg-gradient-to-r from-[#e8501e] to-transparent" />
            <ArrowRight size={14} className="text-[var(--p-accent)]" />
          </div>
        </div>
      </div>
      <div className="relative min-h-0 overflow-hidden p-3 pt-10 md:p-4 md:pt-12">
        {d ? (
          <div className="plan-reveal h-full w-full">
            <FloorSvg plan={d.plan} floor={d.plan.floors.find((f) => f.use === "home") ?? d.plan.floors[0]} className="h-full w-full" />
          </div>
        ) : null}
        <span className="absolute right-3 top-3 rounded-full bg-[#1f160e] px-3 py-1 font-mono text-[10.5px] text-white md:right-4 md:top-4 md:text-[11px]">Option B · 2BHK · G+1</span>
      </div>
    </div>
  );
}

/** Rules on the house: callouts with leaders to the left and right of the plan, no tiles. */
function RuleScene({ sample }: { sample: Sample | null }) {
  const narrow = useNarrow();
  const d = sample?.d;
  const SHORT: Record<string, string> = { coverage: "Ground coverage", fsi: "Floor area ratio", aai: "Airport height", height: "Building height", front: "Front open space", rear: "Rear open space" };
  const cut = (x: string) => x.replace(/ \(.*\)$/, "").replace(/;.*$/, "").replace(/ normally permissible| base$/g, "").trim();
  // positions on the roof-off plate (fractions of the image), and which side the label goes
  const at: Record<string, [number, number, "l" | "r"]> = {
    rear: [0.5, 0.05, "l"],
    aai: [0.41, 0.2, "l"],
    fsi: [0.52, 0.47, "l"],
    coverage: [0.56, 0.7, "r"],
    height: [0.6, 0.2, "r"],
    front: [0.5, 0.9, "r"],
  };
  const checks = d ? ["rear", "aai", "fsi", "height", "coverage", "front"].map((id) => d.feas.checks.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c) : [];
  // plate is 4:3 fitted to height inside a 16:10 stage → it spans 8.33 %…91.67 % across
  const X = (fx: number) => 8.333 + fx * 83.333;
  const counts = d ? (["pass", "fail", "review"] as const).map((k) => d.feas.checks.filter((c) => c.status === k).length) : [0, 0, 0];
  const col = (st: string) => (st === "fail" ? "#d63c52" : st === "pass" ? "#23875c" : "#c07f0c");
  const rowsL = checks.filter((c) => at[c.id]?.[2] === "l");
  const rowsR = checks.filter((c) => at[c.id]?.[2] === "r");
  const labelY = (k: number, n: number) => 18 + (k * 64) / Math.max(1, n - 1 || 1);
  if (narrow) {
    // phone: numbered dots on the plate, the readings listed underneath
    return (
      <div className="absolute inset-0 flex flex-col bg-[#f4efe6]">
        <div className="relative min-h-0 flex-1">
          <div className="relative mx-auto aspect-[4/3] h-full max-w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/media/reel/indore-3d-top.jpg" alt="" className="absolute inset-0 h-full w-full object-contain" draggable={false} />
            {checks.map((c, j) => (
              <span key={c.id} className="rule-row absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full font-mono text-[10px] font-bold text-white ring-2 ring-white" style={{ left: `${at[c.id][0] * 100}%`, top: `${at[c.id][1] * 100}%`, background: col(c.status), animationDelay: `${0.1 + j * 0.08}s` }}>
                {j + 1}
              </span>
            ))}
          </div>
        </div>
        <ol className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-[#1f160e]/10 px-3 py-2.5">
          {checks.map((c, j) => (
            <li key={c.id} className="rule-row flex items-start gap-1.5" style={{ animationDelay: `${0.2 + j * 0.08}s` }}>
              <span className="mt-[1px] grid h-4 w-4 shrink-0 place-items-center rounded-full font-mono text-[9px] font-bold text-white" style={{ background: col(c.status) }}>
                {j + 1}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-semibold text-[#140d07]">{SHORT[c.id] ?? c.title}</span>
                <span className="block truncate font-mono text-[9.5px]" style={{ color: col(c.status) }}>
                  {c.status === "pass" ? "pass" : c.status === "fail" ? "fail" : "confirm"} · {c.id === "aai" ? "NOCAS" : cut(c.proposed)}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="bg-[#1f160e] px-3 py-1.5 text-center font-mono text-[10px] text-white">
          <span className="text-[#7fd3a8]">{counts[0]} pass</span> · <span className="text-[#ff8a8a]">{counts[1]} fail</span> · <span className="text-[#f3c46a]">{counts[2]} confirm</span> <span className="opacity-60">· MP rules 2012</span>
        </p>
      </div>
    );
  }
  return (
    <>
      <Img src="/media/reel/indore-3d-top.jpg" fit="height" className="brightness-[.98]" />
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(244,239,230,.92)_0%,rgba(244,239,230,0)_30%,rgba(244,239,230,0)_70%,rgba(244,239,230,.92)_100%)]" />
      <svg viewBox="0 0 100 62.5" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
        {[...rowsL.map((c, k) => ({ c, side: "l" as const, k, n: rowsL.length })), ...rowsR.map((c, k) => ({ c, side: "r" as const, k, n: rowsR.length }))].map(({ c, side, k, n }, j) => {
          const [fx, fy] = at[c.id];
          const x = X(fx), y = fy * 62.5;
          const ly = (labelY(k, n) / 100) * 62.5;
          const lx = side === "l" ? 27 : 73;
          return (
            <g key={c.id} className="rule-row" style={{ animationDelay: `${0.15 + j * 0.1}s` }}>
              <polyline points={`${x},${y} ${side === "l" ? lx + 3 : lx - 3},${ly} ${lx},${ly}`} fill="none" stroke={col(c.status)} strokeWidth="0.22" vectorEffect="non-scaling-stroke" />
              <circle cx={x} cy={y} r="0.8" fill={col(c.status)} stroke="#fff" strokeWidth="0.3" />
            </g>
          );
        })}
      </svg>
      {[...rowsL.map((c, k) => ({ c, side: "l" as const, k, n: rowsL.length })), ...rowsR.map((c, k) => ({ c, side: "r" as const, k, n: rowsR.length }))].map(({ c, side, k, n }, j) => (
        <div key={c.id} className={`rule-row absolute w-[25%] ${side === "l" ? "left-[2%] text-right" : "right-[2%] text-left"}`} style={{ top: `${labelY(k, n)}%`, transform: "translateY(-50%)", animationDelay: `${0.2 + j * 0.1}s` }}>
          <p className="text-[12.5px] font-semibold leading-tight text-[#140d07]">
            <span className="mr-1 font-mono text-[10px] font-bold uppercase" style={{ color: col(c.status) }}>
              {c.status === "pass" ? "✓ pass" : c.status === "fail" ? "✕ fail" : "! confirm"}
            </span>
            {SHORT[c.id] ?? c.title}
          </p>
          <p className="font-mono text-[10.5px] text-[#5b4a3a]">{c.id === "aai" ? "confirm on NOCAS" : `${cut(c.proposed)} · ${cut(c.required)}`}</p>
        </div>
      ))}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#1f160e] px-4 py-1.5 font-mono text-[11px] text-white">
        <span className="text-[#7fd3a8]">{counts[0]} pass</span>
        <span className="text-[#ff8a8a]">{counts[1]} fail</span>
        <span className="text-[#f3c46a]">{counts[2]} confirm</span>
        <span className="opacity-60">· MP Bhumi Vikas Rules 2012</span>
      </div>
    </>
  );
}

function Approval() {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL("https://prach-swart.vercel.app/inspect?demo=1", { margin: 1, width: 240, color: { dark: "#1b1a17", light: "#fbf8f2" } })
      .then(setQr)
      .catch(() => {});
  }, []);
  return (
    <div className="absolute inset-0 grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 bg-[#f3ede3] p-3 md:grid-cols-2 md:grid-rows-1 md:p-6">
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/5">
        <div className="bg-[var(--p-ink)] px-4 py-3 text-[#fbf8f2]">
          <p className="text-[10px] uppercase tracking-[.14em] opacity-70">Indore Municipal Corporation · ABPAS</p>
          <p className="font-mono text-[15px]">PERMIT/IMC/2026/4471</p>
        </div>
        <div className="space-y-1 px-4 py-3 text-[12px]">
          <p>G+1 · 6.45 m · 2 units · Scheme 54, Vijay Nagar</p>
          <p className="text-[var(--p-muted)]">Front 3.0 · rear 1.5 m open · party walls both sides</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR to the as-built walk-around" className="mt-2 h-16 w-16 rounded-lg md:h-24 md:w-24" />}
        </div>
        <div className="stamp absolute bottom-3 right-3 flex items-center gap-1.5 rounded-xl border-[3px] border-[var(--p-pass)] px-2.5 py-1 font-mono text-[13px] md:bottom-5 md:right-4 md:px-3 md:py-1.5 md:text-[15px] font-bold uppercase tracking-wider text-[var(--p-pass)]">
          <BadgeCheck size={16} /> Approved
        </div>
      </div>
      <div className="relative overflow-hidden rounded-2xl shadow-xl ring-1 ring-black/5">
        <video src="/media/asbuilt/morph.mp4" className="absolute inset-0 h-full w-full object-cover" autoPlay muted loop playsInline />
        <Read dark className="bottom-3 left-3">After the permit: the as-built check</Read>
      </div>
    </div>
  );
}
