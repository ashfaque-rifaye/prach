"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Icon3D, type Icon3DName } from "./Icon3D";

const TABS = [
  { href: "/", label: "Home", icon: "logo" },
  { href: "/project", label: "Project", icon: "plan" },
  { href: "/studio", label: "Studio", icon: "city" },
  { href: "/inspect", label: "Inspect", icon: "asbuilt" },
  { href: "/memos", label: "Memos", icon: "submit" },
  { href: "/rules", label: "Rules", icon: "rules" },
];

export function TabBar() {
  const path = usePathname();
  // The studio is a full-screen canvas with its own navigation.
  const active = TABS.findLast((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)) || (t.href === "/memos" && path.startsWith("/memo/")));
  if (path === "/" || path.startsWith("/studio") || path.startsWith("/project") || path.startsWith("/authority") || path.startsWith("/login") || path.startsWith("/projects")) return null;
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(14px,env(safe-area-inset-bottom))]">
      <div className="glass glass-strong glass-pill flex items-center gap-1 p-1.5">
        {TABS.map((t) => {
          const on = active?.href === t.href;
          return (
            <Link key={t.href} href={t.href} className="relative flex h-12 min-w-[64px] flex-col items-center justify-center rounded-full px-3 sm:min-w-[84px]" aria-current={on ? "page" : undefined}>
              {on && (
                <motion.span
                  layoutId="tab-pill"
                  className="absolute inset-0 rounded-full"
                  style={{ background: "linear-gradient(160deg, rgba(255,255,255,.22), rgba(255,255,255,.07))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.35), 0 6px 20px -6px rgba(224,115,74,.55)" }}
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <Icon3D name={t.icon as Icon3DName} size={26} className={`relative -mt-0.5 transition ${on ? "scale-110" : "opacity-75 saturate-[.8]"}`} />
              <span className={`relative mt-0.5 text-[10.5px] font-medium ${on ? "text-ink" : "text-faint"}`}>{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
