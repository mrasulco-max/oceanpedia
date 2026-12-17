import "server-only";
import { api, safe } from "./api";
import type { ArticleCard } from "./types";

/**
 * Artikel terbit terbaru untuk peta situs, dari halaman /v1/articles (maks. 50 per halaman) mengikuti cursor.
 * `since` menghentikan pengambilan begitu artikel lebih tua dari batas itu (peta situs berita: 48 jam).
 */
export async function recentArticles(max: number, since?: number): Promise<ArticleCard[]> {
  const out: ArticleCard[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < Math.ceil(max / 50) && out.length < max; page++) {
    const r = await safe(api.articles({ limit: 50, cursor }, { revalidate: 300 }), { data: [], next_cursor: null });
    for (const a of r.data) {
      if (since && Date.parse(a.published_at) < since) return out;
      if (!seen.has(a.slug)) {
        seen.add(a.slug);
        out.push(a);
      }
    }
    const last = r.data[r.data.length - 1];
    cursor = r.next_cursor ?? (r.data.length === 50 && last ? last.published_at : undefined);
    if (!cursor || r.data.length < 50) break;
  }
  return out.slice(0, max);
}

/** Artikel contoh/lama dari data awal (sampul bawaan /img/news-N.jpg): tidak dimasukkan ke peta situs. */
export const isPlaceholderArticle = (a: Pick<ArticleCard, "cover_url">) => !!a.cover_url && /^(https?:\/\/[^/]+)?\/img\/news-\d+\.(jpe?g|png|webp)$/i.test(a.cover_url);

/** Frekuensi perubahan artikel untuk peta situs: berita baru sering diperbarui, arsip lama jarang. */
export function articleChangeFrequency(publishedAt: string, now = Date.now()): "hourly" | "daily" | "weekly" {
  const age = now - Date.parse(publishedAt);
  if (age < 48 * 3600 * 1000) return "hourly";
  if (age < 7 * 24 * 3600 * 1000) return "daily";
  return "weekly";
}
