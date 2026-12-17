import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Montserrat, Plus_Jakarta_Sans, Roboto_Mono } from "next/font/google";
import { INTRO_GATE, Intro } from "@/components/intro";
import { SiteHeader } from "@/components/site-header";
import { Suspense } from "react";
import "./globals.css";

const montserrat = Montserrat({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-montserrat" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plus-jakarta" });
const robotoMono = Roboto_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-roboto-mono" });

const instrumentSerif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument" });

export const metadata: Metadata = {
  title: "Samsara Membership",
  description: "Kartu member Samsara Group: paket, masa berlaku, dan undangan acara.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/favicon-32.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Samsara", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#eef1f2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${montserrat.variable} ${jakarta.variable} ${robotoMono.variable} ${instrumentSerif.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <script dangerouslySetInnerHTML={{ __html: INTRO_GATE }} />
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.style.setProperty('--fx-delay','-'+Math.floor(Math.random()*720)+'s')" }} />
        <Intro />
        {/* Bilah atas kaca untuk halaman umum (privasi, kasir). Halaman dengan param dinamis
            menunggu URL di Suspense; semuanya punya bilah sendiri, jadi fallback-nya kosong. */}
        <Suspense fallback={null}>
          <SiteHeader />
        </Suspense>
        {/* Tata letak per halaman: HP, tablet, dan desktop diatur di globals.css */}
        <main>{children}</main>
      </body>
    </html>
  );
}
