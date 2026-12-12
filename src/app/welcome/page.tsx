import type { Metadata } from "next";
import { Suspense } from "react";
import { WelcomeClient } from "./WelcomeClient";

export const metadata: Metadata = { title: "Welcome · Prach" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <WelcomeClient />
    </Suspense>
  );
}
