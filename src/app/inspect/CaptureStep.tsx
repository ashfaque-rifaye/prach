"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { Camera, Fingerprint, Loader2, MapPin, RotateCcw } from "lucide-react";
import { Glass, Ring } from "@/components/ui";
import { SLOTS } from "@/lib/demo";
import { compressImage, getPosition, sha256 } from "@/lib/evidence";
import type { CaptureSlot, Photo } from "@/lib/types";

/** Orbit of six capture points around the building, filled as photos arrive. */
function Orbit({ photos, active, onPick }: { photos: Photo[]; active: CaptureSlot; onPick: (s: CaptureSlot) => void }) {
  const R = 112;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[300px]">
      <svg viewBox="0 0 300 300" className="absolute inset-0 h-full w-full">
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="rgba(140,108,255,.45)" />
            <stop offset="1" stopColor="rgba(140,108,255,0)" />
          </radialGradient>
        </defs>
        <circle cx="150" cy="150" r="140" fill="url(#core)" />
        <circle cx="150" cy="150" r={R} fill="none" stroke="rgba(255,255,255,.12)" strokeDasharray="3 6" />
        <motion.circle
          cx="150"
          cy="150"
          r={R}
          fill="none"
          stroke="url(#orbitGrad)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={2 * Math.PI * R}
          animate={{ strokeDashoffset: 2 * Math.PI * R * (1 - photos.length / SLOTS.length) }}
          transition={{ type: "spring", stiffness: 60, damping: 16 }}
          transform="rotate(-90 150 150)"
        />
        <linearGradient id="orbitGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb46b" />
          <stop offset=".5" stopColor="#ff6a8c" />
          <stop offset="1" stopColor="#45e0ea" />
        </linearGradient>
        {/* isometric house */}
        <g transform="translate(150 158)">
          <path d="M-38 -6 L0 -26 L38 -6 L38 34 L0 54 L-38 34 Z" fill="rgba(255,255,255,.08)" stroke="rgba(255,255,255,.4)" />
          <path d="M-38 -6 L0 14 L38 -6 M0 14 L0 54" fill="none" stroke="rgba(255,255,255,.3)" />
          <path d="M-38 -6 L0 -46 L38 -6" fill="none" stroke="rgba(255,255,255,.5)" />
          {[0, 1, 2].map((i) => (
            <path key={i} d={`M-38 ${4 + i * 13} L0 ${24 + i * 13} L38 ${4 + i * 13}`} fill="none" stroke="rgba(255,255,255,.12)" />
          ))}
        </g>
      </svg>
      {SLOTS.map((s, i) => {
        const a = (i / SLOTS.length) * Math.PI * 2 - Math.PI / 2;
        const x = 50 + (Math.cos(a) * R * 100) / 300;
        const y = 50 + (Math.sin(a) * R * 100) / 300;
        const p = photos.find((ph) => ph.slot === s.slot);
        const on = active === s.slot;
        return (
          <button
            key={s.slot}
            type="button"
            onClick={() => onPick(s.slot)}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${x}%`, top: `${y}%` }}
            aria-label={s.label}
          >
            <motion.span
              animate={{ scale: on ? 1.15 : 1 }}
              className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-2xl ring-2"
              style={{
                background: p ? "transparent" : "rgba(255,255,255,.07)",
                boxShadow: on ? "0 0 0 4px rgba(140,108,255,.25), 0 8px 24px -6px rgba(140,108,255,.8)" : "none",
                ["--tw-ring-color" as string]: p ? "var(--mint)" : on ? "var(--violet)" : "rgba(255,255,255,.15)",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p ? <img src={p.dataUrl} alt="" className="h-full w-full object-cover" /> : <Camera size={16} className={on ? "text-ink" : "text-faint"} />}
            </motion.span>
          </button>
        );
      })}
    </div>
  );
}

export function CaptureStep({ photos, onChange, demo }: { photos: Photo[]; onChange: (p: Photo[]) => void; demo: boolean }) {
  const [active, setActive] = useState<CaptureSlot>(SLOTS.find((s) => !photos.some((p) => p.slot === s.slot))?.slot ?? "front");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const slotMeta = SLOTS.find((s) => s.slot === active)!;
  const current = photos.find((p) => p.slot === active);

  async function onFile(file: File) {
    setBusy(true);
    try {
      const [dataUrl, pos] = await Promise.all([compressImage(file), getPosition()]);
      const photo: Photo = {
        id: `${active}-${Date.now().toString(36)}`,
        slot: active,
        dataUrl,
        sha256: await sha256(dataUrl),
        capturedAt: new Date().toISOString(),
        lat: pos?.coords.latitude,
        lng: pos?.coords.longitude,
        accuracyM: pos ? Math.round(pos.coords.accuracy) : undefined,
      };
      const next = [...photos.filter((p) => p.slot !== active), photo];
      onChange(next);
      const nextSlot = SLOTS.find((s) => !next.some((p) => p.slot === s.slot));
      if (nextSlot) setActive(nextSlot.slot);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
      <Glass className="p-5 sm:p-7">
        <p className="eyebrow">Step 2</p>
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">Walk around the building</h2>
        <p className="mt-1 text-sm text-muted">Six points. At least two to continue; all six gives the models more to agree on.</p>
        <div className="mt-4">
          <Orbit photos={photos} active={active} onPick={setActive} />
        </div>
        <div className="mt-2 flex items-center justify-center gap-3">
          <Ring value={photos.length / SLOTS.length} size={44} stroke={5} tone="mint" label={<span className="num text-[11px] font-semibold">{photos.length}</span>} />
          <p className="text-sm text-muted">
            <span className="num text-ink">{photos.length}</span> of {SLOTS.length} captured
          </p>
        </div>
      </Glass>

      <Glass className="overflow-hidden p-0">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/30">
          <AnimatePresence mode="wait">
            {current ? (
              <motion.img
                key={current.id}
                src={current.dataUrl}
                alt={slotMeta.label}
                className="absolute inset-0 h-full w-full object-cover"
                initial={{ opacity: 0, scale: 1.04 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
              />
            ) : (
              <motion.div key={`empty-${active}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
                {/* viewfinder corners */}
                {["left-5 top-5 border-l-2 border-t-2", "right-5 top-5 border-r-2 border-t-2", "left-5 bottom-5 border-l-2 border-b-2", "right-5 bottom-5 border-r-2 border-b-2"].map((c) => (
                  <span key={c} className={`absolute h-8 w-8 rounded-[6px] border-white/40 ${c}`} />
                ))}
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10">
                  <Camera size={24} />
                </div>
                <p className="max-w-[30ch] text-sm text-muted">{slotMeta.hint}</p>
              </motion.div>
            )}
          </AnimatePresence>
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm">
              <Loader2 className="animate-spin" />
            </div>
          )}
          <div className="absolute left-4 top-4 rounded-full bg-black/45 px-3 py-1 text-xs font-medium backdrop-blur-md">{slotMeta.label}</div>
        </div>
        <div className="space-y-4 p-5">
          {current ? (
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <div className="flex items-center gap-2 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
                <Fingerprint size={15} className="shrink-0 text-violet" />
                <span className="truncate font-mono text-muted">{current.sha256.slice(0, 16)}…</span>
              </div>
              <div className="flex items-center gap-2 rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/[0.06]">
                <MapPin size={15} className="shrink-0 text-cyan" />
                <span className="truncate font-mono text-muted">{current.lat ? `${current.lat.toFixed(5)}, ${current.lng?.toFixed(5)} ±${current.accuracyM}m` : "No GPS"}</span>
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-muted">{slotMeta.hint}</p>
          )}
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onFile(f);
              e.target.value = "";
            }}
          />
          <div className="flex gap-2">
            <button type="button" className={current ? "btn-ghost flex-1" : "btn-primary flex-1"} onClick={() => input.current?.click()} disabled={busy}>
              {current ? <RotateCcw size={17} /> : <Camera size={18} />}
              {current ? "Retake" : `Capture ${slotMeta.label.toLowerCase()}`}
            </button>
          </div>
          {demo && <p className="text-[11.5px] text-amber/90">Demo photos are drawn illustrations, not real photographs.</p>}
        </div>
      </Glass>
    </div>
  );
}
