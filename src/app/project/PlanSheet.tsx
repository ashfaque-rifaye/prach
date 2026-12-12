"use client";

import type { ReactNode, Ref } from "react";
import type { Proposal } from "@/lib/site/feasibility";
import { SQFT_PER_M2 } from "@/lib/site/geo";
import type { Floor, Plan, Room, RoomKind } from "@/lib/project/plan";

/**
 * Architectural drawings as SVG: a floor plan with room names, sizes and
 * dimension chains, or a site plan with setbacks. The road is at the bottom,
 * as on a sanction drawing.
 */

export const ROOM_FILL: Record<RoomKind, string> = {
  living: "#f1e4cf",
  dining: "#f1e4cf",
  kitchen: "#eef0ea",
  bedroom: "#ead2b8",
  toilet: "#dce9ee",
  stair: "#e7e1d6",
  passage: "#f4efe6",
  foyer: "#f4efe6",
  parking: "#e4e1dc",
  courtyard: "#dfe8cf",
  utility: "#ebe8e2",
  pooja: "#f4e3bd",
  shop: "#ebe2d4",
  terrace: "#f2ede4",
};

const INK = "#2a2723";

export function FloorSvg({
  plan,
  floor,
  selected,
  bad,
  onRoom,
  compact,
  className = "",
  overlay,
  svgRef,
  changed,
}: {
  plan: Plan;
  floor: Floor;
  selected?: string | null;
  bad?: Set<string>;
  onRoom?: (r: Room) => void;
  compact?: boolean;
  className?: string;
  overlay?: ReactNode;
  svgRef?: Ref<SVGSVGElement>;
  /** Rooms that differ from the previous plan: drawn with an orange halo and a tag. */
  changed?: Map<string, "new" | "moved" | "resized" | "renamed">;
}) {
  const pad = compact ? 0.4 : 2.2;
  const W = plan.w,
    D = plan.d;
  const vb = `${-pad} ${-pad} ${W + pad * 2} ${D + pad * 2}`;
  const Y = (y: number) => D - y;
  const fs = compact ? 0 : Math.max(0.26, Math.min(0.4, W / 26));
  return (
    <svg ref={svgRef} viewBox={vb} className={className} role="img" aria-label={`${floor.label} plan`}>
      <rect x={-pad} y={-pad} width={W + pad * 2} height={D + pad * 2} fill="transparent" />
      {floor.rooms
        .filter((r) => !(floor.use === "terrace" && r.kind === "terrace" && floor.rooms.length > 1 && false))
        .map((r) => {
          const isBad = bad?.has(r.id);
          const sel = selected === r.id;
          return (
            <g key={r.id} onClick={onRoom ? () => onRoom(r) : undefined} style={{ cursor: onRoom ? "pointer" : undefined }}>
              <rect
                x={r.x}
                y={Y(r.y + r.d)}
                width={r.w}
                height={r.d}
                fill={isBad ? "#f8d9dc" : ROOM_FILL[r.kind]}
                stroke={sel ? "#e0734a" : INK}
                strokeWidth={sel ? 0.12 : compact ? 0.06 : 0.08}
                strokeDasharray={r.kind === "courtyard" || r.kind === "terrace" ? "0.25 0.18" : undefined}
              />
              {r.kind === "stair" && <StairMarks r={r} Y={Y} />}
              {!compact && r.w > 1.1 && r.d > 0.9 && (
                <text x={r.x + r.w / 2} y={Y(r.y + r.d / 2)} textAnchor="middle" fontSize={fs} fill={INK} style={{ pointerEvents: "none" }}>
                  <tspan x={r.x + r.w / 2} dy={-fs * 0.2} fontWeight={600}>
                    {r.name.length > 22 ? r.name.slice(0, 21) + "…" : r.name}
                  </tspan>
                  <tspan x={r.x + r.w / 2} dy={fs * 1.25} fontSize={fs * 0.85} fill="#6b6257">
                    {r.w.toFixed(2)} × {r.d.toFixed(2)}
                  </tspan>
                </text>
              )}
            </g>
          );
        })}
      {/* doors: a gap + swing arc */}
      {/* changed since the last plan */}
      {changed &&
        floor.rooms
          .filter((r) => changed.has(r.id))
          .map((r) => (
            <g key={`ch${r.id}`} pointerEvents="none">
              <rect x={r.x + 0.08} y={Y(r.y + r.d) + 0.08} width={Math.max(0, r.w - 0.16)} height={Math.max(0, r.d - 0.16)} fill="#e8743b" fillOpacity={0.13} stroke="#e8743b" strokeWidth={0.1} strokeDasharray="0.32 0.16">
                <animate attributeName="stroke-dashoffset" from="0" to="0.96" dur="1.2s" repeatCount="indefinite" />
              </rect>
              {!compact && r.w > 1.2 && (
                <g transform={`translate(${r.x + 0.18} ${Y(r.y + r.d) + 0.18})`}>
                  <rect width={changed.get(r.id)!.length * 0.2 + 0.3} height={0.42} rx={0.21} fill="#e8743b" />
                  <text x={0.15} y={0.3} fontSize={0.26} fontWeight={700} fill="#fff">{changed.get(r.id)!.toUpperCase()}</text>
                </g>
              )}
            </g>
          ))}
      {/* windows: three thin lines across the wall */}
      {(floor.windows ?? []).map((w, i) => {
        const horiz = Math.abs(w.y1 - w.y2) < 0.01;
        const o = compact ? 0.05 : 0.08;
        return horiz ? (
          <g key={`w${i}`} stroke="#3f8fd2" strokeWidth={compact ? 0.04 : 0.05}>
            <line x1={w.x1} y1={Y(w.y1)} x2={w.x2} y2={Y(w.y2)} stroke="#fbf8f2" strokeWidth={compact ? 0.14 : 0.2} />
            <line x1={w.x1} y1={Y(w.y1) - o} x2={w.x2} y2={Y(w.y2) - o} />
            <line x1={w.x1} y1={Y(w.y1)} x2={w.x2} y2={Y(w.y2)} />
            <line x1={w.x1} y1={Y(w.y1) + o} x2={w.x2} y2={Y(w.y2) + o} />
          </g>
        ) : (
          <g key={`w${i}`} stroke="#3f8fd2" strokeWidth={compact ? 0.04 : 0.05}>
            <line x1={w.x1} y1={Y(w.y1)} x2={w.x2} y2={Y(w.y2)} stroke="#fbf8f2" strokeWidth={compact ? 0.14 : 0.2} />
            <line x1={w.x1 - o} y1={Y(w.y1)} x2={w.x2 - o} y2={Y(w.y2)} />
            <line x1={w.x1} y1={Y(w.y1)} x2={w.x2} y2={Y(w.y2)} />
            <line x1={w.x1 + o} y1={Y(w.y1)} x2={w.x2 + o} y2={Y(w.y2)} />
          </g>
        );
      })}
      {[...floor.doors, ...(floor.extraDoors ?? [])].map((d, i) => {
        const horiz = Math.abs(d.y1 - d.y2) < 0.01;
        const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
        if (horiz) {
          const x = Math.min(d.x1, d.x2),
            y = Y(d.y1);
          return (
            <g key={i}>
              <line x1={x} y1={y} x2={x + len} y2={y} stroke="#fbf8f2" strokeWidth={compact ? 0.12 : 0.16} />
              {!compact && <path d={`M ${x} ${y} L ${x} ${y - len} A ${len} ${len} 0 0 1 ${x + len} ${y}`} fill="none" stroke="#8a8074" strokeWidth={0.04} />}
            </g>
          );
        }
        const yTop = Y(Math.max(d.y1, d.y2)),
          x = d.x1;
        return (
          <g key={i}>
            <line x1={x} y1={yTop} x2={x} y2={yTop + len} stroke="#fbf8f2" strokeWidth={compact ? 0.12 : 0.16} />
            {!compact && <path d={`M ${x} ${yTop + len} L ${x + len} ${yTop + len} A ${len} ${len} 0 0 0 ${x} ${yTop}`} fill="none" stroke="#8a8074" strokeWidth={0.04} />}
          </g>
        );
      })}
      {/* outer wall */}
      <rect x={0} y={0} width={W} height={D} fill="none" stroke={INK} strokeWidth={compact ? 0.12 : 0.2} />
      {!compact && (
        <>
          <DimH x0={0} x1={W} y={D + 0.9} label={`${W.toFixed(2)} m`} />
          <DimV y0={0} y1={D} x={-0.9} label={`${D.toFixed(2)} m`} />
          <text x={W / 2} y={D + 1.9} textAnchor="middle" fontSize={0.34} fill="#8a8074" letterSpacing={0.05}>
            ROAD SIDE ↓
          </text>
          <text x={W} y={-0.8} textAnchor="end" fontSize={0.34} fill="#8a8074">
            {floor.label} · {Math.round(floor.rooms.filter((r) => r.kind !== "terrace").reduce((s, r) => s + r.w * r.d, 0) * SQFT_PER_M2).toLocaleString("en-IN")} sq ft
          </text>
        </>
      )}
      {overlay}
    </svg>
  );
}

