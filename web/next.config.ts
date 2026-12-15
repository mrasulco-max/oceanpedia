import type { NextConfig } from "next";

// Domain utama situs; domain lama (vercel.app & www) dialihkan permanen (301) ke sini.
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://jalaexplorer.tech").replace(/\/$/, "");
const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");
const LEGACY_HOSTS = ["oceanpedia-web.vercel.app", `www.${SITE_HOST}`];

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  images: { formats: ["image/avif", "image/webp"] },
  async redirects() {
    // Penulis berita otomatis berganti nama (Aurora AI → Oceanpedia Internasional): alamat lama dialihkan permanen.
    const renamed = [{ source: "/penulis/aurora-ai", destination: "/penulis/oceanpedia-internasional", statusCode: 301 as const }];
    // Rute /api/* (BFF) tidak dialihkan agar tab lama yang masih terbuka tetap berfungsi.
    return [...renamed, ...LEGACY_HOSTS.map((host) => ({
      source: "/:path((?!api/).*)",
      has: [{ type: "host" as const, value: host }],
      destination: `${SITE_URL}/:path`,
      statusCode: 301 as const,
    }))];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default config;
