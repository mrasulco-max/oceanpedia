import { isPlaceholderArticle, recentArticles } from "@/lib/seo-feed";
import { SITE_NAME, SITE_URL, xmlEsc } from "@/lib/site";

// Peta situs berita (Google News): artikel 48 jam terakhir (tanpa artikel contoh), maks. 1.000, publikasi "OceanPedia" bahasa id. Diperbarui tiap 5 menit.
export const revalidate = 300;

export async function GET() {
  const since = Date.now() - 48 * 3600 * 1000;
  const arts = (await recentArticles(1000, since)).filter((a) => !isPlaceholderArticle(a) && Date.parse(a.published_at) >= since);
  const items = arts
    .map(
      (a) => `  <url>
    <loc>${xmlEsc(`${SITE_URL}/berita/${a.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>${xmlEsc(SITE_NAME)}</news:name>
        <news:language>id</news:language>
      </news:publication>
      <news:publication_date>${new Date(a.published_at).toISOString()}</news:publication_date>
      <news:title>${xmlEsc(a.title)}</news:title>
    </news:news>${
      a.cover_url
        ? `
    <image:image>
      <image:loc>${xmlEsc(/^https?:\/\//.test(a.cover_url) ? a.cover_url : SITE_URL + a.cover_url)}</image:loc>
    </image:image>`
        : ""
    }
  </url>`,
    )
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${items}
</urlset>
`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } });
}
