import { api, safe } from "@/lib/api";
import { RSS_HEADERS, rssXml } from "@/lib/rss";
import { SITE_NAME } from "@/lib/site";

// Feed RSS per kategori: /rss/{slug}.xml, 50 berita terbaru kategori itu. Diperbarui tiap 5 menit.
export const revalidate = 300;

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const slug = file.endsWith(".xml") ? file.slice(0, -4) : "";
  const cats = await safe(api.categories(), { data: [] });
  const cat = cats.data.find((c) => c.slug === slug);
  if (!cat) return new Response("Feed tidak ditemukan", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const r = await safe(api.articles({ category: cat.slug, limit: 50 }, { revalidate: 300 }), { data: [], next_cursor: null });
  const xml = rssXml({
    title: `${SITE_NAME} — ${cat.name}`,
    description: cat.description || `Berita ${cat.name} terbaru dari ${SITE_NAME}.`,
    path: `/kategori/${cat.slug}`,
    selfPath: `/rss/${cat.slug}.xml`,
    items: r.data,
  });
  return new Response(xml, { headers: RSS_HEADERS });
}