function StairMarks({ r, Y }: { r: Room; Y: (y: number) => number }) {
  const n = 9;
  const run = Math.max(1.5, r.d - 1.1);
  const lines = [];
  for (let i = 1; i < n; i++) {
    const y = r.y + 0.1 + (i * run) / n;
    lines.push(<line key={i} x1={r.x + 0.05} y1={Y(y)} x2={r.x + r.w - 0.05} y2={Y(y)} stroke="#a59a8b" strokeWidth={0.03} />);
  }
  return (
    <g>
      {lines}
      <line x1={r.x + r.w / 2} y1={Y(r.y + 0.1)} x2={r.x + r.w / 2} y2={Y(r.y + run + 0.1)} stroke="#a59a8b" strokeWidth={0.05} />
    </g>
  );
}

function DimH({ x0, x1, y, label }: { x0: number; x1: number; y: number; label: string }) {
  return (
    <g stroke="#8a8074" strokeWidth={0.04}>
      <line x1={x0} y1={y} x2={x1} y2={y} />
      <line x1={x0} y1={y - 0.2} x2={x0} y2={y + 0.2} />
      <line x1={x1} y1={y - 0.2} x2={x1} y2={y + 0.2} />
      <text x={(x0 + x1) / 2} y={y - 0.18} textAnchor="middle" fontSize={0.36} fill="#5c5348" stroke="none" fontWeight={600}>
        {label}
      </text>
    </g>
  );
}

