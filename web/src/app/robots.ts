import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export const dynamic = "force-static";

/** robots.txt: halaman publik boleh dirayapi; peta situs umum + peta situs berita (Google News). */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/api/og"], disallow: ["/api/", "/admin", "/admin/", "/akun/", "/masuk", "/daftar", "/akun", "/pengaturan", "/lupa-sandi", "/verifikasi", "/tulis", "/simulasi", "/plus/berhasil", "/plus/menunggu-pembayaran", "/*?*layout="] }],
    sitemap: [`${SITE_URL}/sitemap.xml`, `${SITE_URL}/news-sitemap.xml`],
    host: SITE_URL,
  };
}
