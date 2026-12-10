"use client";

import dynamic from "next/dynamic";
import { RoleGate } from "@/components/RoleGate";

const Authority = dynamic(() => import("./Authority"), { ssr: false, loading: () => <div className="fixed inset-0 z-40 bg-[#efe9df]" /> });

export function AuthorityClient() {
  return (
    <RoleGate role="officer">
      <Authority />
    </RoleGate>
  );
}
