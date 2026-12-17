import type { MetadataRoute } from "next";
import { api, safe } from "@/lib/api";
import { articleChangeFrequency, isPlaceholderArticle, recentArticles } from "@/lib/seo-feed";
import { SITE_URL, xmlEsc } from "@/lib/site";

// Dibuat ulang paling lama tiap 5 menit agar artikel baru cepat masuk peta situs.
export const revalidate = 300;

const STATIC: [string, MetadataRoute.Sitemap[number]["changeFrequency"], number][] = [
  ["/market", "hourly", 0.8],
  ["/kalender", "daily", 0.6],
  ["/live", "always", 0.6],
  ["/short", "daily", 0.5],
  ["/screener", "hourly", 0.5],
  ["/plus", "monthly", 0.4],
  ["/newsletter", "monthly", 0.3],
  ["/tentang", "yearly", 0.3],
  ["/iklan", "yearly", 0.2],
  ["/bantuan", "monthly", 0.2],
  ["/developer", "monthly", 0.4],
  ["/legal", "yearly", 0.1],
];

/** Peta situs umum: beranda, halaman statis, kategori, penulis, artikel (hingga 1.000 terbaru, tanpa artikel contoh), dan simbol pasar. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [all, cats, ins] = await Promise.all([recentArticles(1000), safe(api.categories(), { data: [] }), safe(api.instruments(), { data: [] })]);
  // Artikel contoh dari data awal (sampul /img/news-N.jpg) tidak diajukan ke mesin pencari.
  const arts = all.filter((a) => !isPlaceholderArticle(a));
  const now = new Date();
  const authors = [...new Set(arts.map((a) => a.author_slug).filter(Boolean))];
  return [
    { url: SITE_URL, lastModified: arts[0]?.published_at ?? now, changeFrequency: "hourly", priority: 1 },
    ...STATIC.map(([p, changeFrequency, priority]) => ({ url: SITE_URL + p, changeFrequency, priority })),
    ...cats.data.map((c) => ({ url: `${SITE_URL}/kategori/${c.slug}`, changeFrequency: "hourly" as const, priority: 0.7 })),
    ...authors.map((s) => ({ url: `${SITE_URL}/penulis/${s}`, changeFrequency: "daily" as const, priority: 0.4 })),
    ...arts.map((a) => ({
      url: `${SITE_URL}/berita/${a.slug}`,
      lastModified: a.published_at,
      // Berita < 48 jam: hourly, < 7 hari: daily, lebih tua: weekly.
      changeFrequency: articleChangeFrequency(a.published_at, now.getTime()),
      priority: 0.8,
      // Next.js tidak meng-escape URL gambar, jadi "&" (mis. /api/og?t=..&k=..) harus di-escape di sini
      // agar XML tetap valid.
      ...(a.cover_url ? { images: [xmlEsc(/^https?:\/\//.test(a.cover_url) ? a.cover_url : SITE_URL + a.cover_url)] } : {}),
    })),
    ...ins.data.map((i) => ({ url: `${SITE_URL}/market/${encodeURIComponent(i.symbol)}`, changeFrequency: "hourly" as const, priority: 0.5 })),
  ];
}
