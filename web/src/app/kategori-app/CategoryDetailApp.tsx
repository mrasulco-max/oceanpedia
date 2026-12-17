/**
 * Detail kategori di ponsel (/kategori/{slug}, mode app) — tata letak layar "16 Detail Kategori" di
 * OceanPedia App Prototype: hero gelap beranimasi dengan tombol kembali & opsi lain, avatar bulat kategori,
 * nama + deskripsi, tombol Ikuti & Notifikasi, deretan harga instrumen terkait, lalu "Berita Terbaru".
 * Data asli dari API (kategori, artikel, status ikuti, harga). Tanpa iklan.
 */
import Link from "next/link";
import type { CSSProperties } from "react";
import Uicon from "@/lib/Uicon";
import { api, safe } from "@/lib/api";
import type { Category, Instrument, Quote } from "@/lib/types";
import { card, tick, type Card, type Tick } from "../home-app/data";
import { ART, FALLBACK, LABEL } from "./CategoryListApp";
import { FollowRow, ShareButton } from "./CategoryActions";

const INK = "#0B0B0F";
const MUTED = "#6B7280";
const BLUE = "#2A6AE0";
const SOFT = "#F5F7FA";
const UP = "#098551";
const DOWN = "#D92D20";

/** Kelas aset per kategori + urutan instrumen yang diutamakan di deretan harga. */
const CLASS: Record<string, Instrument["asset_class"][]> = { forex: ["forex"], saham: ["equity", "index"], crypto: ["crypto"], komoditas: ["commodity"] };
const PREFER: Record<string, string[]> = {
  forex: ["EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDIDR", "USDCHF"],
  saham: ["AAPL", "NVDA", "MSFT", "TSLA", "AMZN", "META", "GOOGL"],
  crypto: ["BTCUSD", "ETHUSD", "SOLUSD", "BNBUSD", "XRPUSD", "DOGEUSD"],
  komoditas: ["XAUUSD", "WTIUSD", "XAGUSD", "XBRUSD", "NGUSD"],
  default: ["EURUSD", "XAUUSD", "USDIDR", "BTCUSD", "WTIUSD", "AAPL"],
};

export type CategoryDetailData = { cat: Category; label: string; pairs: Tick[]; news: Card[]; next: string | null; following: boolean; loggedIn: boolean };

export async function loadCategoryDetail(cat: Category, opts: { cursor: string; token?: string; loggedIn: boolean }): Promise<CategoryDetailData> {
  const [list, fst, ins] = await Promise.all([
    safe(api.articles({ category: cat.slug, limit: 20, cursor: opts.cursor || undefined }), { data: [], next_cursor: null }),
    opts.loggedIn ? safe(api.followStat("category", cat.slug, opts.token), { following: false, followers: 0 }) : Promise.resolve({ following: false, followers: 0 }),
    safe(api.instruments(), { data: [] }),
  ]);
  const cls = CLASS[cat.slug];
  const prefer = PREFER[cat.slug] ?? PREFER.default!;
  const known = new Map(ins.data.map((i) => [i.symbol, i]));
  const rank = (s: string) => (prefer.includes(s) ? prefer.indexOf(s) : prefer.length);
  const pool = (cls ? ins.data.filter((i) => cls.includes(i.asset_class)) : prefer.map((s) => known.get(s)).filter((i): i is Instrument => !!i))
    .slice()
    .sort((a, b) => rank(a.symbol) - rank(b.symbol) || a.symbol.localeCompare(b.symbol))
    .slice(0, 10);
  const qs = pool.length ? await safe(api.quotes(pool.map((i) => i.symbol)), { data: [] }) : { data: [] };
  const bySym = new Map(qs.data.filter((x) => x.quote).map((x) => [x.instrument.symbol, x.quote as Quote]));
  const pairs = pool.filter((i) => bySym.has(i.symbol)).slice(0, 6).map((i) => tick(i, bySym.get(i.symbol)!));
  const now = Date.now();
  return {
    cat,
    label: LABEL[cat.slug] ?? cat.name,
    pairs,
    news: list.data.map((a) => card(a, now)),
    next: list.next_cursor ?? null,
    following: fst.following,
    loggedIn: opts.loggedIn,
  };
}

