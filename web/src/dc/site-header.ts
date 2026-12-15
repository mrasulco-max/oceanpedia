/**
 * Header situs versi desktop (web) — satu sumber untuk semua halaman pembaca desktop:
 * bilah pengumuman biru (bisa ditutup), baris navigasi putih (logo, menu dengan mega menu,
 * tombol Masuk/Daftar atau menu profil saat masuk). Dipakai papan web (lewat applySiteHeader)
 * dan halaman React desktop (komponen SiteHeader). Tampilan ponsel (mode app) tidak memakai ini.
 *
 * Modul ini murni (tanpa akses server) agar bisa diuji; data diambil di lib/site-header-data.
 */
import { uiconSvg, type UiconName } from "@/lib/uicons";
import type { ArticleCard, Category } from "@/lib/types";

/** Pengumuman di bilah atas. Ganti `id` saat teks berubah agar yang pernah menutup melihatnya lagi. */
export const ANNOUNCEMENT = {
  id: "sim-2026-12",
  text: "Baru: simulasi trading dengan saldo virtual hingga $100.000.",
  link: { label: "Coba sekarang", href: "/simulasi" },
} as const;
/** Cookie penanda pengumuman sudah ditutup (nilai = id pengumuman). */
export const ANN_COOKIE = "ob_ann";

export interface SiteHeaderUser {
  name: string;
  email: string;
  staff: boolean;
}

export interface SiteHeaderShort {
  id: string;
  title: string;
  cover_url: string | null;
  duration_s: number;
}

export interface SiteHeaderData {
  /** Alamat halaman sekarang (mis. "/kategori/saham") untuk menandai menu aktif. */
  path: string;
  user: SiteHeaderUser | null;
  unread: number;
  cats: Category[];
  latest: ArticleCard | null;
  short: SiteHeaderShort | null;
  /** Tampilkan bilah pengumuman (false bila sudah ditutup). */
  announce: boolean;
}

const BLUE = "#2F74EB";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const CHEVRON = `<svg class="obh-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
const ARROW = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;
const CLOSE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>`;
const PLAY = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>`;
const SEARCH = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.9-3.9"/></svg>`;
const BELL = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.6 15.2V10a6.4 6.4 0 0 1 12.8 0v5.2l1.2 1.7a.9.9 0 0 1-.7 1.4H5.1a.9.9 0 0 1-.7-1.4z"/><path d="M9.8 20.6a2.4 2.4 0 0 0 4.4 0"/></svg>`;

/** Ikon kategori: berdasarkan slug, lalu kunci ikon dari CMS, lalu label umum. */
const CAT_ICON_BY_SLUG: Record<string, UiconName> = {
  saham: "chart-histogram",
  komoditas: "stats",
  crypto: "bolt",
  forex: "globe",
  ekonomi: "document",
  analisis: "edit",
  kebijakan: "shield-check",
  edukasi: "journal-alt",
  sponsored: "ad",
};
const CAT_ICON_BY_KEY: Record<string, UiconName> = { bars: "chart-histogram", flag: "stats", bolt: "bolt", globe: "globe", doc: "document", pen: "edit", shield: "shield-check", candle: "chart-candlestick", chart: "chart-line-up" };
const catIcon = (c: Category): UiconName => CAT_ICON_BY_SLUG[c.slug] ?? CAT_ICON_BY_KEY[c.icon] ?? "tags";

