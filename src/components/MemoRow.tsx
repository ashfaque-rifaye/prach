"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { Glass, StatusPill } from "./ui";
import { evaluate, summarize } from "@/lib/rules/engine";
import type { Inspection } from "@/lib/types";

export function MemoRow({ i }: { i: Inspection }) {
  const checks = i.checks ?? (i.observation ? evaluate(i.permit, i.observation) : []);
  const s = summarize(checks);
  const thumb = i.photos[0]?.dataUrl;
  return (
    <Link href={`/memo/${i.id}`}>
      <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}>
        <Glass className="flex items-center gap-4 p-3.5">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-white/5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {thumb && <img src={thumb} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14.5px] font-medium">{i.permit.address || "Untitled site"}</p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-faint">
              {i.permit.permitNo || "—"} · {new Date(i.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
              {i.mode === "demo" ? " · demo" : ""}
              {i.approvedAt ? " · signed" : ""}
            </p>
            <div className="mt-2 flex gap-1.5">
              {s.deviations > 0 && <StatusPill status="deviation" small />}
              {s.review > 0 && <StatusPill status="needs_human" small />}
              {s.deviations === 0 && s.review === 0 && checks.length > 0 && <StatusPill status="pass" small />}
            </div>
          </div>
          <ArrowRight size={16} className="text-faint" />
        </Glass>
      </motion.div>
    </Link>
  );
}
