"use client";

import { motion } from "motion/react";
import { Ruler } from "lucide-react";
import { Glass } from "@/components/ui";
import { PACKS } from "@/lib/rules/packs";
import type { FieldMeasurements } from "@/lib/observe";
import type { Permit } from "@/lib/types";

type K = "front" | "rear" | "side1" | "side2";

export function MeasureStep({ permit, value, onChange }: { permit: Permit; value: FieldMeasurements; onChange: (m: FieldMeasurements) => void }) {
  const pack = PACKS[permit.jurisdiction];
  const sides = pack.sideSetbacksM(permit.plotWidthM, permit.sanctionedHeightM);
  const req: Record<K, number> = {
    front: Math.max(permit.setbacks.front, pack.status === "ready" ? pack.frontSetbackM(permit.areaClass, permit.roadWidthM) : 0),
    rear: Math.max(permit.setbacks.rear, pack.status === "ready" ? pack.rearSetbackM(permit.sanctionedHeightM) : 0),
    side1: Math.max(permit.setbacks.side1, sides?.[0] ?? 0),
    side2: Math.max(permit.setbacks.side2, sides?.[1] ?? 0),
  };
  const short = (k: K) => value[k] !== null && (value[k] as number) < req[k];
  const set = (k: keyof FieldMeasurements, v: string) => onChange({ ...value, [k]: v === "" ? null : parseFloat(v) });

  // Plan view geometry (px)
  const W = 260, H = 300, PAD = 20;
  const s = (m: number | null) => Math.max(6, Math.min(70, ((m ?? 0) / 4) * 70));
  const f = s(value.front), r = s(value.rear), l = s(value.side1), g = s(value.side2);

  const field = (k: K, label: string) => (
    <label key={k} className="block">
      <span className="label flex items-center justify-between">
        {label}
        <span className="num font-mono text-[10.5px] text-faint">need ≥ {req[k]} m</span>
      </span>
      <div className="relative">
        <input
          className="field num pr-10"
          style={short(k) ? { borderColor: "rgba(255,92,132,.7)", boxShadow: "0 0 0 4px rgba(255,92,132,.15)" } : undefined}
          type="number"
          inputMode="decimal"
          step={0.05}
          placeholder="—"
          value={value[k] ?? ""}
          onChange={(e) => set(k, e.target.value)}
        />
        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-faint">m</span>
      </div>
    </label>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.1fr]">
      <Glass className="p-5 sm:p-7">
        <p className="eyebrow">Step 3</p>
        <h2 className="mt-1.5 text-2xl font-semibold tracking-tight">Tape the open spaces</h2>
        <p className="mt-1 text-sm text-muted">
          Phones estimate distance poorly, so setbacks are measured with a tape and typed in. Leave a field blank and that check goes to a person instead.
        </p>
        <div className="mt-6 grid grid-cols-2 gap-4">
          {field("front", "Front")}
          {field("rear", "Rear")}
          {field("side1", "Side (left)")}
          {field("side2", "Side (right)")}
        </div>
        <div className="mt-5 h-px bg-white/10" />
        <label className="mt-5 block">
          <span className="label flex items-center gap-1.5">
            <Ruler size={13} /> Building height, if measured with a laser (optional)
          </span>
          <div className="relative">
            <input className="field num pr-10" type="number" inputMode="decimal" step={0.05} placeholder="Otherwise estimated from agreed floor count" value={value.heightM ?? ""} onChange={(e) => set("heightM", e.target.value)} />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs text-faint">m</span>
          </div>
        </label>
      </Glass>

      <Glass className="flex items-center justify-center p-5">
        <svg viewBox={`0 0 ${W + PAD * 2} ${H + PAD * 2 + 30}`} className="w-full max-w-[360px]">
          <defs>
            <linearGradient id="fp" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="rgba(140,108,255,.35)" />
              <stop offset="1" stopColor="rgba(69,224,234,.18)" />
            </linearGradient>
          </defs>
          {/* road */}
          <rect x={0} y={H + PAD + 6} width={W + PAD * 2} height={24} rx={6} fill="rgba(255,255,255,.05)" />
          <text x={(W + PAD * 2) / 2} y={H + PAD + 22} fontSize="10" textAnchor="middle" fill="var(--faint)" fontFamily="var(--font-geist-mono)">
            ROAD · {permit.roadWidthM} m
          </text>
          {/* plot */}
          <rect x={PAD} y={PAD} width={W} height={H} rx={10} fill="rgba(255,255,255,.025)" stroke="rgba(255,255,255,.35)" strokeDasharray="5 5" />
          {/* footprint */}
          <motion.rect
            animate={{ x: PAD + l, y: PAD + r, width: W - l - g, height: H - f - r }}
            transition={{ type: "spring", stiffness: 120, damping: 18 }}
            rx={8}
            fill="url(#fp)"
            stroke="rgba(255,255,255,.55)"
          />
          <text x={PAD + W / 2} y={PAD + H / 2} fontSize="11" textAnchor="middle" fill="var(--muted)" fontFamily="var(--font-geist-mono)">
            BUILDING
          </text>
          {/* dimension labels */}
          {(
            [
              ["front", PAD + W / 2, PAD + H - f / 2 + 4],
              ["rear", PAD + W / 2, PAD + r / 2 + 4],
              ["side1", PAD + l / 2, PAD + H / 2 + 22],
              ["side2", PAD + W - g / 2, PAD + H / 2 + 22],
            ] as const
          ).map(([k, x, y]) => (
            <text key={k} x={x} y={y} fontSize="11" fontWeight="600" textAnchor="middle" fill={short(k) ? "var(--rose)" : value[k] === null ? "var(--faint)" : "var(--mint)"} fontFamily="var(--font-geist-mono)">
              {value[k] === null ? "?" : `${value[k]}`}
            </text>
          ))}
        </svg>
      </Glass>
    </div>
  );
}
