"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Icon3D, Logo } from "./Icon3D";
import { DEMO_USERS, pinSession, signIn, useSession, type Role } from "@/lib/auth/session";

/**
 * Shows its children only to a signed-in user with the right role. The
 * guided demo (?demo=1 or the demo director) signs in as the demo person
 * for that desk so the film never stops at a login screen.
 */
export function RoleGate({ role, children }: { role: Role; children: React.ReactNode }) {
  const s = useSession();
  const path = usePathname();
  const router = useRouter();
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    // a new account finishes onboarding before it reaches a desk
    if (s && s.role === role && s.onboarded === false) router.replace(`/welcome?next=${encodeURIComponent(path + window.location.search)}`);
    // once in, this tab keeps its own sign-in: signing in on another desk in another tab won't flip it
    if (s && s.role === role) pinSession();
  }, [s, role, router, path]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const isDemo = q.has("demo") || !!(window as unknown as { __prachDemo?: boolean }).__prachDemo;
    if (isDemo && (!s || s.role !== role)) {
      signIn(role, role === "officer" ? "9425000007" : "9826012345");
    }
    const t = window.setTimeout(() => setDemo(isDemo), 0);
    return () => window.clearTimeout(t);
  }, [s, role]);

  if (s === undefined) return null;
  if (s && s.role === role) return s.onboarded === false ? null : <>{children}</>;
  if (demo) return null;
  const next = typeof window !== "undefined" ? path + window.location.search : path;
  const other = s && s.role !== role;
  return (
    <div className="proj -mb-36 -mt-[max(18px,env(safe-area-inset-top))] ml-[calc(50%-50vw)] grid min-h-[100svh] w-screen place-items-center px-6">
      <div className="w-full max-w-[420px] text-center">
        <Link href="/" className="inline-flex items-center gap-2 text-[15px] font-semibold">
          <Logo size={30} /> Prach
        </Link>
        <div className="mx-auto mt-8 grid h-20 w-20 place-items-center rounded-3xl bg-white/80 ring-1 ring-black/5">
          <Icon3D name={role === "officer" ? "authority" : "owners"} size={58} />
        </div>
        <h1 className="mt-5 font-serif text-[38px] leading-none">{role === "officer" ? "Officer desk" : "Your projects"}</h1>
        <p className="mt-2 text-[14px] text-[var(--p-muted)]">
          {other ? `You're signed in as ${s?.name} (${s?.role === "officer" ? "officer" : "applicant"}). This desk is for ${role === "officer" ? "building officers" : "owners and architects"}.` : `Log in as ${role === "officer" ? "a building officer" : "an owner or architect"} to continue.`}
        </p>
        <Link href={`/login?role=${role}&next=${encodeURIComponent(next)}`} className="p-btn p-btn-primary mt-6 h-12 w-full text-[14px]">
          Log in <ArrowRight size={15} />
        </Link>
        <Link href={`/login?mode=signup&role=${role}&next=${encodeURIComponent(next)}`} className="p-btn mt-2.5 h-12 w-full bg-white/80 text-[14px] ring-1 ring-black/10">
          Create an account
        </Link>
        <p className="mt-3 text-[12px] text-[var(--p-muted)]">Demo: log in as {DEMO_USERS[role].name} with the demo number.</p>
        <Link href="/" className="mt-3 block text-[13px] text-[var(--p-muted)]">
          Back to home
        </Link>
      </div>
    </div>
  );
}
