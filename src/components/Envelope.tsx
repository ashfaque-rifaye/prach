"use client";

import { motion } from "motion/react";

/**
 * Side-section diagram: the sanctioned envelope (dashed) versus what was built
 * (glass floor slabs). Floors and setback space outside the envelope glow rose.
 */
export function Envelope({
  sanctionedHeightM,
  sanctionedStoreys,
  observedStoreys,
  observedHeightM,
  reqFrontM,
  obsFrontM,
  terraceRoom,
}: {
  sanctionedHeightM: number;
  sanctionedStoreys: number;
  observedStoreys: number | null;
  observedHeightM: number | null;
  reqFrontM: number;
  obsFrontM: number | null;
  terraceRoom?: boolean;
}) {
  const S = 17; // px per metre
  const G = 236; // ground y
  const PL = 66; // property line x
  const BACK = 336;
  const n = observedStoreys ?? 0;
  const floorPx = 3 * S;
  const plinth = 0.45 * S;
  const reqX = PL + reqFrontM * S;
  const frontX = PL + (obsFrontM ?? reqFrontM) * S;
  const envTop = G - sanctionedHeightM * S;
  const obsTop = observedHeightM !== null ? G - observedHeightM * S : G - plinth - n * floorPx;

  return (
    <svg viewBox="0 0 360 270" className="h-auto w-full" role="img" aria-label={`Sanctioned ${sanctionedStoreys} floors, ${sanctionedHeightM} m; observed ${n} floors`}>
      <defs>
        <pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="rgba(255,92,132,.16)" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,92,132,.75)" strokeWidth="1.6" />
        </pattern>
        <linearGradient id="slab" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255,255,255,.30)" />
          <stop offset="1" stopColor="rgba(255,255,255,.06)" />
        </linearGradient>
        <linearGradient id="slabBad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="rgba(255,92,132,.55)" />
          <stop offset="1" stopColor="rgba(255,92,132,.12)" />
        </linearGradient>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" />
        </filter>
      </defs>

      {/* road + ground */}
      <rect x="0" y={G} width="360" height="34" fill="rgba(255,255,255,.04)" />
      <line x1="0" x2="360" y1={G} y2={G} stroke="rgba(255,255,255,.35)" />
      {Array.from({ length: 4 }, (_, i) => (
        <rect key={i} x={6 + i * 16} y={G + 14} width="9" height="2" fill="rgba(255,255,255,.35)" />
      ))}
      <text x="6" y={G + 28} fontSize="8.5" fill="var(--faint)" fontFamily="var(--font-geist-mono)">ROAD</text>
      <line x1={PL} x2={PL} y1={G - 4} y2={G + 10} stroke="rgba(255,255,255,.5)" />
      <text x={PL + 3} y={G + 28} fontSize="8.5" fill="var(--faint)" fontFamily="var(--font-geist-mono)">PLOT LINE</text>

      {/* encroachment into front open space */}
      {obsFrontM !== null && frontX < reqX && (
        <motion.rect
          x={frontX}
          y={obsTop}
          width={reqX - frontX}
          height={G - obsTop}
          fill="url(#hatch)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.6, duration: 0.6 }}
        />
      )}

      {/* observed floors rising */}
      <motion.rect x={frontX} y={G - plinth} width={BACK - frontX} height={plinth} fill="rgba(255,255,255,.14)" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} style={{ originY: 1 }} transition={{ duration: 0.4 }} />
      {Array.from({ length: n }, (_, i) => {
        const y = G - plinth - (i + 1) * floorPx;
        const bad = i >= sanctionedStoreys;
        return (
          <motion.g key={i} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 + i * 0.28, type: "spring", stiffness: 160, damping: 18 }}>
            <rect x={frontX} y={y} width={BACK - frontX} height={floorPx - 3} rx="3" fill={bad ? "url(#slabBad)" : "url(#slab)"} stroke={bad ? "rgba(255,92,132,.9)" : "rgba(255,255,255,.35)"} strokeWidth="1" />
            {bad && <rect x={frontX} y={y} width={BACK - frontX} height={floorPx - 3} rx="3" fill="rgba(255,92,132,.35)" filter="url(#glow)" />}
            {Array.from({ length: 4 }, (_, k) => (
              <rect key={k} x={frontX + 16 + k * ((BACK - frontX - 30) / 4)} y={y + 14} width={16} height={18} rx="2" fill={bad ? "rgba(255,190,205,.55)" : "rgba(255,226,168,.55)"} />
            ))}
            <text x={BACK + 5} y={y + floorPx / 2 + 3} fontSize="9" fill={bad ? "var(--rose)" : "var(--muted)"} fontFamily="var(--font-geist-mono)">
              {i === 0 ? "G" : `F${i}`}
            </text>
          </motion.g>
        );
      })}
      {terraceRoom && n > 0 && (
        <motion.rect
          x={BACK - 70}
          y={G - plinth - n * floorPx - 34}
          width="60"
          height="31"
          rx="3"
          fill="rgba(255,199,107,.22)"
          stroke="var(--amber)"
          strokeDasharray="3 3"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 + n * 0.28 }}
        />
      )}

      {/* sanctioned envelope */}
      <motion.rect
        x={reqX}
        y={envTop}
        width={BACK - reqX}
        height={G - envTop}
        fill="none"
        stroke="var(--cyan)"
        strokeWidth="1.6"
        strokeDasharray="6 5"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: 1.2, ease: "easeInOut" }}
        style={{ filter: "drop-shadow(0 0 6px rgba(69,224,234,.6))" }}
      />
      <text x={4} y={envTop + 12} fontSize="9.5" fill="var(--cyan)" fontWeight="600" fontFamily="var(--font-geist-mono)">
        {sanctionedHeightM} m
      </text>

      {/* height callout */}
      {observedHeightM !== null && (
        <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 + n * 0.28 }}>
          <line x1={22} x2={PL - 10} y1={obsTop} y2={obsTop} stroke="var(--rose)" strokeDasharray="2 3" />
          <line x1={22} x2={PL - 10} y1={envTop} y2={envTop} stroke="var(--cyan)" strokeDasharray="2 3" />
          <line x1={30} x2={30} y1={obsTop} y2={G} stroke="rgba(255,255,255,.3)" />
          <text x={4} y={obsTop - 4} fontSize="10" fill="var(--rose)" fontWeight="600" fontFamily="var(--font-geist-mono)">
            ≈{observedHeightM} m
          </text>
        </motion.g>
      )}

      {/* front setback dimension */}
      <g>
        <line x1={PL} x2={reqX} y1={G + 6} y2={G + 6} stroke="var(--cyan)" />
        <text x={(PL + reqX) / 2} y={G + 18} fontSize="8.5" textAnchor="middle" fill="var(--cyan)" fontFamily="var(--font-geist-mono)">
          {reqFrontM} m
        </text>
      </g>
    </svg>
  );
}
