/**
 * Detail berita di ponsel (/berita/{slug}, mode app) — tata letak layar "13 Detail Berita" di OceanPedia App
 * Prototype: foto sampul besar, lembar putih membulat berisi penulis + waktu + kategori, judul, kartu
 * Ringkasan Aurora AI (PLUS), isi berita dengan kartu aset terkait, kartu komentar, lalu Berita Terkait.
 * Tombol kembali/simpan/bagikan melayang di atas. Data asli dari API; tanpa iklan dan tanpa navigasi bawah.
 */
import Link from "next/link";
import type { CSSProperties } from "react";
import Uicon from "@/lib/Uicon";
import { api, safe } from "@/lib/api";
import { richParagraph } from "@/dc/richtext";
import type { AIAnalysis, Article } from "@/lib/types";
import { ago, card, sized, tick, type Card, type Tick } from "../home-app/data";
import { TopBar, Comments, type CommentItem } from "./ArticleActions";

const INK = "#0B0B0F";
const MUTED = "#6B7280";
const BLUE = "#2A6AE0";
const LINE = "#ECEEF2";
const SOFT = "#F5F7FA";
const UP = "#098551";
const DOWN = "#D92D20";

export type ArticleAppData = {
  a: Article;
  cover: string | null;
  paras: string[];
  ai: { text: string; href: string; locked: boolean } | null;
  asset: (Tick & { spark: number[] }) | null;
  comments: CommentItem[];
  related: Card[];
  saved: boolean;
  loggedIn: boolean;
};

export async function loadArticleApp(a: Article, o: { plus: boolean; token?: string; loggedIn: boolean; bookmarked: boolean }): Promise<ArticleAppData> {
  const sym = (a.symbols ?? [])[0];
  const [related, ai, cm, info, cs] = await Promise.all([
    safe(api.related(a.slug), { data: [] }),
    o.plus ? safe(api.articleAI(a.slug, o.token), null) : Promise.resolve(null as AIAnalysis | null),
    safe(api.comments(a.slug), { data: [] }),
    sym ? safe(api.instrument(sym), null) : Promise.resolve(null),
    sym ? safe(api.candles(sym, "1day", 20), { symbol: sym, interval: "1day", data: [] }) : Promise.resolve(null),
  ]);
  const now = Date.now();
  // Kartu Aurora AI: Plus → kalimat inti analisis (atau ringkasan yang ada); akun lain → ajakan berlangganan.
  const aiCard = o.plus
    ? { text: ai?.inti || a.ai_summary || "Analisis AI berita ini sedang disiapkan. Buka untuk melihat analisis lengkap.", href: `/plus/analisis?a=${encodeURIComponent(a.slug)}`, locked: false }
    : { text: "Ringkasan AI, sentimen, dan level penting berita ini khusus pelanggan OceanPedia Plus.", href: "/plus", locked: true };
  const asset = info?.quote ? { ...tick(info.instrument, info.quote), spark: (cs?.data ?? []).map((c) => c.c) } : null;
  // Komentar: induk terbaru dulu, balasan tepat di bawah induknya.
  const all = cm.data;
  const roots = all.filter((c) => !c.parent_id).sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
  const comments: CommentItem[] = [];
  for (const r of roots) {
    comments.push({ id: r.id, name: r.user_name || "Pembaca", body: r.body, ago: ago(r.created_at, now), reply: false });
    for (const c of all.filter((x) => x.parent_id === r.id).sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at))) comments.push({ id: c.id, name: c.user_name || "Pembaca", body: c.body, ago: ago(c.created_at, now), reply: true });
  }
  return {
    a,
    cover: sized(a.cover_url, 960),
    paras: a.locked ? [] : a.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean),
    ai: aiCard,
    asset,
    comments,
    related: related.data.filter((x) => x.slug !== a.slug).slice(0, 4).map((x) => card(x, now)),
    saved: o.bookmarked,
    loggedIn: o.loggedIn,
  };
}

