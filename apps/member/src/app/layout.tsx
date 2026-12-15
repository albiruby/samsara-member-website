import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Montserrat, Plus_Jakarta_Sans, Roboto_Mono } from "next/font/google";
import { HeaderLabel } from "@/components/header-label";
import { INTRO_GATE, Intro } from "@/components/intro";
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
  appleWebApp: { capable: true, title: "Samsara", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#171613",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${montserrat.variable} ${jakarta.variable} ${robotoMono.variable} ${instrumentSerif.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <script dangerouslySetInnerHTML={{ __html: INTRO_GATE }} />
        <Intro />
        {/* Bar atas = header landing saat di-scroll: charcoal + logo putih */}
        <header className="sticky top-0 z-10 bg-charcoal text-white" style={{ paddingTop: "var(--safe-top)" }}>
          <div className="wrap flex h-[var(--header-h)] items-center">
            {/* <a>, bukan <Link>: halaman depan adalah HTML statis di luar router aplikasi. */}
            <a href="/" className="inline-flex min-h-11 items-center" aria-label="Samsara Group, ke halaman depan">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/samsara-white.webp" alt="" width={600} height={163} className="h-auto w-[116px]" />
            </a>
            <Suspense fallback={<span className="label ml-auto !text-warm-sand">Membership</span>}>
              <HeaderLabel />
            </Suspense>
          </div>
        </header>
        {/* Tata letak per halaman: HP, tablet, dan desktop diatur di globals.css */}
        <main>{children}</main>
      </body>
    </html>
  );
}
