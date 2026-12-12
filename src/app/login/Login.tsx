"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Lock, ShieldCheck, UserPlus } from "lucide-react";
import { Icon3D, Logo } from "@/components/Icon3D";
import { RealHouse, type HouseLayer } from "@/components/RealHouse";
import { DEMO_USERS, ROLES, findAccount, otpOk, signIn, signUp, useSession, type Role } from "@/lib/auth/session";

const EASE = [0.22, 1, 0.36, 1] as const;
type Mode = "login" | "signup";
type Stage = "role" | "phone" | "otp" | "details";

const ZONES = ["IMC · Zone 7 (Vijay Nagar)", "IMC · Zone 12 (Rajendra Nagar)", "Bhopal MC · Zone 3", "GCC Chennai · Zone 13"];

export function Login() {
  const router = useRouter();
  const q = useSearchParams();
  const session = useSession();
  const want = q.get("role");
  const [mode, setMode] = useState<Mode>(q.get("mode") === "signup" ? "signup" : "login");
  const [role, setRole] = useState<Role | null>(want === "officer" || want === "applicant" ? want : null);
  const [hover, setHover] = useState<Role | null>(null);
  const [stage, setStage] = useState<Stage>(want === "officer" || want === "applicant" ? "phone" : "role");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [zone, setZone] = useState(ZONES[0]);
  const [emp, setEmp] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const after = (r: Role) => {
    const n = q.get("next");
    if (n && n.startsWith("/") && !n.startsWith("//")) return n;
    return ROLES.find((x) => x.role === r)?.lands || "/";
  };

  useEffect(() => {
    if (stage === "otp") boxes.current[0]?.focus();
  }, [stage]);

  const sendOtp = () => {
    const digits = phone.replace(/\D/g, "");
    if (digits.length !== 10) return setErr("Enter a 10-digit mobile number.");
    if (mode === "signup" && name.trim().length < 2) return setErr("Tell us your name.");
    setErr("");
    const acct = findAccount(digits);
    setNote(mode === "signup" && acct ? `This number already has an account (${acct.name}). We'll log you in.` : mode === "login" && !acct ? "New number — after the code we'll set up your account." : "");
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setStage("otp");
    }, 600);
  };

  const create = () => {
    if (!role) return;
    if (name.trim().length < 2) return setErr("Tell us your name.");
    const extra = role === "officer" ? { org: `Building Officer · ${zone.split(" (")[0]}`, city: zone.startsWith("GCC") ? "Chennai" : zone.startsWith("Bhopal") ? "Bhopal" : "Indore", profile: { zone, employeeId: emp } } : {};
    signUp(role, phone, name, extra);
    const n = q.get("next");
    router.push(`/welcome${n ? `?next=${encodeURIComponent(n)}` : ""}`);
  };

  const verify = (code = otp.join("")) => {
    if (!role) return;
    if (!otpOk(code)) return setErr("Enter all six digits.");
    setErr("");
    const acct = findAccount(phone);
    if (acct && acct.role !== role) return setErr(`This number belongs to ${acct.role === "officer" ? "an officer" : "an owner"} account. Change role to continue.`);
    if (!acct) {
      if (mode === "signup" && name.trim().length > 1) return create();
      setMode("signup");
      return setStage("details");
    }
    setBusy(true);
    signIn(role, phone);
    window.setTimeout(() => router.push(acct.onboarded === false ? "/welcome" : after(role)), 400);
  };

  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, "");
    if (d.length > 1) {
      const all = d.slice(0, 6).split("");
      const o = [...otp];
      all.forEach((c, k) => (o[k] = c));
      setOtp(o);
      boxes.current[Math.min(5, all.length)]?.focus();
      if (all.length === 6) verify(o.join(""));
      return;
    }
    const o = [...otp];
    o[i] = d;
    setOtp(o);
    if (d && i < 5) boxes.current[i + 1]?.focus();
    if (d && i === 5 && o.every(Boolean)) verify(o.join(""));
  };

  const shown = hover ?? role;
  const focus: HouseLayer | null = shown === "officer" ? 2 : shown === "applicant" ? 3 : null;
  return (
    <div className="proj relative -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] grid min-h-[100svh] w-screen md:grid-cols-[1.05fr_1fr]">
      {/* left: the house on its real lane, reacting to who is signing in */}
      <div className="relative hidden overflow-hidden bg-[radial-gradient(120%_90%_at_30%_20%,#2a1d14,#120c08_70%)] md:block">
        <RealHouse focus={focus} className="absolute inset-0" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#120c08] to-transparent" />
        <div className="absolute left-10 top-8 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-[#ffcfb8]/80">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff8a4c]" /> Scheme 54 · Vijay Nagar · Indore
        </div>
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <AnimatePresence mode="wait">
            <motion.p key={shown ?? "all"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35, ease: EASE }} className="font-serif text-[44px] leading-[1.02]">
              {shown === "officer" ? "Every rule on the plot, checked before it reaches your desk." : shown === "applicant" ? "Your house, on your real street, before a single brick is laid." : "One file. The owner plans it, the officer approves it, the walk-around proves it."}
            </motion.p>
          </AnimatePresence>
          <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.18em] text-white/55">{shown === "officer" ? "Rule frame · setbacks · GPS corners" : shown === "applicant" ? "G+1 · 7.6 × 18.3 m · 1,497 sq ft" : "Move your mouse · the street follows"}</p>
        </div>
      </div>

      {/* right: log in or create an account */}
      <div className="relative flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
            <Logo size={30} /> Prach
          </Link>
          <div className="flex rounded-full bg-black/5 p-1 text-[12.5px] font-semibold">
            {(["login", "signup"] as Mode[]).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  setErr("");
                  if (stage === "details" || stage === "otp") setStage(role ? "phone" : "role");
                }}
                className={`rounded-full px-3.5 py-1.5 transition ${mode === m ? "bg-white shadow-sm" : "text-[var(--p-muted)]"}`}
              >
                {m === "login" ? "Log in" : "Sign up"}
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-[440px] py-10">
          {session && stage === "role" && (
            <p className="mb-5 rounded-xl bg-white/60 px-3 py-2 text-[12.5px] text-[var(--p-muted)] ring-1 ring-black/5">
              Signed in as <b className="text-[var(--p-ink)]">{session.name}</b>.{" "}
              <Link href={ROLES.find((r) => r.role === session.role)?.lands || "/"} className="font-semibold text-[var(--p-accent-2)]">
                Go to your desk →
              </Link>
            </p>
          )}
          <AnimatePresence mode="wait">
            {stage === "role" && (
              <motion.div key={`role-${mode}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <p className="p-kicker">{mode === "login" ? "Log in" : "Create your account"}</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">{mode === "login" ? "Who are you today?" : "Welcome to Prach."}</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">{mode === "login" ? "Each role sees its own desk. Your mobile number and an OTP are all it takes." : "Pick your role. A name, your mobile number and a one-time code — then a two-minute setup."}</p>
                <div className="mt-6 space-y-2.5">
                  {ROLES.map((r) => (
                    <button
                      key={r.role}
                      disabled={!r.live}
                      onMouseEnter={() => r.live && setHover(r.role as Role)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => {
                        setRole(r.role as Role);
                        setStage("phone");
                      }}
                      className={`group flex w-full items-center gap-4 rounded-2xl p-3.5 text-left transition ${r.live ? "bg-white/70 ring-1 ring-black/5 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_14px_30px_-16px_rgba(60,35,15,.45)]" : "cursor-not-allowed opacity-45"}`}
                    >
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#f6efe3]">
                        <Icon3D name={r.role === "officer" ? "authority" : r.role === "applicant" ? "owners" : r.role === "inspector" ? "asbuilt" : "rules"} size={36} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[15px] font-semibold">
                          {r.title}
                          {!r.live && <span className="rounded-full bg-black/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider">next</span>}
                        </span>
                        <span className="block text-[12.5px] leading-snug text-[var(--p-muted)]">{r.who}</span>
                      </span>
                      {r.live && <ArrowRight size={16} className="text-[var(--p-accent-2)] transition group-hover:translate-x-1" />}
                    </button>
                  ))}
                </div>
                <p className="mt-5 text-center text-[13px] text-[var(--p-muted)]">
                  {mode === "login" ? "New to Prach? " : "Already have an account? "}
                  <button onClick={() => setMode(mode === "login" ? "signup" : "login")} className="font-semibold text-[var(--p-accent-2)]">
                    {mode === "login" ? "Create an account" : "Log in"}
                  </button>
                </p>
              </motion.div>
            )}

            {stage === "phone" && role && (
              <motion.div key={`phone-${mode}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <button onClick={() => setStage("role")} className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                  <ArrowLeft size={14} /> Change role
                </button>
                <p className="p-kicker">{ROLES.find((r) => r.role === role)?.title}</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">{mode === "signup" ? "About you" : "Your mobile number"}</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">{mode === "signup" ? "Your name goes on the application and every decision. We verify the number with a one-time code." : role === "officer" ? "The number registered with your municipal login." : "We send a one-time code. No password to remember."}</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendOtp();
                  }}
                  className="mt-6 space-y-3"
                >
                  {mode === "signup" && (
                    <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={role === "officer" ? "Er. Full name" : "Full name"} autoComplete="name" className="h-14 w-full rounded-2xl bg-white px-4 text-[16px] outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--p-accent)]" aria-label="Full name" />
                  )}
                  {mode === "signup" && role === "officer" && (
                    <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                      <select value={zone} onChange={(e) => setZone(e.target.value)} className="h-12 rounded-2xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-black/10" aria-label="Zone">
                        {ZONES.map((z) => (
                          <option key={z}>{z}</option>
                        ))}
                      </select>
                      <input value={emp} onChange={(e) => setEmp(e.target.value)} placeholder="Employee ID" className="h-12 rounded-2xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-black/10" aria-label="Employee ID" />
                    </div>
                  )}
                  <label className="flex h-14 items-center gap-3 rounded-2xl bg-white px-4 ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[var(--p-accent)]">
                    <span className="font-mono text-[15px] text-[var(--p-muted)]">+91</span>
                    <input autoFocus={mode === "login"} inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, "").slice(0, 11))} placeholder="98765 43210" className="h-full flex-1 bg-transparent font-mono text-[18px] tracking-wider outline-none" aria-label="Mobile number" />
                  </label>
                  {err && <p className="text-[12.5px] text-[var(--p-fail)]">{err}</p>}
                  <button type="submit" disabled={busy} className="p-btn p-btn-primary h-12 w-full text-[14px]">
                    {busy ? "Sending…" : "Send OTP"} <ArrowRight size={15} />
                  </button>
                  {mode === "login" ? (
                    <button type="button" onClick={() => setPhone(role === "officer" ? "94250 00007" : "98260 12345")} className="w-full text-center text-[12.5px] font-semibold text-[var(--p-accent-2)]">
                      Use the demo number ({DEMO_USERS[role].name})
                    </button>
                  ) : (
                    <p className="text-center text-[12px] text-[var(--p-muted)]">Demo: any new 10-digit number creates an account in this browser.</p>
                  )}
                </form>
              </motion.div>
            )}

            {stage === "otp" && role && (
              <motion.div key="otp" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <button onClick={() => setStage("phone")} className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                  <ArrowLeft size={14} /> Change number
                </button>
                <p className="p-kicker">Sent to +91 {phone}</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">Enter the code</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">Demo: any six digits work.</p>
                {note && <p className="mt-3 rounded-xl bg-[#fff4e8] px-3 py-2 text-[12.5px] text-[#7a4a1c] ring-1 ring-[#f3d2b0]">{note}</p>}
                <div className="mt-6 flex justify-between gap-2">
                  {otp.map((v, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        boxes.current[i] = el;
                      }}
                      value={v}
                      inputMode="numeric"
                      autoFocus={i === 0}
                      autoComplete={i === 0 ? "one-time-code" : "off"}
                      aria-label={`Digit ${i + 1}`}
                      onChange={(e) => setDigit(i, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Backspace" && !otp[i] && i > 0) boxes.current[i - 1]?.focus();
                        if (e.key === "Enter") verify();
                      }}
                      className={`h-14 w-12 rounded-xl bg-white text-center font-mono text-[22px] outline-none ring-1 transition sm:w-14 ${v ? "ring-[var(--p-accent)]" : "ring-black/10"} focus:ring-2 focus:ring-[var(--p-accent)]`}
                    />
                  ))}
                </div>
                {err && <p className="mt-2 text-[12.5px] text-[var(--p-fail)]">{err}</p>}
                <button onClick={() => verify()} disabled={busy} className="p-btn p-btn-primary mt-5 h-12 w-full text-[14px]">
                  {busy ? "Signing in…" : mode === "signup" ? "Verify and create account" : "Verify and log in"} <ArrowRight size={15} />
                </button>
              </motion.div>
            )}

            {stage === "details" && role && (
              <motion.div key="details" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#fff1e6] text-[var(--p-accent-2)]">
                  <UserPlus size={22} />
                </span>
                <p className="p-kicker mt-4">Number verified · +91 {phone}</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">New here. What&apos;s your name?</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">We couldn&apos;t find an account for this number, so let&apos;s make one.</p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    create();
                  }}
                  className="mt-6 space-y-3"
                >
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoComplete="name" className="h-14 w-full rounded-2xl bg-white px-4 text-[16px] outline-none ring-1 ring-black/10 focus:ring-2 focus:ring-[var(--p-accent)]" aria-label="Full name" />
                  {role === "officer" && (
                    <div className="grid grid-cols-[1.4fr_1fr] gap-2">
                      <select value={zone} onChange={(e) => setZone(e.target.value)} className="h-12 rounded-2xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-black/10" aria-label="Zone">
                        {ZONES.map((z) => (
                          <option key={z}>{z}</option>
                        ))}
                      </select>
                      <input value={emp} onChange={(e) => setEmp(e.target.value)} placeholder="Employee ID" className="h-12 rounded-2xl bg-white px-3 text-[13.5px] outline-none ring-1 ring-black/10" aria-label="Employee ID" />
                    </div>
                  )}
                  {err && <p className="text-[12.5px] text-[var(--p-fail)]">{err}</p>}
                  <button type="submit" className="p-btn p-btn-primary h-12 w-full text-[14px]">
                    Create my account <ArrowRight size={15} />
                  </button>
                </form>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="flex items-center justify-center gap-2 text-center text-[11.5px] text-[var(--p-muted)]">
          <Lock size={12} /> Demo accounts, kept in this browser. In service: state SSO or Aadhaar OTP via DigiLocker. <ShieldCheck size={12} />
        </p>
      </div>
    </div>
  );
}
