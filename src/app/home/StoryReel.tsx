"use client";

import { Icon3D } from "@/components/Icon3D";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { ArrowRight, BadgeCheck, Check, CircleAlert, MapPin, TriangleAlert } from "lucide-react";
import { FloorSvg } from "../project/PlanSheet";
import type { Sample } from "./useSample";

/**
 * The reel: one pinned glass stage that changes scene as you scroll — the
 * whole journey from address to permit, using the project's real numbers and
 * its AI renders.
 */

const SCENES = [
  { n: "01", title: "Pin the address", body: "Type the client's address or tap the satellite map. No globe — straight to the plot.", step: "pin" },
  { n: "02", title: "Frame the plot", body: "Drag four corners onto the boundary stones. Sides and area update live; the customer confirms.", step: "frame" },
  { n: "03", title: "Read 100 m around", body: "Streets and widths, neighbours, parks, the airport and the coast — and exactly how much the rules let you build.", step: "site" },
  { n: "04", title: "Plan the building", body: "Floor plans that fit the plot and the rules. Drag walls in place, or bring your architect's PDF or CAD.", step: "plan" },
  { n: "05", title: "3D render → photoreal", body: "The roof-off model on its street, then the same frame as a photograph. Walk in, play the build, export to Autodesk.", step: "3d" },
  { n: "06", title: "Check every rule", body: "Pass, fail or confirm — each one pinned on the model with the clause and a one-click fix.", step: "rules" },
  { n: "07", title: "File, track, approve", body: "The right office and route, its form, documents and fees. The officer reviews live; the permit carries a QR.", step: "approval" },
] as const;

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
  const S = SCENES[i];
  return (
    <section id="story" ref={wrap} className="relative" style={{ height: `${SCENES.length * 90 + 60}vh` }}>
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center px-4 py-20 md:px-10">
        <div className="mx-auto grid w-full max-w-[1240px] items-center gap-6 md:grid-cols-[140px_1fr_320px]">
          {/* numbers */}
          <ol className="hidden space-y-1 md:block">
            {SCENES.map((x, k) => (
              <li key={x.n} className={`font-serif leading-none transition-all duration-500 ${k === i ? "text-[64px] text-[var(--p-accent)]" : "text-[22px] text-[var(--p-faint)]"}`}>
                {x.n}
              </li>
            ))}
          </ol>

          {/* stage */}
          <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[30px] bg-[#e9e2d6] shadow-[0_40px_120px_-40px_rgba(60,40,20,.55)] ring-1 ring-black/5">
            <AnimatePresence mode="sync">
              <motion.div key={i} className="absolute inset-0" initial={{ opacity: 0, scale: 1.04 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}>
                <Scene k={i} t={local} sample={sample} />
              </motion.div>
            </AnimatePresence>
            <div className="pointer-events-none absolute inset-0 rounded-[30px] ring-1 ring-inset ring-white/50" />
          </div>

          {/* caption */}
          <AnimatePresence mode="wait">
            <motion.div key={S.n} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.45 }} className="hero-glass rounded-3xl p-6">
              <div className="flex items-center gap-3">
                <Icon3D name={(["pin", "frame", "site", "plan", "twin", "rules", "submit"] as const)[Number(S.n) - 1]} size={52} className="-my-2 -ml-1" />
                <p className="font-mono text-[12px] text-[var(--p-accent)]">Step {S.n} of 07</p>
              </div>
              <h3 className="mt-1 font-serif text-[34px] leading-[1.02] tracking-[-0.01em]">{S.title}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-[var(--p-muted)]">{S.body}</p>
              <Link href={`/project?place=velachery&step=${S.step}`} className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--p-accent-2)]">
                Try this step <ArrowRight size={14} />
              </Link>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}

function Img({ src, className = "" }: { src: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={`absolute inset-0 h-full w-full object-cover ${className}`} draggable={false} />;
}

function Chip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`hero-glass absolute rounded-2xl px-3.5 py-2 text-[12.5px] font-semibold ${className}`}>{children}</div>;
}

