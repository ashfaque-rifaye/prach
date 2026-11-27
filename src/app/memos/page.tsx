"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Glass, Logo, fadeUp, stagger } from "@/components/ui";
import { MemoRow } from "@/components/MemoRow";
import { listInspections } from "@/lib/store";
import type { Inspection } from "@/lib/types";

export default function MemosPage() {
  const [items, setItems] = useState<Inspection[] | null>(null);
  useEffect(() => {
    listInspections().then(setItems);
  }, []);
  return (
    <motion.div variants={stagger()} initial="hidden" animate="show" className="space-y-5">
      <motion.header variants={fadeUp} className="flex items-center justify-between pt-2">
        <Logo />
        <Link href="/inspect" className="btn-ghost h-10 text-[13px]">
          <Plus size={16} /> New
        </Link>
      </motion.header>
      <motion.div variants={fadeUp}>
        <h1 className="text-3xl font-semibold tracking-tight">Memos</h1>
        <p className="mt-1 text-sm text-muted">Stored only on this device.</p>
      </motion.div>
      {items === null ? (
        <div className="shimmer h-24 rounded-3xl bg-white/5" />
      ) : items.length === 0 ? (
        <motion.div variants={fadeUp}>
          <Glass className="p-8 text-center">
            <p className="text-muted">No memos yet.</p>
            <Link href="/inspect?demo=1" className="btn-primary mt-5">Run the demo walk-around</Link>
          </Glass>
        </motion.div>
      ) : (
        <motion.div variants={stagger(0.05)} className="grid gap-3 sm:grid-cols-2">
          {items.map((i) => (
            <motion.div key={i.id} variants={fadeUp}>
              <MemoRow i={i} />
            </motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}
