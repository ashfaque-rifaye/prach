"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, RotateCcw } from "lucide-react";
import { Logo } from "@/components/Icon3D";

/**
 * Presenter page for the 5-minute finale. Each beat opens a page already set up for the Indore
 * sample (the Sharma family's plot), so the live demo is a handful of taps with nothing to type.
 */
const BEATS: { t: string; title: string; href: string; tab?: boolean; say: string; tap: string }[] = [
  {
    t: "0:00",
    title: "The plot, framed on the satellite photo",
    href: "/project?place=indore&step=frame",
    say: "The Sharma family's 1,497 sq ft row plot in Vijay Nagar. Prach frames it from the address and gives exact side lengths.",
    tap: "Confirm plot and continue",
  },
  {
    t: "0:15",
    title: "What the rules allow on this street",
    href: "/project?place=indore&step=site",
    say: "It reads 100 m around the plot and the MP Bhumi Vikas Rules: up to G+3, 12.5 m, 1,871 sq ft built.",
    tap: "Next: Plan the building",
  },
  {
    t: "0:30",
    title: "The house in 3D on its street",
    href: "/project?place=indore&step=3d",
    say: "A plan that fits, as a roof-off 3D model on the real street. Tap a room to walk in.",
    tap: "Tap a room, then Next: Rule check",
  },
  {
    t: "0:45",
    title: "Rule check: rejected, then fixed in one tap",
    href: "/project?place=indore&step=rules",
    say: "Three things the authority would reject, each with its clause. AI proposes, the rule engine decides. One tap fixes all three.",
    tap: "Fix all 3 issues",
  },
  {
    t: "1:05",
    title: "File with IMC",
    href: "/project?place=indore&step=approval",
    say: "Prach picks IMC's 48-hour fast track, fills the ABPAS form, documents and fees.",
    tap: "Fill sample documents · tick the declaration · Sign and file",
  },
  {
    t: "1:20",
    title: "The officer's desk",
    href: "/authority",
    tab: true,
    say: "The same file on the officer's desk with auto-scrutiny at 90%. A person decides and signs.",
    tap: "Approve and sign the permit",
  },
  {
    t: "1:35",
    title: "After construction: the as-built check",
    href: "/inspect?demo=1",
    say: "CAG found 51% of checked buildings deviated. The permit's QR opens a phone walk-around that proves what was built.",
    tap: "Continue through the steps to the deviation memo",
  },
];

function resetDemo() {
  try {
    localStorage.removeItem("prach-project-v2");
    localStorage.removeItem("prach-filings-v1");
    // No guided tour on stage.
    localStorage.setItem("prach-onboarded", "1");
  } catch {
    /* private mode */
  }
}

export function Stage() {
  const [done, setDone] = useState(false);
  return (
    <div className="proj min-h-screen px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center gap-3">
          <Logo size={40} />
          <div>
            <p className="p-kicker">Presenter · BUILD 2036 finale</p>
            <h1 className="text-[26px] font-semibold tracking-tight">The 90-second live demo</h1>
          </div>
        </header>

        <div className="p-card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <p className="font-semibold">Before you go on stage: reset the demo.</p>
            <p className="text-[var(--p-muted)]">Clears earlier rehearsal filings and the saved project in this browser, and turns off the first-visit tour.</p>
          </div>
          <button
            className={`p-btn ${done ? "" : "p-btn-primary"}`}
            onClick={() => {
              resetDemo();
              setDone(true);
            }}
          >
            {done ? <Check size={16} /> : <RotateCcw size={16} />} {done ? "Reset done" : "Reset the demo"}
          </button>
        </div>

        <ol className="space-y-3">
          {BEATS.map((b, i) => (
            <li key={b.href} className="p-card flex items-start gap-4 p-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--p-ink)] font-mono text-[13px] font-semibold text-white">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[15px] font-semibold">
                  {b.title} <span className="font-mono text-[11px] font-normal text-[var(--p-muted)]">{b.t}</span>
                </p>
                <p className="mt-1 text-[13px] leading-snug">{b.say}</p>
                <p className="mt-1.5 text-[12px] text-[var(--p-muted)]">
                  Tap: <b className="text-[var(--p-accent-2)]">{b.tap}</b>
                </p>
              </div>
              <Link href={b.href} target={b.tab ? "_blank" : undefined} className="p-btn h-9 shrink-0 text-[12.5px]">
                Open <ArrowUpRight size={14} />
              </Link>
            </li>
          ))}
        </ol>

        <p className="text-[12px] leading-snug text-[var(--p-muted)]">
          Backup if the venue network fails: the 2:57 film. Each beat also works on its own, so you can jump straight to any step if one is slow. Steps 1 to 5 continue in one tab; the officer&apos;s desk opens in a second tab and both update live.
        </p>
      </div>
    </div>
  );
}
