import type { Metadata } from "next";
import { Suspense } from "react";
import { ProjectsClient } from "./ProjectsClient";

export const metadata: Metadata = { title: "Dashboard · Prach" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ProjectsClient />
    </Suspense>
  );
}