type Section = "home" | "berita" | "market" | "short" | "kalender" | "lainnya" | "";
/** Menu yang aktif untuk alamat ini. */
export function activeSection(path: string): Section {
  const p = path.split(/[?#]/)[0] || "/";
  if (p === "/") return "home";
  if (/^\/(berita|kategori|penulis|topik|cari|live)(\/|$)/.test(p)) return "berita";
  if (p.startsWith("/kalender")) return "kalender";
  if (/^\/(market|screener|watchlist|simulasi|jurnal|ai)(\/|$)/.test(p)) return "market";
  if (p.startsWith("/short")) return "short";
  if (/^\/(newsletter|tentang|iklan|bantuan|legal|developer)(\/|$)/.test(p)) return "lainnya";
  return "";
}

interface Item {
  href: string;
  icon: UiconName;
  title: string;
  desc: string;
  badge?: string;
}

function item(it: Item): string {
  return `<a class="obh-it" href="${esc(it.href)}"><span class="obh-ic">${uiconSvg(it.icon, 20)}</span><span class="obh-tx"><span class="obh-tt">${esc(it.title)}${it.badge ? `<span class="obh-badge">${esc(it.badge)}</span>` : ""}</span><span class="obh-ds">${esc(it.desc)}</span></span></a>`;
}

function column(title: string, items: Item[], extra = ""): string {
  return `<div class="obh-col${extra}"><p class="obh-h">${esc(title)}</p><div class="obh-list">${items.map(item).join("")}</div></div>`;
}

function card(title: string, more: { href: string; label: string }, body: string): string {
  return `<div class="obh-card"><div class="obh-card-h"><span class="obh-h">${esc(title)}</span><a class="obh-more" href="${esc(more.href)}">${esc(more.label)}${ARROW}</a></div>${body}</div>`;
}

const nf = new Intl.NumberFormat("id-ID");
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function beritaPanel(d: SiteHeaderData): string {
  const cats = d.cats.length
    ? d.cats
    : (["saham", "komoditas", "crypto", "forex", "ekonomi", "analisis"].map((slug) => ({ id: slug, slug, name: slug[0]!.toUpperCase() + slug.slice(1), description: "", icon: "", article_count: 0 })) as Category[]);
  const items = cats.map((c) => ({ href: `/kategori/${encodeURIComponent(c.slug)}`, icon: catIcon(c), title: c.name, desc: c.description || `Berita ${c.name} terbaru`, badge: c.article_count ? `${nf.format(c.article_count)} artikel` : undefined }));
  const a = d.latest;
  const right = a
    ? card(
        "Berita terbaru",
        { href: `/berita/${encodeURIComponent(a.slug)}`, label: "Baca" },
        `<a class="obh-feat" href="/berita/${encodeURIComponent(a.slug)}"><span class="obh-feat-k">${uiconSvg(catIcon(a.category), 16)}${esc(a.category?.name ?? "Berita")}</span><span class="obh-feat-t">${esc(a.title)}</span>${
          a.cover_url ? `<span class="obh-media"><img src="${esc(a.cover_url)}" alt="${esc(a.cover_alt || a.title)}" loading="lazy" decoding="async"></span>` : ""
        }</a>`,
      )
    : card("Cari berita", { href: "/cari", label: "Cari" }, `<p class="obh-feat-t">Temukan berita saham, komoditas, crypto, dan forex terbaru.</p>`);
  return `<div class="obh-grid obh-grid-wide"><div class="obh-col"><p class="obh-h">Kategori berita</p><div class="obh-list obh-two">${items.map(item).join("")}</div></div>${right}</div>`;
}

function marketPanel(): string {
  const pasar: Item[] = [
    { href: "/market", icon: "chart-line-up", title: "Ringkasan market", desc: "Harga saham AS, crypto, forex, dan komoditas secara langsung." },
    { href: "/screener", icon: "bars-filter", title: "Screener", desc: "Saring aset berdasarkan kenaikan, volume, dan kategori." },
    { href: "/kalender", icon: "calendar", title: "Kalender ekonomi", desc: "Jadwal rilis data dan agenda bank sentral pekan ini." },
    { href: "/watchlist", icon: "eye", title: "Watchlist", desc: "Pantau aset pilihanmu di satu tempat." },
  ];
  const alat: Item[] = [
    { href: "/simulasi", icon: "chart-candlestick", title: "Simulasi trading", desc: "Latih strategi dengan uang virtual, tanpa risiko.", badge: "Baru" },
    { href: "/ai", icon: "sparkles", title: "Aurora AI", desc: "Tanya apa saja soal pasar dan berita hari ini." },
    { href: "/jurnal", icon: "journal-alt", title: "Jurnal trading", desc: "Catat setiap transaksi dan evaluasi hasilnya." },
    { href: "/live", icon: "signal-stream", title: "Live", desc: "Liputan langsung saat pasar bergerak cepat." },
  ];
  const bars = [38, 52, 44, 63, 57, 72, 66, 84, 78, 92];
  const chart = `<span class="obh-media obh-sim" aria-hidden="true"><span class="obh-sim-bars">${bars.map((h, i) => `<i style="height:${h}%;${i % 3 === 2 ? "opacity:.55" : ""}"></i>`).join("")}</span><span class="obh-sim-pill">SIMULASI · UANG VIRTUAL</span></span>`;
  const right = card(
    "Simulasi trading",
    { href: "/simulasi", label: "Coba" },
    `<a class="obh-feat" href="/simulasi"><span class="obh-feat-k">${uiconSvg("chart-candlestick", 16)}Paper trading</span><span class="obh-feat-t">Mulai dengan saldo virtual hingga $100.000 dan leverage sampai 1:2000, langsung dari grafik market.</span>${chart}</a>`,
  );
  return `<div class="obh-grid">${column("Pasar", pasar)}${column("Alat trading", alat)}${right}</div>`;
}

function lainnyaPanel(d: SiteHeaderData): string {
  const sumber: Item[] = [
    { href: "/newsletter", icon: "envelope", title: "Newsletter", desc: "Ringkasan pasar pilihan redaksi, langsung ke email." },
    { href: "/developer", icon: "database", title: "API berita", desc: "Tarik berita Ocean Pedia ke aplikasi atau situsmu." },
    { href: "/bantuan", icon: "interrogation", title: "Pusat bantuan", desc: "Jawaban untuk pertanyaan seputar akun dan fitur." },
    { href: "/legal", icon: "shield-check", title: "Legal", desc: "Syarat & ketentuan, kebijakan privasi, dan disclaimer." },
  ];
  const perusahaan: Item[] = [
    { href: "/tentang", icon: "info", title: "Tentang kami", desc: "Cerita, misi, dan tim di balik OceanBird." },
    { href: "/tentang#redaksi", icon: "users", title: "Redaksi", desc: "Kenali editor dan penulis kami." },
    { href: "/iklan", icon: "ad", title: "Pasang iklan", desc: "Jangkau investor dan trader Indonesia." },
    { href: "/bantuan#kontak", icon: "comment-alt", title: "Kontak", desc: "Hubungi tim kami untuk kerja sama atau masukan." },
  ];
  const s = d.short;
  const right = s
    ? card(
        "Ocean Short",
        { href: "/short", label: "Semua video" },
        `<a class="obh-feat" href="/short?v=${encodeURIComponent(s.id)}"><span class="obh-feat-k">${uiconSvg("clapperboard-play", 16)}Video terbaru</span><span class="obh-feat-t">${esc(s.title)}</span><span class="obh-media${s.cover_url ? "" : " obh-media-empty"}">${
          s.cover_url ? `<img src="${esc(s.cover_url)}" alt="" loading="lazy" decoding="async">` : ""
        }<span class="obh-play">${PLAY}</span>${s.duration_s ? `<span class="obh-dur">${mmss(s.duration_s)}</span>` : ""}</span></a>`,
      )
    : card("Newsletter", { href: "/newsletter", label: "Daftar" }, `<a class="obh-feat" href="/newsletter"><span class="obh-feat-k">${uiconSvg("envelope", 16)}Gratis</span><span class="obh-feat-t">Dapatkan ringkasan pasar pilihan redaksi setiap pagi di email kamu.</span></a>`);
  return `<div class="obh-grid">${column("Sumber daya", sumber)}${column("Perusahaan", perusahaan)}${right}</div>`;
}

function initialsOf(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "?";
}

function accountArea(d: SiteHeaderData): string {
  const search = `<a class="obh-icon" href="/cari" aria-label="Cari">${SEARCH}</a>`;
  if (!d.user) {
    return `${search}<a class="obh-btn obh-btn-o" href="/masuk">Masuk</a><a class="obh-btn obh-btn-s" href="/daftar">Daftar</a>`;
  }
  const u = d.user;
  const bell = `<a class="obh-icon" href="/notifikasi" aria-label="${d.unread ? `Notifikasi, ${d.unread} baru` : "Notifikasi"}">${BELL}${d.unread ? `<span class="obh-dot"></span>` : ""}</a>`;
  const link = (href: string, icon: UiconName, label: string) => `<a class="obh-mi" href="${href}">${uiconSvg(icon, 18)}${label}</a>`;
  const menu = `<div class="obh-me-panel" role="menu"><div class="obh-me-h"><span class="obh-av obh-av-l">${esc(initialsOf(u.name || u.email))}</span><span class="obh-me-id"><b>${esc(u.name || "Akun saya")}</b><span>${esc(u.email)}</span></span></div>${link("/akun", "user", "Akun saya")}${link("/watchlist", "eye", "Watchlist")}${link("/simulasi", "chart-candlestick", "Portofolio simulasi")}${link("/notifikasi", "bell", "Notifikasi")}${link("/pengaturan", "settings", "Pengaturan")}${
    u.staff ? link("/admin", "apps", "Panel redaksi") : ""
  }<span class="obh-sep"></span><a class="obh-mi" href="/" data-logout="/">${uiconSvg("sign-out-alt", 18)}Keluar</a></div>`;
  return `${search}${bell}<div class="obh-dd obh-me"><a class="obh-me-btn" href="/akun" aria-haspopup="true" aria-label="Menu akun"><span class="obh-av">${esc(initialsOf(u.name || u.email))}</span>${CHEVRON}</a>${menu}</div>`;
}

/** Markup lengkap header desktop (pengumuman + navigasi + mega menu) beserta gayanya. */
export function siteHeaderHtml(d: SiteHeaderData): string {
  const on = activeSection(d.path);
  const cur = (s: Section) => (on === s ? ' aria-current="page" data-on' : "");
  const link = (s: Section, href: string, label: string) => `<a class="obh-nl" href="${href}"${cur(s)}>${label}</a>`;
  const dd = (s: Section, href: string, label: string, panel: string) =>
    `<div class="obh-dd"><a class="obh-nl" href="${href}" aria-haspopup="true"${cur(s)}>${label}${CHEVRON}</a><div class="obh-panel" role="menu"><div class="obh-in">${panel}</div></div></div>`;
  const ann = d.announce
    ? `<div class="obh-ann" data-obh-ann="${ANNOUNCEMENT.id}"><p><b>${esc(ANNOUNCEMENT.text)}</b><a href="${ANNOUNCEMENT.link.href}">${esc(ANNOUNCEMENT.link.label)}${ARROW}</a></p><button type="button" class="obh-x" data-obh-ann-close="${ANNOUNCEMENT.id}" aria-label="Tutup pengumuman">${CLOSE}</button></div>`
    : "";
  const nav = `<header class="obh-bar"><div class="obh-in obh-row"><a class="obh-logo" href="/" aria-label="OceanBird beranda"><img src="/logo.png" alt="OceanBird" width="132" height="28"></a><nav class="obh-nav" aria-label="Navigasi utama">${link("home", "/", "Beranda")}${dd(
    "berita",
    "/kategori/saham",
    "Berita",
    beritaPanel(d),
  )}${dd("market", "/market", "Market", marketPanel())}${link("short", "/short", "Ocean Short")}${link("kalender", "/kalender", "Kalender")}${dd("lainnya", "/tentang", "Lainnya", lainnyaPanel(d))}</nav><div class="obh-act">${accountArea(d)}</div></div></header>`;
  return `<div class="obh" data-obh><style>${SITE_HEADER_CSS}</style>${ann}${nav}</div>`;
}

/**
 * Papan web: bilah atas lama (tanggal, status bursa, email) + header lama diganti header baru.
 * Pembungkus atas dinaikkan z-index-nya agar mega menu menutupi isi halaman.
 */
export function applySiteHeader(html: string, d: SiteHeaderData): string {
  const start = html.indexOf('<div style="height: 36px; border-bottom: 1px solid #E3EAF4; background: #FFFFFF">');
  const hs = html.indexOf("<header");
  const at = start >= 0 && start < hs ? start : hs;
  if (at < 0) return html;
  const end = html.indexOf("</header>", at);
  if (end < 0) return html;
  const before = html.slice(0, at).replace(/<div style="flex: none; position: relative; z-index: 2">(\s*)$/, '<div style="flex: none; position: relative; z-index: 30">$1');
  return before + siteHeaderHtml(d) + html.slice(end + "</header>".length);
}

export const SITE_HEADER_CSS = `
.obh{position:relative;z-index:30;font-family:Roboto,Arial,sans-serif;color:#0B0B0F;-webkit-font-smoothing:antialiased}
.obh *,.obh *::before,.obh *::after{box-sizing:border-box}
.obh a{text-decoration:none;color:inherit}
.obh-in{width:100%;max-width:1280px;margin:0 auto}
.obh-ann{position:relative;display:flex;align-items:center;justify-content:center;min-height:44px;padding:8px 64px;background:${BLUE};color:#FFFFFF;font-size:14px;line-height:20px}
.obh-ann p{margin:0;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 10px;text-align:center}
.obh-ann b{font-weight:600}
.obh-ann a{display:inline-flex;align-items:center;gap:2px;color:rgba(255,255,255,.86);text-decoration:underline;text-decoration-style:dotted;text-underline-offset:4px}
.obh-ann a:hover{color:#FFFFFF}
.obh-x{position:absolute;right:20px;top:50%;transform:translateY(-50%);width:36px;height:36px;display:flex;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:#FFFFFF;cursor:pointer;padding:0}
.obh-x:hover{background:rgba(255,255,255,.14)}
html.obh-ann-off .obh-ann{display:none}
.obh-bar{position:relative;background:#FFFFFF;border-bottom:1px solid #E3EAF4}
.obh-row{display:flex;align-items:center;height:72px;white-space:nowrap}
.obh-logo{flex:none;display:flex;align-items:center;margin-right:28px}
.obh-logo img{height:28px;width:auto;display:block}
.obh-nav{display:flex;align-items:center;height:100%;gap:2px}
.obh-dd{height:100%;display:flex;align-items:center}
.obh-nl{height:40px;display:flex;align-items:center;gap:4px;padding:0 12px;border-radius:8px;font-size:15px;font-weight:600;color:#1D2433;transition:color .15s,background .15s}
.obh-nl:hover,.obh-dd:hover>.obh-nl,.obh-dd:focus-within>.obh-nl{color:${BLUE};background:#F2F7FF}
.obh-nl[data-on]{color:${BLUE}}
.obh-chev{flex:none;color:#8A94A6;transition:transform .2s}
.obh-dd:hover>.obh-nl .obh-chev,.obh-dd:focus-within>.obh-nl .obh-chev{transform:rotate(180deg);color:${BLUE}}
.obh-panel{position:absolute;left:0;right:0;top:100%;background:#FFFFFF;border-top:1px solid #E3EAF4;border-bottom:1px solid #E3EAF4;box-shadow:0 24px 48px -12px rgba(16,24,40,.18);white-space:normal;opacity:0;visibility:hidden;transform:translateY(-6px);transition:opacity .16s ease,transform .16s ease,visibility 0s linear .16s;pointer-events:none}
.obh-dd:hover>.obh-panel,.obh-dd:focus-within>.obh-panel{opacity:1;visibility:visible;transform:none;transition:opacity .16s ease,transform .16s ease;pointer-events:auto}
html.obh-shut .obh-panel,html.obh-shut .obh-me-panel{opacity:0!important;visibility:hidden!important;pointer-events:none!important}
.obh-panel>.obh-in{padding:32px 0 36px}
.obh-grid{display:grid;grid-template-columns:1fr 1fr 400px;gap:32px;align-items:start}
.obh-grid-wide{grid-template-columns:1fr 400px}
.obh-h{margin:0 0 12px 12px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#5F6B7D}
.obh-list{display:flex;flex-direction:column;gap:4px}
.obh-two{display:grid;grid-template-columns:1fr 1fr;gap:4px 24px}
.obh-two .obh-ds{-webkit-line-clamp:1}
.obh-it{display:flex;gap:14px;padding:12px;border-radius:10px;transition:background .15s}
.obh-it:hover,.obh-it:focus-visible{background:#F6F8FC;outline:none}
.obh-ic{flex:none;width:24px;height:24px;display:flex;align-items:center;justify-content:center;color:#5F6B7D;margin-top:-1px}
.obh-it:hover .obh-ic{color:${BLUE}}
.obh-tx{display:flex;flex-direction:column;gap:4px;min-width:0}
.obh-tt{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:600;line-height:22px;color:#0B0B0F}
.obh-badge{display:inline-flex;align-items:center;height:22px;padding:0 8px;border:1px solid #D5DCE8;border-radius:6px;font-size:12px;font-weight:500;color:#344054;background:#FFFFFF}
.obh-ds{font-size:14px;line-height:20px;color:#5F6B7D;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.obh-card{background:#F6F8FC;border-radius:16px;padding:24px}
.obh-card-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.obh-card-h .obh-h{margin:0}
.obh-more{display:inline-flex;align-items:center;gap:2px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${BLUE}}
.obh-more:hover{text-decoration:underline}
.obh-feat{display:flex;flex-direction:column;gap:8px}
.obh-feat-k{display:flex;align-items:center;gap:6px;font-size:15px;font-weight:700;color:#0B0B0F}
.obh-feat-k svg{color:${BLUE}}
.obh-feat-t{margin:0;font-size:14px;line-height:21px;color:#5F6B7D;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.obh-feat:hover .obh-feat-t{color:#0B0B0F}
.obh-media{position:relative;display:block;margin-top:12px;aspect-ratio:16/9;border-radius:12px;overflow:hidden;background:#E3EAF4}
.obh-media img{width:100%;height:100%;object-fit:cover;display:block;transition:transform .35s ease}
.obh-feat:hover .obh-media img{transform:scale(1.04)}
.obh-media-empty{background:linear-gradient(135deg,#1E4FBF,${BLUE})}
.obh-play{position:absolute;left:16px;bottom:16px;width:44px;height:44px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.28);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);color:#FFFFFF;border:1px solid rgba(255,255,255,.45)}
.obh-dur{position:absolute;right:12px;bottom:12px;padding:2px 8px;border-radius:6px;background:rgba(11,11,15,.6);color:#FFFFFF;font-size:12px;font-weight:500}
.obh-sim{background:linear-gradient(135deg,#1E4FBF 0%,${BLUE} 55%,#63A4FA 100%)}
.obh-sim-bars{position:absolute;left:20px;right:20px;bottom:20px;top:44px;display:flex;align-items:flex-end;gap:8px}
.obh-sim-bars i{flex:1;border-radius:4px 4px 2px 2px;background:rgba(255,255,255,.9)}
.obh-sim-pill{position:absolute;left:16px;top:14px;padding:3px 10px;border-radius:999px;background:rgba(255,255,255,.2);color:#FFFFFF;font-size:11px;font-weight:600;letter-spacing:.04em}
.obh-act{flex:1;display:flex;align-items:center;justify-content:flex-end;gap:8px}
.obh-icon{position:relative;width:40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#344054}
.obh-icon:hover{background:#F6F8FC;color:${BLUE}}
.obh-dot{position:absolute;top:8px;right:9px;width:8px;height:8px;border-radius:999px;background:#EF4444;border:2px solid #FFFFFF}
.obh-btn{height:42px;display:inline-flex;align-items:center;padding:0 18px;border-radius:10px;font-size:15px;font-weight:600;transition:background .15s,border-color .15s,box-shadow .15s}
.obh-btn-o{border:1px solid #D5DCE8;background:#FFFFFF;color:#1D2433;box-shadow:0 1px 2px rgba(16,24,40,.05)}
.obh-btn-o:hover{background:#F6F8FC}
.obh-btn-s{margin-left:4px;border:1px solid ${BLUE};background:${BLUE};color:#FFFFFF!important;box-shadow:0 1px 2px rgba(16,24,40,.05)}
.obh-btn-s:hover{background:#2563EB;border-color:#2563EB}
.obh-me{position:relative}
.obh-me-btn{display:flex;align-items:center;gap:4px;height:42px;padding:0 6px 0 4px;border-radius:999px}
.obh-me-btn:hover{background:#F6F8FC}
.obh-av{flex:none;width:34px;height:34px;border-radius:999px;background:${BLUE};color:#FFFFFF;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600}
.obh-av-l{width:40px;height:40px;font-size:14px}
.obh-me-panel{position:absolute;right:0;top:calc(100% - 10px);width:280px;padding:8px;background:#FFFFFF;border:1px solid #E3EAF4;border-radius:14px;box-shadow:0 20px 40px -12px rgba(16,24,40,.2);white-space:normal;opacity:0;visibility:hidden;transform:translateY(-6px);transition:opacity .16s ease,transform .16s ease,visibility 0s linear .16s}
.obh-me:hover>.obh-me-panel,.obh-me:focus-within>.obh-me-panel{opacity:1;visibility:visible;transform:none;transition:opacity .16s ease,transform .16s ease}
.obh-me:hover .obh-chev,.obh-me:focus-within .obh-chev{transform:rotate(180deg)}
.obh-me-h{display:flex;align-items:center;gap:12px;padding:10px 10px 14px;margin-bottom:6px;border-bottom:1px solid #E3EAF4}
.obh-me-id{display:flex;flex-direction:column;min-width:0}
.obh-me-id b{font-size:14px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.obh-me-id span{font-size:13px;color:#5F6B7D;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.obh-mi{display:flex;align-items:center;gap:12px;height:40px;padding:0 10px;border-radius:8px;font-size:14px;font-weight:500;color:#1D2433}
.obh-mi svg{color:#5F6B7D}
.obh-mi:hover{background:#F6F8FC;color:${BLUE}}
.obh-mi:hover svg{color:${BLUE}}
.obh-sep{display:block;height:1px;margin:6px 0;background:#E3EAF4}
@media (prefers-reduced-motion:reduce){.obh-panel,.obh-me-panel,.obh-chev,.obh-media img{transition:none!important}}
.obh-page{position:sticky;top:0;z-index:40}
.obh-page.obh-static{position:relative}
.obh-shell{height:100dvh;display:flex;flex-direction:column;overflow:hidden}
.obh-shell>.obh-page{flex:none}
.obh-shell>.obh-fill{flex:1;min-height:0;display:flex;flex-direction:column}
.obh-shell>.obh-fill>*{flex:1;min-height:0;height:auto!important}
.obh-page .obh-in{max-width:1344px;padding-left:32px;padding-right:32px}
.obh-page .obh-panel>.obh-in{padding-top:32px;padding-bottom:36px}
`;
