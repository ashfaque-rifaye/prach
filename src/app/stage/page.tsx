import type { Metadata } from "next";
import { Stage } from "./Stage";

export const metadata: Metadata = {
  title: "Stage run · Prach",
  description: "Presenter page for the live pitch: reset the demo and open each beat of the Indore story in one tap.",
  robots: { index: false },
};

export default function Page() {
  return <Stage />;
}