const CSS = `
.ba-frame{background:#EEF2F8;min-height:100vh;min-height:100dvh}
.ba{font-family:'Roboto',system-ui,sans-serif;background:#FFFFFF;color:${INK};min-height:100vh;min-height:100dvh;max-width:440px;margin:0 auto;overflow-x:hidden;position:relative}
@media (min-width:600px){.ba{box-shadow:0 0 0 1px #E3EAF4,0 24px 60px rgba(11,11,15,.12)}}
.ba a{color:inherit;text-decoration:none}
.ba-body{margin:0;font-size:16px;line-height:27px;color:#2B2F38;overflow-wrap:anywhere}
.ba-body a{color:${BLUE} !important}
.ba-clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ba-plus{font-size:10px;font-weight:800;color:${INK};background:#FFD43B;padding:3px 7px;border-radius:6px}
`;

function Spark({ pts, up }: { pts: number[]; up: boolean }) {
  if (pts.length < 2) return <span style={{ width: 72 }} aria-hidden="true" />;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${((i / (pts.length - 1)) * 72).toFixed(1)} ${(26 - ((v - min) / span) * 24).toFixed(1)}`).join(" ");
  return (
    <svg width="72" height="28" viewBox="0 0 72 28" fill="none" aria-hidden="true">
      <path d={d} stroke={up ? UP : DOWN} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Thumb({ src }: { src: string | null }) {
  const st: CSSProperties = { width: 92, height: 92, borderRadius: 18, flexShrink: 0, background: SOFT };
  return src ? <img src={src} alt="" loading="lazy" decoding="async" style={{ ...st, objectFit: "cover" }} /> : <span aria-hidden="true" style={{ ...st, display: "block", background: "linear-gradient(160deg,#E9EEF6,#D5DEEA)" }} />;
}

export default function ArticleApp({ d }: { d: ArticleAppData }) {
  const a = d.a;
  const author = a.author?.name || a.author_name || "OceanPedia";
  const authorSlug = a.author?.slug || a.author_slug;
  const avatar = a.author?.avatar_url;
  const read = `${Math.max(1, a.reading_minutes || 1)} mnt baca`;
  // Kartu aset terkait disisipkan setelah paragraf kedua (seperti prototype), atau di akhir isi yang pendek.
  const assetAt = Math.min(2, d.paras.length);
  const Asset = d.asset ? (
    <Link href={`/market/${encodeURIComponent(d.asset.sym)}`} style={{ borderRadius: 20, border: `1.5px solid ${LINE}`, padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <span style={{ fontSize: 12, color: MUTED }}>Aset terkait</span>
        <span style={{ fontSize: 16, fontWeight: 800 }}>{d.asset.label}</span>
      </span>
      <Spark pts={d.asset.spark} up={d.asset.pct >= 0} />
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
        <span style={{ fontSize: 16, fontWeight: 800 }}>{d.asset.price}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: d.asset.pct >= 0 ? UP : DOWN }}>
          {d.asset.pct >= 0 ? "▲" : "▼"} {d.asset.pctText.replace(/^[+−-]/, "")}
        </span>
      </span>
    </Link>
  ) : null;
  const P = (p: string, i: number) => <p key={i} className="ba-body" dangerouslySetInnerHTML={{ __html: richParagraph(p) }} />;

  return (
    <div className="ba-frame">
      <div className="ba">
        {/* eslint-disable-next-line @next/next/no-css-tags, @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400..900&display=swap" precedence="default" />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <TopBar slug={a.slug} title={a.title} saved={d.saved} loggedIn={d.loggedIn} />
        <article style={{ display: "flex", flexDirection: "column", paddingBottom: "calc(24px + env(safe-area-inset-bottom))" }}>
          {/* Foto sampul */}
          <div style={{ height: 380, position: "relative", background: "linear-gradient(160deg,#1A1C26,#0B0B12)" }}>
            {d.cover && <img src={d.cover} alt={a.cover_alt || a.title} fetchPriority="high" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
          </div>

          {/* Lembar isi */}
          <div style={{ marginTop: -32, borderRadius: "32px 32px 0 0", background: "#FFFFFF", position: "relative", padding: "24px 20px 40px", display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Link href={authorSlug ? `/penulis/${encodeURIComponent(authorSlug)}` : "/"} aria-label={`Profil ${author}`} style={{ width: 48, height: 48, borderRadius: 24, background: BLUE, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden" }}>
                {avatar ? <img src={avatar} alt="" width={48} height={48} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <img src="/img/home/mark-white.png" alt="" width={20} height={27} style={{ width: 20, height: 27, objectFit: "contain" }} />}
              </Link>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <Link href={authorSlug ? `/penulis/${encodeURIComponent(authorSlug)}` : "/"} style={{ fontSize: 16, fontWeight: 800 }}>
                  {author}
                </Link>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED, flexWrap: "wrap" }}>
                  <time dateTime={a.published_at}>{ago(a.published_at)}</time>
                  <span aria-hidden="true">•</span>
                  <span>{read}</span>
                  {a.category?.slug && (
                    <>
                      <span aria-hidden="true">•</span>
                      <Link href={`/kategori/${encodeURIComponent(a.category.slug)}`} style={{ color: BLUE, fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}>
                        {a.category.name}
                      </Link>
                    </>
                  )}
                </div>
              </div>
            </div>

            <h1 style={{ margin: 0, fontSize: 27, lineHeight: "35px", fontWeight: 800 }}>{a.title}</h1>

            {/* Ringkasan Aurora AI */}
            {d.ai && (
              <Link href={d.ai.href} style={{ borderRadius: 22, background: "#EAF1FE", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ width: 34, height: 34, borderRadius: 11, background: BLUE, color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <Uicon name="sparkles" size={18} />
                  </span>
                  <span style={{ fontSize: 15, fontWeight: 800 }}>Ringkasan Aurora AI</span>
                  <span className="ba-plus" style={{ marginLeft: "auto" }}>PLUS</span>
                </span>
                <span className="ba-clamp3" style={{ fontSize: 14, lineHeight: "21px", color: "#3B3F48" }}>{d.ai.text}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, fontWeight: 700, color: BLUE }}>
                  {d.ai.locked ? "Berlangganan Plus" : "Lihat analisis lengkap"} <Uicon name="arrow-right" size={16} />
                </span>
              </Link>
            )}

            {/* Isi berita */}
            {a.locked ? (
              <>
                <p className="ba-body">{a.excerpt}</p>
                {Asset}
                <Link href="/plus" style={{ borderRadius: 20, background: INK, color: "#FFFFFF", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800 }}>
                    <span className="ba-plus">PLUS</span> Berita khusus pelanggan
                  </span>
                  <span style={{ fontSize: 14, lineHeight: "20px", color: "rgba(255,255,255,.8)" }}>Berlangganan OceanPedia Plus untuk membaca berita ini sampai selesai.</span>
                </Link>
              </>
            ) : (
              <>
                {d.paras.slice(0, assetAt).map(P)}
                {Asset}
                {d.paras.slice(assetAt).map((p, i) => P(p, i + assetAt))}
              </>
            )}

            <Comments slug={a.slug} items={d.comments} loggedIn={d.loggedIn} />

            {d.related.length > 0 && (
              <>
                <h2 style={{ margin: "6px 0 0", fontSize: 20, fontWeight: 800 }}>Berita Terkait</h2>
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {d.related.map((c) => (
                    <Link key={c.slug} href={`/berita/${c.slug}`} style={{ display: "flex", gap: 14, padding: "12px 0", alignItems: "center" }}>
                      <Thumb src={c.thumb} />
                      <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
                        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                          <span style={{ width: 22, height: 22, borderRadius: 11, background: "#EAF1FE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                            <img src="/img/home/mark-blue.png" alt="" width={12} height={14} style={{ width: 12, height: 14, objectFit: "contain" }} />
                          </span>
                          <span style={{ fontWeight: 600, color: INK }}>OceanPedia</span>
                          <span aria-hidden="true">•</span>
                          <span>{c.ago}</span>
                        </span>
                        <span className="ba-clamp3" style={{ fontSize: 15, lineHeight: "21px", fontWeight: 700, color: INK }}>{c.title}</span>
                        <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                          <span style={{ color: BLUE, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>{c.cat}</span>
                          <span aria-hidden="true">•</span>
                          <span>{c.read}</span>
                          {c.plus && <span className="ba-plus">PLUS</span>}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </div>
        </article>
      </div>
    </div>
  );
}
