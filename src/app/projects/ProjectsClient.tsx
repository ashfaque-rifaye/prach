"use client";

import dynamic from "next/dynamic";
import { RoleGate } from "@/components/RoleGate";

const Projects = dynamic(() => import("./Projects"), { ssr: false });

export function ProjectsClient() {
  return (
    <RoleGate role="applicant">
      <Projects />
    </RoleGate>
  );
}
