"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { FolderOpen, LogIn, LogOut, ShieldCheck } from "lucide-react";
import { initials, signOut, useSession } from "@/lib/auth/session";

/** Signed-in person, with their desk and log out; or a Log in button. */
export function UserChip({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  const s = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", off);
    return () => window.removeEventListener("pointerdown", off);
  }, [open]);

  if (s === undefined) return <span className="h-9 w-9" />;
  if (!s)
    return (
      <Link href="/login" className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${dark ? "text-white hover:bg-white/10" : "text-[var(--p-ink)] hover:bg-white/60"}`}>
        <LogIn size={15} /> {compact ? "" : "Log in"}
      </Link>
    );
  const officer = s.role === "officer";
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} className={`flex h-9 items-center gap-2 rounded-full pl-1 pr-3 text-[12.5px] font-semibold ${dark ? "text-white hover:bg-white/10" : "hover:bg-white/60"}`} aria-haspopup="menu" aria-expanded={open}>
        <span className="grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: officer ? "linear-gradient(135deg,#1f3a5f,#5b8bd6)" : "linear-gradient(135deg,#e8501e,#ffb020)" }}>
          {initials(s.name)}
        </span>
        {!compact && <span className="hidden max-w-[120px] truncate sm:inline">{s.name.split(" ")[0] === "Er." ? s.name.split(" ").slice(0, 2).join(" ") : s.name.split(" ")[0]}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }} className="absolute right-0 top-11 z-[80] w-64 rounded-2xl bg-[#fffaf2] p-2 text-[var(--p-ink)] shadow-[0_24px_50px_-20px_rgba(40,20,5,.5)] ring-1 ring-black/10">
            <div className="px-2.5 py-2">
              <p className="text-[14px] font-semibold">{s.name}</p>
              <p className="text-[12px] text-[var(--p-muted)]">{s.org}</p>
              <p className="mt-1 font-mono text-[11px] text-[var(--p-muted)]">+91 {s.phone.replace(/(\d{5})(\d{5})/, "$1 $2")}</p>
            </div>
            <div className="my-1 h-px bg-black/5" />
            {officer ? (
              <Link role="menuitem" href="/authority" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] hover:bg-black/5">
                <ShieldCheck size={15} /> Officer desk
              </Link>
            ) : (
              <Link role="menuitem" href="/projects" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-[13px] hover:bg-black/5">
                <FolderOpen size={15} /> My projects
              </Link>
            )}
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                signOut();
                router.push("/");
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-[var(--p-fail)] hover:bg-black/5"
            >
              <LogOut size={15} /> Log out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
