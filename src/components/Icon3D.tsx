/* eslint-disable @next/next/no-img-element */

/**
 * Prach's own icon set: matte clay renders (Google Flow, Nano Banana 2.1),
 * cut out to transparent PNGs in /public/icons. Use for meaning-carrying
 * icons (steps, actions, cards); keep thin line glyphs for arrows and close.
 */
export const ICON3D = ["pin", "frame", "site", "plan", "twin", "rules", "submit", "ask", "officer", "city", "tour", "new", "owners", "authority", "asbuilt", "upload", "cad", "fix", "logo"] as const;
export type Icon3DName = (typeof ICON3D)[number];

export function Icon3D({ name, size = 24, className = "", title }: { name: Icon3DName; size?: number; className?: string; title?: string }) {
  return <img src={`/icons/${name}.png`} width={size} height={size} alt={title ?? ""} aria-hidden={title ? undefined : true} draggable={false} decoding="async" className={`inline-block shrink-0 select-none object-contain ${className}`} style={{ width: size, height: size }} />;
}

/** The Prach app mark. */
export function Logo({ size = 32, className = "" }: { size?: number; className?: string }) {
  return <Icon3D name="logo" size={size} className={className} title="Prach" />;
}
