import type { Metadata } from "next";
import { Suspense } from "react";
import { Login } from "./Login";

export const metadata: Metadata = { title: "Log in · Prach" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Login />
    </Suspense>
  );
}
