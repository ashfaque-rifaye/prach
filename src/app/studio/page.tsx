import type { Metadata } from "next";
import { Studio } from "./Studio";

export const metadata: Metadata = {
  title: "Prach Studio — plan, sanction and inspect on the real city",
  description: "Pick any plot on Google's photoreal 3D city, test a design against TN CDBR 2019, issue the permit, then check the as-built building against it.",
};

export default function StudioPage() {
  return <Studio />;
}
