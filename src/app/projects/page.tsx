import type { Metadata } from "next";
import { ProjectsClient } from "./ProjectsClient";

export const metadata: Metadata = { title: "My projects · Prach" };

export default function Page() {
  return <ProjectsClient />;
}
