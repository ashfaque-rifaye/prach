"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { Icon3D, Logo } from "@/components/Icon3D";
import { DEMO_USERS, ROLES, otpOk, signIn, useSession, type Role } from "@/lib/auth/session";

const EASE = [0.22, 1, 0.36, 1] as const;

export function Login() {
  const router = useRouter();
  const q = useSearchParams();
  const session = useSession();
  const want = q.get("role");
  const [role, setRole] = useState<Role | null>(want === "officer" || want === "applicant" ? want : null);
  const [stage, setStage] = useState<"role" | "phone" | "otp">(want === "officer" || want === "applicant" ? "phone" : "role");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const next = (r: Role) => {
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
    setErr("");
    setBusy(true);
    window.setTimeout(() => {
      setBusy(false);
      setStage("otp");
    }, 650);
  };

  const verify = (code = otp.join("")) => {
    if (!role) return;
    if (!otpOk(code)) return setErr("Enter all six digits.");
    setErr("");
    setBusy(true);
    signIn(role, phone.replace(/\D/g, ""));
    window.setTimeout(() => router.push(next(role)), 450);
  };

  const setDigit = (i: number, v: string) => {
    const d = v.replace(/\D/g, "");
    if (d.length > 1) {
      // pasted the whole code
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

  return (
    <div className="proj relative -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] grid min-h-[100svh] w-screen md:grid-cols-[1.05fr_1fr]">
      {/* left: the product, quietly */}
      <div className="relative hidden overflow-hidden md:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/media/project/indore-34.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#140d07]/85 via-[#140d07]/25 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10 text-white">
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#ffcfb8]">Scheme 54 · Vijay Nagar · Indore</p>
          <p className="mt-3 font-serif text-[46px] leading-[1.02]">One file. The owner plans it, the officer approves it, the walk-around proves it.</p>
        </div>
      </div>

      {/* right: sign-in */}
      <div className="relative flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold">
            <Logo size={30} /> Prach
          </Link>
          {session && (
            <span className="text-[12.5px] text-[var(--p-muted)]">
              Signed in as <b>{session.name}</b>
            </span>
          )}
        </div>

        <div className="mx-auto my-auto w-full max-w-[440px] py-10">
          <AnimatePresence mode="wait">
            {stage === "role" && (
              <motion.div key="role" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <p className="p-kicker">Log in</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">Who are you today?</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">Each role sees its own desk. Your mobile number and an OTP are all it takes.</p>
                <div className="mt-6 space-y-2.5">
                  {ROLES.map((r) => (
                    <button
                      key={r.role}
                      disabled={!r.live}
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
              </motion.div>
            )}

            {stage === "phone" && role && (
              <motion.div key="phone" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
                <button onClick={() => setStage("role")} className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-[var(--p-muted)] hover:text-[var(--p-ink)]">
                  <ArrowLeft size={14} /> Change role
                </button>
                <p className="p-kicker">{ROLES.find((r) => r.role === role)?.title}</p>
                <h1 className="mt-2 font-serif text-[44px] leading-none">Your mobile number</h1>
                <p className="mt-2 text-[14px] text-[var(--p-muted)]">
                  {role === "officer" ? "The number registered with IMC for your login." : "We send a one-time code. No password to remember."}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendOtp();
                  }}
                  className="mt-6"
                >
                  <label className="flex h-14 items-center gap-3 rounded-2xl bg-white px-4 ring-1 ring-black/10 focus-within:ring-2 focus-within:ring-[var(--p-accent)]">
                    <span className="font-mono text-[15px] text-[var(--p-muted)]">+91</span>
                    <input autoFocus inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, "").slice(0, 11))} placeholder="98765 43210" className="h-full flex-1 bg-transparent font-mono text-[18px] tracking-wider outline-none" aria-label="Mobile number" />
                  </label>
                  {err && <p className="mt-2 text-[12.5px] text-[var(--p-fail)]">{err}</p>}
                  <button type="submit" disabled={busy} className="p-btn p-btn-primary mt-4 h-12 w-full text-[14px]">
                    {busy ? "Sending…" : "Send OTP"} <ArrowRight size={15} />
                  </button>
                  <button type="button" onClick={() => setPhone(role === "officer" ? "94250 00007" : "98260 12345")} className="mt-3 w-full text-center text-[12.5px] font-semibold text-[var(--p-accent-2)]">
                    Use the demo number ({DEMO_USERS[role].name})
                  </button>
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
                  {busy ? "Signing in…" : `Log in as ${DEMO_USERS[role].name}`} <ArrowRight size={15} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <p className="flex items-center justify-center gap-2 text-center text-[11.5px] text-[var(--p-muted)]">
          <Lock size={12} /> Demo sign-in, kept in this browser. In service: state SSO or Aadhaar OTP via DigiLocker. <ShieldCheck size={12} />
        </p>
      </div>
    </div>
  );
}
