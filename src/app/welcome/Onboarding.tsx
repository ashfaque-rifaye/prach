"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Keyboard, Mic, VolumeX } from "lucide-react";
import { Icon3D, Logo } from "@/components/Icon3D";
import type { ComponentProps } from "react";
import { RealHouse, type HouseLayer } from "@/components/RealHouse";
import { updateProfile, useSession, type Profile } from "@/lib/auth/session";

const EASE = [0.22, 1, 0.36, 1] as const;

type Opt<T extends string> = { v: T; t: string; d: string; icon?: ComponentProps<typeof Icon3D>["name"] };
const AS: Opt<NonNullable<Profile["as"]>>[] = [
  { v: "owner", t: "I own the plot", d: "Building for my family or to rent out.", icon: "owners" },
  { v: "architect", t: "I'm the architect", d: "Filing for a client; I'll bring drawings.", icon: "plan" },
  { v: "builder", t: "I'm a builder", d: "Flats or a few houses on one plot.", icon: "twin" },
];
const BUILD: Opt<NonNullable<Profile["building"]>>[] = [
  { v: "home", t: "A home for us", d: "One family, maybe parents on the ground floor." },
  { v: "rent", t: "Home + a floor to rent", d: "Live on one floor, rent the other." },
  { v: "flats", t: "Flats", d: "Several units, stilt parking." },
  { v: "extension", t: "Add a floor", d: "Extend a house that already stands." },
];
const CITIES = ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain", "Chennai", "Coimbatore", "Other"];
const PLOT: Opt<NonNullable<Profile["hasPlot"]>>[] = [
  { v: "yes", t: "Yes, I have it", d: "Deed in hand." },
  { v: "buying", t: "Buying one", d: "Check before I sign." },
  { v: "exploring", t: "Just exploring", d: "Show me with a sample." },
];
const JOURNEY = ["Pin the address", "Frame the plot", "Read 100 m around", "Plan with AI", "3D, then photoreal", "Check every rule", "File, track, approve"];

