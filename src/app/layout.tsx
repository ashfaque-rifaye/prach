import type { Metadata, Viewport } from "next";
import { Analytics } from "@/components/Analytics";
import { DemoDirector } from "@/components/DemoDirector";
import { ThemeRoute } from "@/components/ThemeRoute";
import { Suspense } from "react";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Aurora } from "@/components/Aurora";
import { TabBar } from "@/components/TabBar";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "Prach — from an address to a building permit, and proof it was built that way",
  description:
    "Frame the plot, plan the house on its real street in 3D, check every building rule, file with GCC, CMDA or Indore IMC, then check the as-built house against its permit.",
  applicationName: "Prach",
  appleWebApp: { capable: true, title: "Prach", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#efe9df",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="cream" className={`${geistSans.variable} ${geistMono.variable} ${serif.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Aurora />
        <Suspense fallback={null}>
          <ThemeRoute />
          <DemoDirector />
          <Analytics />
        </Suspense>
        <main className="mx-auto w-full max-w-[1120px] px-4 pb-36 pt-[max(18px,env(safe-area-inset-top))] sm:px-6">{children}</main>
        <Suspense fallback={null}>
          <TabBar />
        </Suspense>
      </body>
    </html>
  );
}