const CSS = `
.kd-frame{background:#EEF2F8;min-height:100vh;min-height:100dvh}
.kd{font-family:'Roboto',system-ui,sans-serif;background:#FFFFFF;color:${INK};min-height:100vh;min-height:100dvh;max-width:440px;margin:0 auto;overflow-x:hidden}
@media (min-width:600px){.kd{box-shadow:0 0 0 1px #E3EAF4,0 24px 60px rgba(11,11,15,.12)}}
.kd a{color:inherit;text-decoration:none}
.kd-nav{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:440px;z-index:30}
.kd-x{scrollbar-width:none;-webkit-overflow-scrolling:touch}
.kd-x::-webkit-scrollbar{display:none}
.kd-clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.kd-hero{background:linear-gradient(125deg,#000000 0%,#0B0B12 30%,#1A1C26 50%,#07070B 70%,#000000 100%);background-size:300% 300%;animation:kdShift 14s ease-in-out infinite}
.kd-orb{position:absolute;border-radius:50%;filter:blur(48px);pointer-events:none}
.kd-orb.o1{width:220px;height:220px;left:-60px;top:-50px;background:radial-gradient(circle,rgba(70,78,110,.55),transparent 70%);animation:kdF1 12s ease-in-out infinite}
.kd-orb.o2{width:260px;height:260px;right:-90px;top:10px;background:radial-gradient(circle,rgba(42,106,224,.22),transparent 70%);animation:kdF2 16s ease-in-out infinite}
.kd-orb.o3{width:180px;height:180px;left:120px;bottom:-90px;background:radial-gradient(circle,rgba(255,255,255,.10),transparent 70%);animation:kdF1 18s ease-in-out infinite reverse}
.kd-sheen{position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.06) 50%,transparent 65%);background-size:250% 100%;animation:kdSheen 7s ease-in-out infinite;pointer-events:none}
@keyframes kdShift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
@keyframes kdF1{0%,100%{transform:translate(0,0)}50%{transform:translate(60px,30px)}}
@keyframes kdF2{0%,100%{transform:translate(0,0)}50%{transform:translate(-50px,40px)}}
@keyframes kdSheen{0%{background-position:150% 0}60%,100%{background-position:-50% 0}}
@media (prefers-reduced-motion:reduce){.kd-hero,.kd-orb,.kd-sheen{animation:none}}
html[data-motion="reduce"] .kd-hero,html[data-motion="reduce"] .kd-orb,html[data-motion="reduce"] .kd-sheen{animation:none}
.kd-plus{margin-left:2px;font-size:10px;font-weight:800;color:${INK};background:#FFD43B;padding:2px 6px;border-radius:6px}
`;

