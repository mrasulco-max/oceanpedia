import { RSS_HEADERS, SITE_FEED, rssXml } from "@/lib/rss";
import { recentArticles } from "@/lib/seo-feed";

// Feed RSS utama: 50 berita terbaru dari semua kategori. Diperbarui tiap 5 menit.
export const revalidate = 300;

export async function GET() {
  const items = await recentArticles(50);
  return new Response(rssXml({ ...SITE_FEED, path: "/", selfPath: "/rss.xml", items }), { headers: RSS_HEADERS });
}
