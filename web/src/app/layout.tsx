import type { Metadata, Viewport } from "next";
import "./globals.css";

import { cookies } from "next/headers";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";
import { FONT_KEYS, parseDisplay } from "@/lib/display-prefs";
import ViewportLayoutSync from "./ViewportLayoutSync";
import { adsenseClient } from "@/lib/adsense";

// metadataBase = domain utama (canonical, Open Graph, data terstruktur selalu menunjuk jalaexplorer.tech).
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: { default: `${SITE_NAME} — ${SITE_TAGLINE}`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: { type: "website", locale: "id_ID", siteName: SITE_NAME },
  twitter: { card: "summary_large_image" },
  // Izinkan pratinjau gambar besar & cuplikan penuh di Google Search, Discover, dan News.
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 } },
  alternates: { types: { "application/rss+xml": [{ url: "/rss.xml", title: "OceanPedia — Berita terbaru" }], "application/xml": [{ url: "/news-sitemap.xml", title: "Peta situs berita" }] } },
  // Ikon situs: tanda OceanPedia putih di kotak hitam bersudut membulat (dibuat dari logo resmi).
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/favicon-32.png", type: "image/png", sizes: "32x32" }, { url: "/icon-192.png", type: "image/png", sizes: "192x192" }],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "/manifest.webmanifest",
  formatDetection: { telephone: false },
  // Verifikasi kepemilikan situs untuk Google AdSense (hanya bila ID penerbit diisi).
  ...(adsenseClient() ? { other: { "google-adsense-account": adsenseClient() } } : {}),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

// Seluruh situs memakai satu keluarga font: Roboto (termasuk angka; "Roboto Mono" desain dipetakan ke Roboto di globals.css).
const FONTS = "https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700;900&display=swap";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Tema & animasi dari preferensi akun (disalin ke cookie ob_prefs) — dirender server, tanpa kedip.
  const d = parseDisplay((await cookies()).get("ob_prefs")?.value);
  return (
    <html lang={d.lang} data-theme={d.theme} data-motion={d.reduceMotion ? "reduce" : undefined} data-font={FONT_KEYS[d.font]}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href={FONTS} />
      </head>
      <body>
        <ViewportLayoutSync />
        {children}
      </body>
    </html>
  );
}