function Scene({ k, t, sample }: { k: number; t: number; sample: Sample | null }) {
  const d = sample?.d;
  switch (k) {
    case 0:
      return (
        <>
          <Img src="/media/project/velachery-34.jpg" className="ken-burns" />
          <div className="absolute left-[47%] top-[44%]">
            <span className="pin-ripple absolute -left-6 -top-6 h-12 w-12 rounded-full bg-[var(--p-accent)]/40" />
            <MapPin size={44} className="pin-drop relative -left-[22px] -top-[44px] fill-[var(--p-accent)] text-white drop-shadow-xl" />
          </div>
          <Chip className="left-5 top-5 flex items-center gap-2">
            <MapPin size={14} className="text-[var(--p-accent)]" /> <span className="typing">Taramani Link Rd, Velachery, Chennai 600042</span>
          </Chip>
        </>
      );
    case 1: {
      const area = Math.round(2400 * Math.min(1, t * 1.6));
      return (
        <>
          <Img src="/media/reel/velachery-photo-top.jpg" />
          {/* frame measured on this exact image: compound walls at 37.5–63.1 % across, road edge at 97.5 % down */}
          <svg viewBox="0 0 100 56.25" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full">
            <rect x="37.5" y="0.6" width="25.6" height="54.25" fill="rgba(224,115,74,.16)" stroke="#ff8a5c" strokeWidth="0.45" className="draw-rect" />
            {[
              [37.5, 0.6],
              [63.1, 0.6],
              [63.1, 54.85],
              [37.5, 54.85],
            ].map(([x, y], j) => (
              <circle key={j} cx={x} cy={y} r="0.9" fill="#fff" stroke="#e0734a" strokeWidth="0.4" />
            ))}
          </svg>
          <Chip className="bottom-[5%] left-[44.5%]">9.10 m</Chip>
          <Chip className="left-[64.5%] top-[42%]">24.50 m</Chip>
          <Chip className="bottom-5 left-5 bg-[var(--p-ink)]/85 text-white">
            <span className="block font-mono text-[26px] leading-none">{area.toLocaleString("en-IN")}</span>
            <span className="text-[11px] opacity-70">sq ft · 1.00 ground · 5.51 cents</span>
          </Chip>
        </>
      );
    }
    case 2:
      return (
        <>
          {/* captured from the live twin: the green glass box is the real envelope on the real plot */}
          <Img src="/media/reel/velachery-site.jpg" className="ken-burns" />
          <Chip className="left-5 top-5">Road · 7.2 m</Chip>
          <Chip className="left-5 top-[68px]">105 buildings within 100 m</Chip>
          <Chip className="right-5 top-5">Airport 5.3 km · height check</Chip>
          <Chip className="bottom-5 right-5 bg-[#2f9e6f]/90 text-white">Allowed: 12 m · FSI 2.0 · 4,800 sq ft</Chip>
        </>
      );
    case 3:
      return (
        <div className="paper-grid absolute inset-0 flex items-center justify-center p-6">
          {d ? (
            <div className="plan-reveal h-full w-full">
              <FloorSvg plan={d.plan} floor={d.plan.floors.find((f) => f.use === "home") ?? d.plan.floors[0]} className="h-full w-full" />
            </div>
          ) : (
            <Img src="/media/plates/velachery-top.png" />
          )}
          <Chip className="right-5 top-5">2 BHK · G+1 · 2,536 sq ft</Chip>
        </div>
      );
    case 4: {
      const w = Math.min(100, Math.max(0, (t - 0.15) * 160));
      return (
        <>
          {/* the same frame twice: the twin's render, then Flow's photograph of exactly that render */}
          <Img src="/media/reel/velachery-3d-top.jpg" />
          <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${100 - w}%)` }}>
            <Img src="/media/reel/velachery-photo-top.jpg" />
          </div>
          <div className="absolute inset-y-0 w-[3px] bg-white shadow-[0_0_24px_rgba(255,255,255,.9)]" style={{ left: `${100 - w}%` }} />
          <Chip className="left-5 top-5">3D model</Chip>
          <Chip className="right-5 top-5">Photoreal · AI</Chip>
        </>
      );
    }
    case 5: {
      const items: [string, string, "pass" | "fail" | "review"][] = d
        ? [
            ["Height", `${d.feas.heightM} m / ${d.feas.envelope.maxHeightM} m`, "pass"],
            ["FSI", `${d.feas.fsi.toFixed(2)} / 2.00`, "pass"],
            ["Setbacks", "F 2.0 · R 7.0 · L 1.5 m", "pass"],
            ["Rooms", "every room ≥ 7.5 sq m", "pass"],
            ["Airport", "confirm on NOCAS", "review"],
          ]
        : [];
      return (
        <>
          <Img src="/media/plates/velachery-top.png" className="brightness-[.97]" />
          {[
            [48, 30, "pass"],
            [52, 60, "pass"],
            [44, 78, "review"],
            [58, 44, "pass"],
          ].map(([x, y, s], j) => (
            <span key={j} className={`pin-pop absolute grid h-7 w-7 place-items-center rounded-full border-2 border-white text-[12px] font-bold text-white shadow-lg ${s === "pass" ? "bg-[#2f9e6f]" : "bg-[#c98a17]"}`} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${j * 0.15}s` }}>
              {j + 1}
            </span>
          ))}
          <div className="hero-glass absolute right-4 top-4 w-[46%] rounded-2xl p-3.5 text-[12px]">
            <p className="mb-1.5 flex items-center justify-between font-semibold">
              Pre-check <span className="font-mono text-[var(--p-pass)]">88%</span>
            </p>
            {items.map(([a, b, s], j) => (
              <p key={a} className="rule-row flex items-center gap-2 py-0.5" style={{ animationDelay: `${0.2 + j * 0.12}s` }}>
                {s === "pass" ? <Check size={13} className="text-[var(--p-pass)]" /> : s === "fail" ? <CircleAlert size={13} className="text-[var(--p-fail)]" /> : <TriangleAlert size={13} className="text-[var(--p-review)]" />}
                <span className="font-medium">{a}</span>
                <span className="ml-auto font-mono text-[11px] text-[var(--p-muted)]">{b}</span>
              </p>
            ))}
          </div>
        </>
      );
    }
    default:
      return <Approval />;
  }
}

