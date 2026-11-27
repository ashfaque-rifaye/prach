"use client";

import { Suspense } from "react";
import { Wizard } from "./Wizard";

export default function InspectPage() {
  return (
    <Suspense fallback={null}>
      <Wizard />
    </Suspense>
  );
}
