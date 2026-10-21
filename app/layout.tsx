import type { Metadata, Viewport } from "next";
import { Barlow, Barlow_Condensed, JetBrains_Mono } from "next/font/google";
import { SiteNav } from "@/components/layout/SiteNav";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SITE_NAME, SITE_URL } from "@/lib/config";
import "./globals.css";

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}: Laporkan, pantau, hindari jalan berlubang`,
    template: `%s · ${SITE_NAME}`,
  },
  description:
    "Laporkan jalan rusak dengan foto dan pin lokasi, pantau berapa hari dibiarkan, cek rute sebelum berangkat, dan lihat kinerja perbaikan jalan tiap daerah.",
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: SITE_NAME,
  },
  twitter: { card: "summary_large_image" },
  // The UI is dark by design. Tells the Dark Reader extension not to re-theme it;
  // otherwise it injects data-darkreader-* attributes before hydration and React
  // reports a (harmless, extension-caused) hydration mismatch.
  other: { "darkreader-lock": "" },
};

export const viewport: Viewport = {
  themeColor: "#0B0C0E",
  colorScheme: "dark",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning applies to this element's own attributes only: browser
    // extensions (e.g. Dark Reader's data-darkreader-proxy-injected) add attributes to
    // <html> before React hydrates. Children are still checked normally.
    <html lang="id" className={`${barlowCondensed.variable} ${barlow.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh">
        <SiteNav />
        <main id="konten">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