function Approval() {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL("https://prach-swart.vercel.app/inspect?demo=1", { margin: 1, width: 240, color: { dark: "#1b1a17", light: "#fbf8f2" } })
      .then(setQr)
      .catch(() => {});
  }, []);
  return (
    <div className="absolute inset-0 grid grid-cols-2 gap-3 bg-[#f3ede3] p-4 sm:p-6">
      <div className="relative overflow-hidden rounded-2xl bg-white shadow-xl ring-1 ring-black/5">
        <div className="bg-[var(--p-ink)] px-4 py-3 text-[#fbf8f2]">
          <p className="text-[10px] uppercase tracking-[.14em] opacity-70">GCC · self-certified permit</p>
          <p className="font-mono text-[15px]">PERMIT/GCC/842186</p>
        </div>
        <div className="space-y-1 px-4 py-3 text-[12px]">
          <p>G+1 · 6.45 m · 2,536 sq ft · 2 units</p>
          <p className="text-[var(--p-muted)]">Setbacks F 2.0 · R 7.0 · L 1.5 · R 0 m</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr && <img src={qr} alt="QR to the as-built walk-around" className="mt-2 h-24 w-24 rounded-lg" />}
        </div>
        <div className="stamp absolute bottom-5 right-4 flex items-center gap-1.5 rounded-xl border-[3px] border-[var(--p-pass)] px-3 py-1.5 font-mono text-[15px] font-bold uppercase tracking-wider text-[var(--p-pass)]">
          <BadgeCheck size={16} /> Approved
        </div>
      </div>
      <div className="relative overflow-hidden rounded-2xl shadow-xl ring-1 ring-black/5">
        <video src="/media/asbuilt/morph.mp4" className="absolute inset-0 h-full w-full object-cover" autoPlay muted loop playsInline />
        <Chip className="bottom-3 left-3 text-[11.5px]">After the permit: the as-built check</Chip>
      </div>
    </div>
  );
}
