import "server-only";
import { cookies } from "next/headers";
import { api, safe } from "./api";
import { getUnread } from "./me";
import type { SessionUser } from "./session";
import type { ArticleCard, Category } from "./types";
import { shortMedia } from "./short-media";
import { ANN_COOKIE, ANNOUNCEMENT, type SiteHeaderData } from "@/dc/site-header";

/**
 * Data header desktop: kategori, berita terbaru & Ocean Short terbaru (kartu sorotan mega menu),
 * jumlah notifikasi belum dibaca, dan status bilah pengumuman (cookie). Semua di-cache API (ISR).
 */
export async function siteHeaderData(
  path: string,
  user: SessionUser | null,
  pre: { cats?: Category[]; latest?: ArticleCard | null; unread?: number } = {},
): Promise<SiteHeaderData> {
  const [cats, latest, shorts, unread, jar] = await Promise.all([
    pre.cats ?? safe(api.categories(), { data: [] }).then((r) => r.data),
    pre.latest !== undefined ? pre.latest : safe(api.articles({ limit: 1 }), { data: [] }).then((r) => r.data[0] ?? null),
    safe(api.shorts(), { data: [] }),
    pre.unread ?? (user ? safe(getUnread(), 0) : 0),
    cookies(),
  ]);
  // Sampul Short: gambar sampul, atau thumbnail platform (YouTube dll.) bila sampul kosong.
  const withPoster = shorts.data.map((x) => ({ ...x, poster: shortMedia(x.video_url, x.cover_url).poster }));
  const s = withPoster.find((x) => x.poster) ?? withPoster[0] ?? null;
  return {
    path,
    user: user ? { name: user.full_name || "", email: user.email, staff: !!user.is_staff } : null,
    unread,
    cats,
    latest,
    short: s ? { id: s.id, title: s.title, cover_url: s.poster, duration_s: s.duration_s } : null,
    announce: jar.get(ANN_COOKIE)?.value !== ANNOUNCEMENT.id,
  };
}