export default function Onboarding() {
  const s = useSession();
  const router = useRouter();
  const q = useSearchParams();
  const [i, setI] = useState(0);
  const [p, setP] = useState<Profile>({ as: "owner", building: "home", city: "Indore", hasPlot: "yes", floors: 2, guide: "voice", household: "" });

  useEffect(() => {
    if (s === null) router.replace("/login?mode=signup");
  }, [s, router]);
  if (!s) return null;

  const officer = s.role === "officer";
  const steps = officer ? ["desk", "guide", "ready"] : ["as", "build", "where", "who", "guide", "ready"];
  const step = steps[i];
  const last = i === steps.length - 1;
  const built = Math.min(4, Math.round(((i + 1) / steps.length) * 4));
  const focus: HouseLayer | null = officer ? 2 : step === "where" ? 0 : step === "who" ? 3 : null;
  const finish = () => {
    updateProfile({ onboarded: true, city: p.city ?? s.city, org: officer ? s.org : `${p.as === "architect" ? "Architect" : p.as === "builder" ? "Builder" : "Owner"} · ${p.city}`, profile: p });
    const n = q.get("next");
    router.push(n && n.startsWith("/") && !n.startsWith("//") ? n : officer ? "/authority" : "/projects?welcome=1");
  };
  const first = s.name.replace(/^(Er|Ar|Dr)\.\s*/i, "").split(" ")[0];

  const choice = <T extends string>(opts: Opt<T>[], val: T | undefined, set: (v: T) => void, cols = "sm:grid-cols-1") => (
    <div className={`mt-6 grid gap-2.5 ${cols}`}>
      {opts.map((o) => {
        const on = val === o.v;
        return (
          <button key={o.v} onClick={() => set(o.v)} className={`flex items-center gap-3.5 rounded-2xl p-3.5 text-left transition ${on ? "bg-white shadow-[0_14px_30px_-18px_rgba(60,35,15,.55)] ring-2 ring-[var(--p-accent)]" : "bg-white/60 ring-1 ring-black/5 hover:bg-white"}`}>
            {o.icon && (
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#f6efe3]">
                <Icon3D name={o.icon} size={32} />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">{o.t}</span>
              <span className="block text-[12.5px] text-[var(--p-muted)]">{o.d}</span>
            </span>
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${on ? "bg-[var(--p-accent)] text-white" : "ring-1 ring-black/15"}`}>{on && <Check size={12} />}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="proj relative -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] grid min-h-[100svh] w-screen md:grid-cols-[1fr_1.05fr]">
      <div className="relative flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
            <Logo size={30} /> Prach
          </Link>
          <button onClick={finish} className="ml-auto text-[12.5px] font-semibold text-[var(--p-muted)] hover:text-[var(--p-ink)]">
            Skip for now
          </button>
        </div>
        <div className="mt-6 flex gap-1.5">
          {steps.map((x, k) => (
            <span key={x} className="h-1 flex-1 overflow-hidden rounded-full bg-black/10">
              <motion.span className="block h-full rounded-full bg-[var(--p-accent)]" initial={false} animate={{ width: k <= i ? "100%" : "0%" }} transition={{ duration: 0.45, ease: EASE }} />
            </span>
          ))}
        </div>

        <div className="mx-auto my-auto w-full max-w-[460px] py-10">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.38, ease: EASE }}>
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--p-accent-2)]">
                Step {i + 1} of {steps.length}
              </p>
              {step === "as" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">Namaste, {first}. How do you come to Prach?</h1>
                  {choice(AS, p.as, (v) => setP({ ...p, as: v }))}
                </>
              )}
              {step === "build" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">What are you building?</h1>
                  {choice(BUILD, p.building, (v) => setP({ ...p, building: v, floors: v === "flats" ? 4 : v === "rent" ? 2 : p.floors }), "sm:grid-cols-2")}
                </>
              )}
              {step === "where" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">Where is the plot?</h1>
                  <p className="mt-2 text-[14px] text-[var(--p-muted)]">The city decides the rulebook and the office you file with.</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {CITIES.map((c) => (
                      <button key={c} onClick={() => setP({ ...p, city: c })} className={`rounded-full px-4 py-2 text-[13.5px] font-semibold transition ${p.city === c ? "bg-[var(--p-ink)] text-white" : "bg-white/70 ring-1 ring-black/10 hover:bg-white"}`}>
                        {c}
                      </button>
                    ))}
                  </div>
                  <p className="mt-6 text-[13px] font-semibold">Do you have the plot?</p>
                  {choice(PLOT, p.hasPlot, (v) => setP({ ...p, hasPlot: v }), "sm:grid-cols-3")}
                </>
              )}
              {step === "who" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">Who will live there?</h1>
                  <p className="mt-2 text-[14px] text-[var(--p-muted)]">In your own words. Prach turns this into the first plan.</p>
                  <textarea value={p.household} onChange={(e) => setP({ ...p, household: e.target.value })} rows={3} placeholder="Parents on the ground floor, our family above. A pooja corner, one car." className="mt-5 w-full resize-none rounded-2xl bg-white p-4 text-[15px] leading-relaxed outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--p-accent)]" />
                  <p className="mt-5 text-[13px] font-semibold">Floors</p>
                  <div className="mt-2 flex gap-2">
                    {[1, 2, 3, 4].map((f) => (
                      <button key={f} onClick={() => setP({ ...p, floors: f })} className={`h-12 flex-1 rounded-2xl font-mono text-[14px] font-semibold transition ${p.floors === f ? "bg-[var(--p-ink)] text-white" : "bg-white/70 ring-1 ring-black/10 hover:bg-white"}`}>
                        {f === 1 ? "G" : `G+${f - 1}`}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {step === "desk" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">Your desk, {first}.</h1>
                  <p className="mt-2 text-[14px] text-[var(--p-muted)]">Files for {s.profile?.zone ?? s.org} come to you already checked against the rules, with the 3D model, the documents and a site checklist.</p>
                  <ul className="mt-6 space-y-2.5">
                    {["Auto-scrutiny before a file reaches you", "Every rule with its clause and the fix", "Approve, query or reject — the applicant sees it instantly", "Site inspection checklist on your phone"].map((x) => (
                      <li key={x} className="flex items-center gap-3 rounded-2xl bg-white/70 px-4 py-3 text-[14px] ring-1 ring-black/5">
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-[#e7f4ec] text-[#23875c]">
                          <Check size={13} />
                        </span>
                        {x}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {step === "guide" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">How should Prach guide you?</h1>
                  <p className="mt-2 text-[14px] text-[var(--p-muted)]">The guide can talk you through every step, answer in chat, or stay out of the way. Change it any time.</p>
                  <div className="mt-6 grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        ["voice", "Talk me through it", Mic],
                        ["chat", "Chat when I ask", Keyboard],
                        ["quiet", "Stay quiet", VolumeX],
                      ] as const
                    ).map(([v, t, I]) => (
                      <button key={v} onClick={() => setP({ ...p, guide: v })} className={`flex flex-col items-start gap-3 rounded-2xl p-4 text-left transition ${p.guide === v ? "bg-white shadow-[0_14px_30px_-18px_rgba(60,35,15,.55)] ring-2 ring-[var(--p-accent)]" : "bg-white/60 ring-1 ring-black/5 hover:bg-white"}`}>
                        <I size={20} className="text-[var(--p-accent-2)]" />
                        <span className="text-[14px] font-semibold leading-tight">{t}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {step === "ready" && (
                <>
                  <h1 className="mt-2 font-serif text-[42px] leading-[1.02]">{officer ? "You're set." : "Here's your road to the permit."}</h1>
                  {officer ? (
                    <p className="mt-2 text-[14px] text-[var(--p-muted)]">Your inbox opens next. Add the sample files to see a full scrutiny.</p>
                  ) : (
                    <ol className="relative mt-6 space-y-1.5">
                      <span className="absolute bottom-3 left-[15px] top-3 w-px bg-black/10" />
                      {JOURNEY.map((x, k) => (
                        <motion.li key={x} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * k, ease: EASE }} className="relative flex items-center gap-3">
                          <span className={`relative grid h-[31px] w-[31px] place-items-center rounded-full font-serif text-[15px] ${k === 0 ? "bg-[var(--p-accent)] text-white" : "bg-[#f6efe3] text-[var(--p-ink)] ring-1 ring-black/10"}`}>{k + 1}</span>
                          <span className={`text-[15px] ${k === 0 ? "font-semibold" : "text-[var(--p-muted)]"}`}>{x}</span>
                          {k === 0 && <span className="ml-auto rounded-full bg-[#fff1e6] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--p-accent-2)]">first</span>}
                        </motion.li>
                      ))}
                    </ol>
                  )}
                </>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex items-center gap-3">
            {i > 0 && (
              <button onClick={() => setI(i - 1)} className="grid h-12 w-12 place-items-center rounded-full bg-white/70 ring-1 ring-black/10 hover:bg-white" aria-label="Back">
                <ArrowLeft size={16} />
              </button>
            )}
            <button onClick={() => (last ? finish() : setI(i + 1))} className="p-btn p-btn-primary h-12 flex-1 text-[14px]">
              {last ? (officer ? "Open my desk" : "Go to my dashboard") : "Continue"} <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>

      <div className="relative hidden overflow-hidden bg-[radial-gradient(120%_90%_at_70%_20%,#2a1d14,#120c08_70%)] md:block">
        <RealHouse built={built} focus={focus} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#120c08] to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#ffcfb8]/80">{["The site", "The street", "The rules", "Your house"][Math.max(0, built - 1)]}</p>
          <p className="mt-2 font-serif text-[34px] leading-[1.05]">{officer ? "Every file arrives with its rules already checked." : "Every answer adds a layer. By the end, it's your house on your street."}</p>
        </div>
      </div>
    </div>
  );
}
