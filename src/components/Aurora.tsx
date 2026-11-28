/** Fixed backdrop: drifting aurora blobs over a faint blueprint grid, with film grain. */
export function Aurora() {
  return (
    <>
    <div aria-hidden className="aurora-cream pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ background: "radial-gradient(120% 90% at 85% -10%, #f6d9ae 0%, #f1e6d5 45%, #ecdcc4 100%)" }} />
      <div className="absolute inset-0 opacity-[0.05]" style={{ backgroundImage: "linear-gradient(rgba(110,70,30,.9) 1px, transparent 1px), linear-gradient(90deg, rgba(110,70,30,.9) 1px, transparent 1px)", backgroundSize: "120px 120px", maskImage: "radial-gradient(90% 70% at 50% 30%, #000 30%, transparent 85%)", WebkitMaskImage: "radial-gradient(90% 70% at 50% 30%, #000 30%, transparent 85%)" }} />
      <div className="absolute left-[-10vw] top-[-20vh] h-[80vh] w-[80vh] rounded-full opacity-50 blur-[60px]" style={{ background: "radial-gradient(circle, #ffc27a, transparent 65%)" }} />
      <div className="absolute bottom-[-25vh] right-[-10vw] h-[75vh] w-[75vh] rounded-full opacity-35 blur-[60px]" style={{ background: "radial-gradient(circle, #e0734a, transparent 65%)" }} />
    </div>
    <div aria-hidden className="aurora-dark pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0" style={{ background: "radial-gradient(120% 80% at 50% 0%, #11102a 0%, #070816 55%, #05060e 100%)" }} />
      {/* Blueprint grid: architecture, quietly. */}
      <div
        className="absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(160,180,255,.9) 1px, transparent 1px), linear-gradient(90deg, rgba(160,180,255,.9) 1px, transparent 1px), linear-gradient(rgba(160,180,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(160,180,255,.5) 1px, transparent 1px)",
          backgroundSize: "120px 120px, 120px 120px, 24px 24px, 24px 24px",
          maskImage: "radial-gradient(90% 70% at 50% 30%, #000 30%, transparent 85%)",
          WebkitMaskImage: "radial-gradient(90% 70% at 50% 30%, #000 30%, transparent 85%)",
        }}
      />
      <Blob className="left-[-6vw] top-[-14vh] h-[78vh] w-[78vh]" color="#ff8a4c" delay="0s" opacity={0.62} />
      <Blob className="right-[-8vw] top-[4vh] h-[80vh] w-[80vh]" color="#7b5cff" delay="-6s" opacity={0.68} />
      <Blob className="left-[26vw] top-[48vh] h-[66vh] w-[66vh]" color="#ff4f86" delay="-12s" opacity={0.42} />
      <Blob className="right-[6vw] bottom-[-22vh] h-[70vh] w-[70vh]" color="#2fd3e6" delay="-3s" opacity={0.42} />
      <div className="absolute inset-0" style={{ background: "radial-gradient(70% 60% at 50% 40%, transparent 0%, rgba(5,6,14,.55) 100%)" }} />
      {/* Grain */}
      <svg className="absolute inset-0 h-full w-full opacity-[0.08] mix-blend-overlay">
        <filter id="grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grain)" />
      </svg>
    </div>
    </>
  );
}

function Blob({ className, color, delay, opacity }: { className: string; color: string; delay: string; opacity: number }) {
  return (
    <div
      className={`absolute rounded-full ${className}`}
      style={{
        background: `radial-gradient(circle at 50% 50%, ${color} 0%, transparent 65%)`,
        filter: "blur(40px)",
        opacity,
        animation: `drift 26s ease-in-out ${delay} infinite`,
      }}
    />
  );
}
