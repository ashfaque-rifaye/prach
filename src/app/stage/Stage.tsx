"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, RotateCcw } from "lucide-react";
import { Logo } from "@/components/Icon3D";

/**
 * Presenter page for the 5-minute finale. Each beat opens a page already set up for the Indore
 * sample (the Sharma family's plot), so the live demo is a handful of taps with nothing to type.
 * `demo=1` signs a signed-out tab in as the demo owner or officer for that desk (see RoleGate);
 * sign-ins are per tab, so the owner tab and the officer tab don't switch each other.
 */
const BEATS: { t: string; title: string; href: string; tab?: boolean; also?: { label: string; href: string; tab?: boolean }; say: string; tap: string }[] = [
  {
    t: "0:00",
    title: "The plot, framed on the satellite photo",
    href: "/project?place=indore&step=frame&demo=1",
    say: "The Sharma family's 1,497 sq ft row plot in Vijay Nagar. Prach frames it from the address and gives exact side lengths.",
    tap: "Confirm plot and continue",
  },
  {
    t: "0:15",
    title: "What the rules allow on this street",
    href: "/project?place=indore&step=site&demo=1",
    say: "It reads 100 m around the plot and the MP Bhumi Vikas Rules: up to G+3, 12.5 m, 1,871 sq ft built.",
    tap: "Next: Plan the building",
  },
  {
    t: "0:30",
    title: "The house in 3D on its street",
    href: "/project?place=indore&step=3d&demo=1",
    say: "A plan that fits, as a roof-off 3D model on the real street. Tap a room to walk in.",
    tap: "Tap a room, then Next: Rule check",
  },
  {
    t: "0:45",
    title: "Rule check: rejected, then fixed in one tap",
    href: "/project?place=indore&step=rules&demo=1",
    say: "Three things the authority would reject, each with its clause. AI proposes, the rule engine decides. One tap fixes all three.",
    tap: "Fix all 3 issues",
  },
  {
    t: "1:05",
    title: "File with IMC",
    href: "/project?place=indore&step=approval&demo=1",
    say: "Prach picks IMC's 48-hour fast track, fills the ABPAS form, documents and fees.",
    tap: "Fill sample documents · tick the declaration · Sign and file",
  },
  {
    t: "1:20",
    title: "The officer's desk",
    href: "/authority?demo=1",
    tab: true,
    say: "The same file on the officer's desk with auto-scrutiny at 90%. A person decides and signs.",
    tap: "Approve and sign the permit",
  },
  {
    t: "1:35",
    title: "After the permit: checked while it's built",
    href: "/project?place=indore&step=after&demo=1",
    also: { label: "City watch", href: "/authority?view=watch&demo=1", tab: true },
    say: "The permit isn't the end. Stage photos, satellite passes and cameras on city trucks keep checking the house against its permit. The officer's City watch shows only the 23 that drifted, and a person sends the notice.",
    tap: "Owner tab: After the permit · officer tab: City watch, Permit vs built, Send notice",
  },
  {
    t: "1:50",
    title: "After construction: the as-built check",
    href: "/inspect?demo=1",
    say: "CAG found 51% of checked buildings deviated. The permit's QR opens a phone walk-around that proves what was built.",
    tap: "Continue through the steps to the deviation memo",
  },
];

// Rehearsal state to clear. Saved projects and documents are per user ("prach-project-v2:<userId>"),
// so every key equal to or starting with these goes. Accounts and the sign-in stay.
const REHEARSAL_KEYS = ["prach-project-v2", "prach-docs-v1", "prach-filings-v1"];

function resetDemo() {
  try {
    const drop: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && REHEARSAL_KEYS.some((p) => k === p || k.startsWith(p))) drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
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
            <h1 className="text-[26px] font-semibold tracking-tight">The two-minute live demo</h1>
          </div>
        </header>

        <div className="p-card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1 text-[13px] leading-snug">
            <p className="font-semibold">Before you go on stage: reset the demo.</p>
            <p className="text-[var(--p-muted)]">Clears earlier rehearsal filings, saved projects and documents for every account in this browser, and turns off the first-visit tour. Close other Prach tabs first.</p>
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
              <div className="flex shrink-0 flex-col items-end gap-1.5">
                <Link href={b.href} target={b.tab ? "_blank" : undefined} className="p-btn h-9 shrink-0 text-[12.5px]">
                  Open <ArrowUpRight size={14} />
                </Link>
                {b.also && (
                  <Link href={b.also.href} target={b.also.tab ? "_blank" : undefined} className="p-btn h-9 shrink-0 text-[12.5px]">
                    {b.also.label} <ArrowUpRight size={14} />
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>

        <p className="text-[12px] leading-snug text-[var(--p-muted)]">
          Backup if the venue network fails: the demo film. Each beat also works on its own, so you can jump straight to any step if one is slow. Steps 1 to 5 continue in one tab as the owner; the officer&apos;s desk opens in a second tab, signed in as the officer, and both update live. Each tab keeps its own sign-in.
        </p>
      </div>
    </div>
  );
}