function DimV({ y0, y1, x, label }: { y0: number; y1: number; x: number; label: string }) {
  return (
    <g stroke="#8a8074" strokeWidth={0.04}>
      <line x1={x} y1={y0} x2={x} y2={y1} />
      <line x1={x - 0.2} y1={y0} x2={x + 0.2} y2={y0} />
      <line x1={x - 0.2} y1={y1} x2={x + 0.2} y2={y1} />
      <text x={x - 0.2} y={(y0 + y1) / 2} textAnchor="middle" fontSize={0.36} fill="#5c5348" stroke="none" fontWeight={600} transform={`rotate(-90 ${x - 0.2} ${(y0 + y1) / 2})`}>
        {label}
      </text>
    </g>
  );
}

/** Site plan: plot, building footprint, setbacks and the road. */
export function SiteSvg({ p, planW, planD, origin, roadName, className = "" }: { p: Proposal; planW: number; planD: number; origin: { u: number; v: number }; roadName?: string; className?: string }) {
  const W = p.plotWidthM,
    D = p.plotDepthM;
  const road = Math.min(p.roadWidthM, 12);
  const pad = 2.5;
  const vb = `${-pad} ${-pad} ${W + pad * 2} ${D + road + pad * 2}`;
  const Y = (v: number) => D - v; // v from the road edge
  return (
    <svg viewBox={vb} className={className} role="img" aria-label="Site plan">
      <rect x={-pad} y={D} width={W + pad * 2} height={road} fill="#d9d2c6" />
      <text x={W / 2} y={D + road / 2 + 0.2} textAnchor="middle" fontSize={0.6} fill="#5c5348">
        {roadName ? `${roadName} · ` : ""}
        {p.roadWidthM.toFixed(1)} m road
      </text>
      <rect x={0} y={0} width={W} height={D} fill="#f4efe6" stroke="#e0734a" strokeWidth={0.12} />
      <rect x={origin.u} y={Y(origin.v + planD)} width={planW} height={planD} fill="#ead2b8" stroke={INK} strokeWidth={0.12} />
      <text x={origin.u + planW / 2} y={Y(origin.v + planD / 2)} textAnchor="middle" fontSize={0.55} fill={INK} fontWeight={600}>
        Proposed building
      </text>
      <text x={origin.u + planW / 2} y={Y(origin.v + planD / 2) + 0.75} textAnchor="middle" fontSize={0.42} fill="#6b6257">
        {planW.toFixed(2)} × {planD.toFixed(2)} m
      </text>
      <DimV y0={Y(origin.v)} y1={D} x={W + 0.9} label={`Front ${origin.v.toFixed(2)}`} />
      <DimV y0={0} y1={Y(origin.v + planD)} x={W + 0.9} label={`Rear ${(D - origin.v - planD).toFixed(2)}`} />
      {origin.u > 0.05 && <DimH x0={0} x1={origin.u} y={-0.8} label={`${origin.u.toFixed(2)}`} />}
      {W - origin.u - planW > 0.05 && <DimH x0={origin.u + planW} x1={W} y={-0.8} label={`${(W - origin.u - planW).toFixed(2)}`} />}
      <DimH x0={0} x1={W} y={D + road + 1.2} label={`Plot ${W.toFixed(2)} m`} />
      <DimV y0={0} y1={D} x={-1.0} label={`${D.toFixed(2)} m`} />
    </svg>
  );
}
