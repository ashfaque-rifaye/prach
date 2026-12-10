"use client";

import dynamic from "next/dynamic";
import { RoleGate } from "@/components/RoleGate";

// Browser-only: the flow reads saved work from localStorage and drives WebGL.
const Project = dynamic(() => import("./Project"), { ssr: false, loading: () => <div className="fixed inset-0 z-40 bg-[#efe9df]" /> });

export function ProjectClient() {
  return (
    <RoleGate role="applicant">
      <Project />
    </RoleGate>
  );
}