const round: CSSProperties = { width: 44, height: 44, borderRadius: 22, background: "rgba(255,255,255,.12)", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" };

function Cover({ src }: { src: string | null }) {
  const st: CSSProperties = { width: 104, height: 104, borderRadius: 18, flexShrink: 0, background: SOFT };
  return src ? <img src={src} alt="" loading="lazy" decoding="async" style={{ ...st, objectFit: "cover" }} /> : <span aria-hidden="true" style={{ ...st, display: "block", background: "linear-gradient(160deg,#E9EEF6,#D5DEEA)" }} />;
}

export default function CategoryDetailApp({ d, navHtml }: { d: CategoryDetailData; navHtml: string }) {
  const art = ART[d.cat.slug] ?? FALLBACK;
  const base = `/kategori/${d.cat.slug}`;
  return (
    <div className="kd-frame">
      <div className="kd">
        {/* eslint-disable-next-line @next/next/no-css-tags, @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400..900&display=swap" precedence="default" />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <main style={{ display: "flex", flexDirection: "column", gap: 18, paddingBottom: "calc(112px + env(safe-area-inset-bottom))" }}>
          {/* Hero gelap beranimasi */}
          <div className="kd-hero" style={{ height: "calc(220px + env(safe-area-inset-top))", position: "relative", overflow: "hidden" }}>
            <span className="kd-orb o1" />
            <span className="kd-orb o2" />
            <span className="kd-orb o3" />
            <span className="kd-sheen" />
            <div style={{ position: "absolute", top: "calc(52px + env(safe-area-inset-top))", left: 20, right: 20, display: "flex", justifyContent: "space-between" }}>
              <Link href="/kategori" aria-label="Kembali ke semua kategori" style={round}>
                <Uicon name="angle-small-left" size={22} />
              </Link>
              <ShareButton title={`${d.label} · OceanPedia`} />
            </div>
          </div>

          {/* Identitas kategori */}
          <div style={{ padding: "0 20px", marginTop: -62, position: "relative", display: "flex", flexDirection: "column", gap: 12 }}>
            <span style={{ width: 96, height: 96, borderRadius: 48, border: "4px solid #FFFFFF", overflow: "hidden", display: "block", boxSizing: "border-box", background: art.art ? "#E9F0FB" : "#FFFFFF", boxShadow: "0 6px 18px rgba(11,11,15,.10)" }}>
              <img src={art.img} alt="" width={88} height={88} style={{ width: "100%", height: "100%", objectFit: art.art ? "contain" : "cover", padding: art.art ? 8 : 0, boxSizing: "border-box" }} />
            </span>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>{d.label}</h1>
            {d.cat.description && <p style={{ margin: 0, fontSize: 15, lineHeight: "22px", color: MUTED }}>{d.cat.description}</p>}
            <FollowRow slug={d.cat.slug} following={d.following} loggedIn={d.loggedIn} />
          </div>

          {/* Harga instrumen terkait */}
          {d.pairs.length > 0 && (
            <div className="kd-x" style={{ display: "flex", gap: 10, overflowX: "auto", padding: "0 20px" }}>
              {d.pairs.map((p) => (
                <Link key={p.sym} href={`/market/${encodeURIComponent(p.sym)}`} style={{ flexShrink: 0, width: 124, borderRadius: 20, background: SOFT, padding: "12px 14px", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: MUTED }}>{p.label}</span>
                  <span style={{ fontSize: 16, fontWeight: 800, color: INK }}>{p.price}</span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: p.pct >= 0 ? UP : DOWN }}>
                    {p.pct >= 0 ? "▲" : "▼"} {p.pctText.replace(/^[+−-]/, "")}
                  </span>
                </Link>
              ))}
            </div>
          )}

          {/* Berita terbaru di kategori ini */}
          <div style={{ margin: "0 20px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: INK }}>Berita Terbaru</h2>
          </div>
          <div style={{ padding: "0 20px", display: "flex", flexDirection: "column", marginTop: -8 }}>
            {d.news.length === 0 && <p style={{ margin: "8px 0", fontSize: 15, color: MUTED }}>Belum ada berita di kategori ini.</p>}
            {d.news.map((c) => (
              <Link key={c.slug} href={`/berita/${c.slug}`} style={{ display: "flex", gap: 14, padding: "12px 0", alignItems: "center" }}>
                <Cover src={c.thumb} />
                <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                    <span style={{ width: 22, height: 22, borderRadius: 11, background: "#EAF1FE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <img src="/img/home/mark-blue.png" alt="" width={12} height={14} style={{ width: 12, height: 14, objectFit: "contain" }} />
                    </span>
                    <span style={{ fontWeight: 600, color: INK }}>OceanPedia</span>
                    <span aria-hidden="true">•</span>
                    <span>{c.ago}</span>
                  </div>
                  <span className="kd-clamp3" style={{ fontSize: 15, lineHeight: "21px", fontWeight: 700, color: INK }}>{c.title}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                    <span style={{ color: BLUE, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>{c.catSlug === d.cat.slug ? d.label : c.cat}</span>
                    <span aria-hidden="true">•</span>
                    <span>{c.read}</span>
                    {c.plus && <span className="kd-plus">PLUS</span>}
                  </div>
                </div>
              </Link>
            ))}
            {d.next && (
              <Link href={`${base}?sebelum=${encodeURIComponent(d.next)}`} style={{ marginTop: 8, height: 48, borderRadius: 24, border: "1.5px solid #ECEEF2", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700, color: INK }}>
                Berita sebelumnya
              </Link>
            )}
          </div>
        </main>
        <div className="kd-nav" dangerouslySetInnerHTML={{ __html: navHtml }} />
      </div>
    </div>
  );
}
