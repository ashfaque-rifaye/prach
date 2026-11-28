import type { Metadata } from "next";
import { AuthorityClient } from "./AuthorityClient";

export const metadata: Metadata = {
  title: "Building Permission Desk · Prach",
  description: "The authority's side of Prach: scrutinise drawings, the 3D model and automated rule checks, inspect the site, and approve, query or reject.",
};

export default function Page() {
  return <AuthorityClient />;
}
