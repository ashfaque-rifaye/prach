import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Aurora } from "@/components/Aurora";
import { TabBar } from "@/components/TabBar";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Prach — proof that what was built is what was sanctioned",
  description:
    "Walk around a building with your phone. Prach checks it against its sanctioned permit and the building rules, and returns a rule-cited deviation memo.",
  applicationName: "Prach",
  appleWebApp: { capable: true, title: "Prach", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#05060e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Aurora />
        <main className="mx-auto w-full max-w-[1120px] px-4 pb-36 pt-[max(18px,env(safe-area-inset-top))] sm:px-6">{children}</main>
        <Suspense fallback={null}>
          <TabBar />
        </Suspense>
      </body>
    </html>
  );
}
