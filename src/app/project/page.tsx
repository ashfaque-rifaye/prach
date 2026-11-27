import type { Metadata } from "next";
import { ProjectClient } from "./ProjectClient";

export const metadata: Metadata = {
  title: "New project · Prach",
  description: "From the client's address to a building permit: frame the plot, plan the house, see it in 3D on its street, check every rule and file with the authority.",
};

export default function Page() {
  return <ProjectClient />;
}
