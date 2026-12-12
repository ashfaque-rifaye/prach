"use client";

import { motion } from "motion/react";
import { Compass, X } from "lucide-react";
import type { Plan } from "@/lib/project/plan";
import { vastuRooms, ZONE_NAME } from "@/lib/project/vastu";

const FIT = { good: "#4f9a5b", ok: "#d9a23a", poor: "#d4583b", any: "#b9ad9c" } as const;
const ZONES = [
  ["NW", "Vayu", "Guests · toilet"],
  ["N", "Kubera", "Living · wealth"],
  ["NE", "Ishanya", "Pooja · water"],
  ["W", "Varuna", "Dining · study"],
  ["C", "Brahmasthan", "Keep open"],
  ["E", "Indra", "Entry · light"],
  ["SW", "Nairutya", "Master bedroom"],
  ["S", "Yama", "Storage · stair"],
  ["SE", "Agni", "Kitchen · fire"],
] as const;

/**
 * Vastu, drawn the way an architect explains it: the floor plan turned to true north on the
 * 3×3 Vastu grid, each room coloured by how well its zone suits its use. Vastu is a preference
 * the owner chooses, not a statutory rule.
 */
export function VastuCard({ plan, bearing, onClose, onFix }: { plan: Plan; bearing: number; onClose?: () => void; onFix?: () => void }) {
  const v = vastuRooms(plan, bearing);
  const B = (bearing + 180) % 360; // the compass bearing of "up" in plan coordinates
  const S = 300,
    pad = 22;
  const k = (S - pad * 2) / Math.hypot(plan.w, plan.d);
  const poor = v.rooms.filter((r) => r.fit === "poor");
  return (
    <motion.div data-coach="vastu-card" initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} className="w-[340px] overflow-hidden rounded-[22px] border border-white/70 bg-[#fbf8f2]/95 shadow-[0_24px_60px_-20px_rgba(40,25,10,.45)] backdrop-blur-xl">
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <Compass size={16} className="text-[#2a9d8f]" />
        <p className="text-[13px] font-semibold">Vastu check · turned to true north</p>
        {onClose && (
          <button onClick={onClose} className="ml-auto grid size-7 place-items-center rounded-full hover:bg-[var(--p-sunk)]" aria-label="Close the Vastu check">
            <X size={14} />
          </button>
        )}
      </div>
      <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-[300px]">
        {/* the Vastu Purusha grid, north up */}
        {ZONES.map(([z, deity, use], i) => {
          const cx = i % 3,
            cy = Math.floor(i / 3);
          const c = (S - pad * 2) / 3;
          return (
            <g key={z}>
              <rect x={pad + cx * c} y={pad + cy * c} width={c} height={c} fill={z === "C" ? "rgba(240,163,94,.10)" : i % 2 ? "rgba(42,157,143,.06)" : "rgba(42,157,143,.11)"} stroke="rgba(42,157,143,.35)" strokeWidth="0.8" />
              <text x={pad + cx * c + 5} y={pad + cy * c + 11} fontSize="8.5" fontWeight="700" fill="#2a9d8f">
                {z === "C" ? "" : z} {deity}
              </text>
              <text x={pad + cx * c + 5} y={pad + cy * c + c - 5} fontSize="7" fill="rgba(60,45,30,.55)">
                {use}
              </text>
            </g>
          );
        })}
        {/* the plan, rotated so its north matches the grid */}
        <g transform={`translate(${S / 2} ${S / 2}) rotate(${B}) scale(${k}) translate(${-plan.w / 2} ${plan.d / 2})`}>
          {v.rooms.map(({ room: r, fit }) => (
            <motion.rect key={r.id} x={r.x} y={-(r.y + r.d)} width={r.w} height={r.d} fill={FIT[fit]} fillOpacity={0.78} stroke="#fff" strokeWidth={0.12} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
          ))}
          <rect x={0} y={-plan.d} width={plan.w} height={plan.d} fill="none" stroke="#2a211b" strokeWidth={0.18} />
          {/* road side */}
          <line x1={0} y1={0.5} x2={plan.w} y2={0.5} stroke="#2a211b" strokeWidth={0.35} strokeDasharray="0.6 0.4" />
        </g>
        {v.rooms.map(({ room: r, label }) => {
          // label positions: rotate the room centre the same way
          const a = (B * Math.PI) / 180;
          const px = (r.x + r.w / 2 - plan.w / 2) * k,
            py = -(r.y + r.d / 2 - plan.d / 2) * k;
          const x = S / 2 + px * Math.cos(a) - py * Math.sin(a),
            y = S / 2 + px * Math.sin(a) + py * Math.cos(a);
          return r.w * r.d * k * k > 500 ? (
            <text key={r.id} x={x} y={y + 3} textAnchor="middle" fontSize="8" fontWeight="600" fill="#fff" style={{ paintOrder: "stroke" }} stroke="rgba(0,0,0,.35)" strokeWidth="2">
              {label.replace("Master bedroom", "Master")}
            </text>
          ) : null;
        })}
        <g transform={`translate(${S - 14} 14)`}>
          <circle r="10" fill="#2a211b" />
          <path d="M0 -7 L3 2 L0 0 L-3 2 Z" fill="#f0a35e" />
          <text y="8" textAnchor="middle" fontSize="5" fill="#fff" fontWeight="700">
            N
          </text>
        </g>
      </svg>
      <div className="px-4 pb-4">
        <div className="flex items-end gap-3">
          <p className="text-[30px] font-semibold leading-none tracking-tight">
            {v.score.toFixed(1)}
            <span className="text-[14px] font-normal text-[var(--p-muted)]">/10</span>
          </p>
          <div className="mb-0.5 flex gap-2 text-[10.5px] text-[var(--p-muted)]">
            {(["good", "ok", "poor"] as const).map((f) => (
              <span key={f} className="flex items-center gap-1">
                <span className="size-2 rounded-sm" style={{ background: FIT[f] }} />
                {f === "good" ? "ideal zone" : f === "ok" ? "acceptable" : "move it"}
              </span>
            ))}
          </div>
        </div>
        {poor.length > 0 ? (
          <ul className="mt-2 space-y-1 text-[11.5px] leading-snug">
            {poor.slice(0, 3).map((r) => (
              <li key={r.room.id}>
                <b className="font-semibold">{r.label}</b> is in the {ZONE_NAME[r.zone]}; best in the {r.ideal.map((z) => ZONE_NAME[z]).join(" or ")}.
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11.5px] text-[var(--p-muted)]">Every room sits in a zone that suits it.</p>
        )}
        {onFix && poor.length > 0 && (
          <button onClick={onFix} className="p-btn p-btn-primary mt-3 h-9 w-full justify-center text-[12.5px]">
            Re-plan it the Vastu way (AI)
          </button>
        )}
        <p className="mt-2 text-[10px] text-[var(--p-faint)]">Vastu is a tradition the owner may choose, not a building rule.</p>
      </div>
    </motion.div>
  );
}
