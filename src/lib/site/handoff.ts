import type { Permit } from "../types";

// A sanctioned permit travels from the studio to a phone inside the QR link.

const toB64Url = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromB64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodePermit(p: Permit): string {
  return toB64Url(JSON.stringify(p));
}

export function decodePermit(s: string | null | undefined): Permit | null {
  if (!s) return null;
  try {
    const p = JSON.parse(fromB64Url(s)) as Permit;
    if (typeof p !== "object" || !p || typeof p.sanctionedStoreys !== "number" || !p.setbacks) return null;
    return p;
  } catch {
    return null;
  }
}
