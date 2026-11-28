"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { Box, FileStack, House, PencilRuler, ScanLine, Scale } from "lucide-react";

const TABS = [
  { href: "/", label: "Home", icon: House },
  { href: "/project", label: "Project", icon: PencilRuler },
  { href: "/studio", label: "Studio", icon: Box },
  { href: "/inspect", label: "Inspect", icon: ScanLine },
  { href: "/memos", label: "Memos", icon: FileStack },
  { href: "/rules", label: "Rules", icon: Scale },
];

export function TabBar() {
  const path = usePathname();
  // The studio is a full-screen canvas with its own navigation.
  const active = TABS.findLast((t) => (t.href === "/" ? path === "/" : path.startsWith(t.href)) || (t.href === "/memos" && path.startsWith("/memo/")));
  if (path === "/" || path.startsWith("/studio") || path.startsWith("/project") || path.startsWith("/authority")) return null;
  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-[max(14px,env(safe-area-inset-bottom))]">
      <div className="glass glass-strong glass-pill flex items-center gap-1 p-1.5">
        {TABS.map((t) => {
          const on = active?.href === t.href;
          const Icon = t.icon;
          return (
            <Link key={t.href} href={t.href} className="relative flex h-12 min-w-[64px] flex-col items-center justify-center rounded-full px-3 sm:min-w-[84px]" aria-current={on ? "page" : undefined}>
              {on && (
                <motion.span
                  layoutId="tab-pill"
                  className="absolute inset-0 rounded-full"
                  style={{ background: "linear-gradient(160deg, rgba(255,255,255,.22), rgba(255,255,255,.07))", boxShadow: "inset 0 1px 0 rgba(255,255,255,.35), 0 6px 20px -6px rgba(140,108,255,.6)" }}
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <Icon size={19} strokeWidth={on ? 2.2 : 1.8} className={`relative ${on ? "text-ink" : "text-muted"}`} />
              <span className={`relative mt-0.5 text-[10.5px] font-medium ${on ? "text-ink" : "text-faint"}`}>{t.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
