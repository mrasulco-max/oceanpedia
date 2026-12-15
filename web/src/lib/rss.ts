import "server-only";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, xmlEsc } from "./site";
import type { ArticleCard } from "./types";

/** Header cache feed RSS: segar 5 menit, sama seperti peta situs. */
export const RSS_HEADERS = { "Content-Type": "application/rss+xml; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" };

const abs = (u: string) => (/^https?:\/\//.test(u) ? u : SITE_URL + u);

/** RSS 2.0 (dengan atom:self, dc:creator, media:content) untuk daftar artikel. */
export function rssXml(opts: { title: string; description: string; path: string; selfPath: string; items: ArticleCard[] }): string {
  const { items } = opts;
  const built = items[0]?.published_at ? new Date(items[0].published_at) : new Date();
  const body = items
    .map((a) => {
      const link = `${SITE_URL}/berita/${a.slug}`;
      return `    <item>
      <title>${xmlEsc(a.title)}</title>
      <link>${xmlEsc(link)}</link>
      <guid isPermaLink="true">${xmlEsc(link)}</guid>
      <pubDate>${new Date(a.published_at).toUTCString()}</pubDate>${a.excerpt ? `
      <description>${xmlEsc(a.excerpt)}</description>` : ""}${a.author_name ? `
      <dc:creator>${xmlEsc(a.author_name)}</dc:creator>` : ""}${a.category?.name ? `
      <category>${xmlEsc(a.category.name)}</category>` : ""}${a.cover_url ? `
      <media:content url="${xmlEsc(abs(a.cover_url))}" medium="image" />` : ""}
    </item>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${xmlEsc(opts.title)}</title>
    <link>${xmlEsc(SITE_URL + opts.path)}</link>
    <description>${xmlEsc(opts.description)}</description>
    <language>id</language>
    <lastBuildDate>${built.toUTCString()}</lastBuildDate>
    <ttl>5</ttl>
    <atom:link href="${xmlEsc(SITE_URL + opts.selfPath)}" rel="self" type="application/rss+xml" />
    <image>
      <url>${SITE_URL}/logo.png</url>
      <title>${xmlEsc(opts.title)}</title>
      <link>${xmlEsc(SITE_URL + opts.path)}</link>
    </image>
${body}
  </channel>
</rss>
`;
}

export const SITE_FEED = { title: `${SITE_NAME} — Berita terbaru`, description: SITE_DESCRIPTION };
