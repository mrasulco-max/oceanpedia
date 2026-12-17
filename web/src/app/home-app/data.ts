import "server-only";
import { api, safe } from "@/lib/api";
import { coinLogo } from "@/dc/kit";
import type { ArticleCard, EconomicEvent, Instrument, Quote } from "@/lib/types";
import type { ShortRow } from "@/dc/newsroom-bind";
import { shortMedia } from "@/lib/short-media";

/**
 * Data Beranda ponsel (mode app) — tata letak "12 Beranda" dari OceanPedia App Prototype.
 * Semua isi dari API OceanPedia: berita, harga (Twelve Data/Binance), kalender ekonomi, Ocean Short.
 */

export type Card = {
  slug: string;
  title: string;
  /** Foto sampul ukuran kartu besar (≈640 px) dan miniatur (≈240 px). */
  img: string | null;
  thumb: string | null;
  cat: string;
  catSlug: string;
  ago: string;
  read: string;
  plus: boolean;
  breaking: boolean;
};
export type Tick = { sym: string; label: string; short: string; name: string; price: string; pct: number; pctText: string; icon: string; vol: string };
export type Agenda = { time: string; day: string; cur: string; curBg: string; title: string; sub: string; impact: 1 | 2 | 3; href: string };
export type ShortCard = { id: string; title: string; dur: string; poster: string | null; video: string | null };
export type StockTab = { sym: string; icon: string | null; pct: string; up: boolean; news: Card[] };
export type Channel = { label: string; href: string; img: string; kind: "mark" | "art" | "photo" };

export type HomeAppData = {
  greeting: string;
  initials: string | null;
  unread: number;
  channels: Channel[];
  breaking: Card[];
  market: Tick[];
  todayLabel: string;
  today: Card[];
  agendaSub: string;
  agenda: Agenda[];
  gainers: Tick[];
  losers: Tick[];
  trading: Tick[];
  stockAll: Card[];
  stockTabs: StockTab[];
  crypto: { coins: Tick[]; news: (Card & { coin: string | null; coinIcon: string | null })[] };
  shorts: ShortCard[];
  analysis: Card[];
  latest: Card[];
};

const TZ = "Asia/Jakarta";
const MEDIA_RE = /^https:\/\/[a-z0-9.-]+\/(?:v1\/)?media\/[0-9a-f-]{36}$/i;

/** Versi kecil dari berkas media OceanPedia (CDN membuat ?w=…); URL lain apa adanya. */
export function sized(src: string | null, w: number): string | null {
  if (!src) return null;
  return MEDIA_RE.test(src) ? `${src}?w=${w}` : src;
}

export function ago(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (m < 1) return "Baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d} hari lalu`;
  return new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short" }).format(new Date(iso));
}

export function card(a: ArticleCard, now: number): Card {
  return {
    slug: a.slug,
    title: a.title,
    img: sized(a.cover_url, 640),
    thumb: sized(a.cover_url, 240),
    cat: a.category?.name ?? "Berita",
    catSlug: a.category?.slug ?? "",
    ago: ago(a.published_at, now),
    read: `${Math.max(1, a.reading_minutes || 1)} mnt baca`,
    plus: !!a.is_premium,
    breaking: !!a.is_breaking,
  };
}

/* ── Harga ─────────────────────────────────────────────────────────────── */

const CUR: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", AUD: "A$", IDR: "Rp", SGD: "S$", CHF: "₣", CAD: "C$" };
const CLS_BG: Record<string, string> = { forex: "#2A6AE0", equity: "#0B0B0F", crypto: "#F7931A", commodity: "#BD9734", index: "#1E3A8A" };
/** Ikon aset dari prototype (SVG JALA); yang lain huruf/simbol dalam kotak membulat bergaya sama. */
const SYM_ICON: Record<string, string> = { AAPL: "/img/sym/aapl.svg", NVDA: "/img/sym/nvda.svg", XAUUSD: "/img/sym/xau.svg", WTIUSD: "/img/sym/oil.svg", XBRUSD: "/img/sym/oil.svg" };

function letterIcon(text: string, bg: string): string {
  const fs = text.length > 2 ? 10 : text.length > 1 ? 13 : 16;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${bg}"/><text x="16" y="16" text-anchor="middle" dominant-baseline="central" font-family="Arial, Helvetica, sans-serif" font-weight="700" font-size="${fs}" fill="#fff">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function symIcon(i: Pick<Instrument, "symbol" | "asset_class">): string {
  const s = i.symbol.toUpperCase();
  if (SYM_ICON[s]) return SYM_ICON[s]!;
  const coin = i.asset_class === "crypto" ? coinLogo(s) : null;
  if (coin) return coin;
  if (i.asset_class === "forex") {
    const base = s.slice(0, 3);
    return letterIcon(CUR[base] ?? base, CLS_BG.forex!);
  }
  if (i.asset_class === "crypto") return letterIcon(s.replace(/USDT?$/, "").slice(0, 3), CLS_BG.crypto!);
  return letterIcon(s.replace(/[^A-Z]/g, "").slice(0, 1), CLS_BG[i.asset_class] ?? "#0B0B0F");
}

/** "BTCUSD" → "BTC/USD"; saham tetap "AAPL". */
export function pairLabel(i: Pick<Instrument, "symbol" | "asset_class">): string {
  const s = i.symbol.toUpperCase();
  if ((i.asset_class === "forex" || i.asset_class === "crypto" || i.asset_class === "commodity") && /^[A-Z]{6,7}$/.test(s) && /(USD|IDR|EUR|JPY)$/.test(s)) return `${s.slice(0, -3)}/${s.slice(-3)}`;
  return s;
}

function decimals(p: number, cls: string): number {
  if (cls === "forex" && p < 50) return 4;
  if (p >= 1000) return 2;
  if (p >= 1) return 2;
  return 4;
}
const fmt = (n: number, d: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const pctFmt = (n: number) => `${n >= 0 ? "+" : "−"}${fmt(Math.abs(n), 2)}%`;
const compact = (n: number) =>
  n >= 1e9 ? `${fmt(n / 1e9, 1)} M` : n >= 1e6 ? `${fmt(n / 1e6, 1)} jt` : n >= 1e3 ? `${fmt(n / 1e3, 0)} rb` : fmt(n, 0);

const SHORT_NAME: Record<string, string> = { XAUUSD: "Emas spot", XAGUSD: "Perak spot" };

export function tick(i: Instrument, q: Quote): Tick {
  const name = SHORT_NAME[i.symbol] ?? i.name.replace(/ \/ Dolar AS$/, "").replace(/ (Inc\.|Corp\.|Platforms Inc\.)$/, "").replace(/\.com Inc\.$/, "");
  const vol = q.volume > 0 ? q.volume : 0;
  return {
    sym: i.symbol,
    label: pairLabel(i),
    short: i.symbol.replace(/USDT?$/, ""),
    name,
    price: fmt(q.price, decimals(q.price, i.asset_class)),
    pct: q.change_percent,
    pctText: pctFmt(q.change_percent),
    icon: symIcon(i),
    vol: vol ? `Vol ${compact(vol)}` : "",
  };
}

/* ── Kalender ──────────────────────────────────────────────────────────── */

const wibDay = (d: Date | string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
const hhmm = (iso: string) => new Intl.DateTimeFormat("id-ID", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(":", ".");
const COUNTRY_CUR: Record<string, string> = { US: "USD", EU: "EUR", EA: "EUR", DE: "EUR", FR: "EUR", GB: "GBP", UK: "GBP", JP: "JPY", CN: "CNY", ID: "IDR", AU: "AUD", CA: "CAD", CH: "CHF", NZ: "NZD", SG: "SGD", KR: "KRW", IN: "INR" };
const CUR_BG: Record<string, string> = { USD: "#1E3A8A", EUR: "#2A6AE0", IDR: "#D92D20", JPY: "#0B0B0F", CNY: "#B91C1C", GBP: "#5B21B6" };

function agendaRow(e: EconomicEvent, today: string, now: number): Agenda {
  const cur = COUNTRY_CUR[e.country?.toUpperCase()] ?? (e.country || "").toUpperCase().slice(0, 3);
  const day = wibDay(e.scheduled_at);
  const tomorrow = wibDay(new Date(now + 86400000));
  const dayLabel = day === today ? "" : day === tomorrow ? "Besok" : new Intl.DateTimeFormat("id-ID", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(e.scheduled_at));
  const val = e.actual ? `Aktual ${e.actual}` : e.forecast ? `Perk. ${e.forecast}` : e.previous ? `Sebelumnya ${e.previous}` : "";
  return {
    time: hhmm(e.scheduled_at),
    day: dayLabel,
    cur,
    curBg: CUR_BG[cur] ?? "#2A6AE0",
    title: e.title,
    sub: [dayLabel, val].filter(Boolean).join(" · "),
    impact: e.impact === "high" ? 3 : e.impact === "medium" ? 2 : 1,
    href: `/kalender?d=${day}`,
  };
}

/* ── Ocean Short ───────────────────────────────────────────────────────── */

function dur(s: number): string {
  const t = Math.max(0, Math.round(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
function shortCard(s: ShortRow): ShortCard {
  const md = shortMedia(s.video_url, s.cover_url);
  const poster = md.poster ?? (s.cover_url && MEDIA_RE.test(s.cover_url) ? s.cover_url : null);
  const video = !poster && md.kind === "file" ? (md.src.includes("#") ? md.src : `${md.src}#t=0.1`) : null;
  return { id: s.id, title: s.title, dur: s.duration_s ? dur(s.duration_s) : "", poster: sized(poster, 320), video };
}

/* ── Muat semua ────────────────────────────────────────────────────────── */

const MARKET_TODAY = ["EURUSD", "XAUUSD", "BTCUSD", "USDIDR", "NVDA"];
const STOCK_TABS = ["NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "TSLA", "META"];

export async function loadHomeApp(user: { full_name?: string; email?: string } | null, unread: number): Promise<HomeAppData> {
  const now = Date.now();
  const today = wibDay(new Date(now));
  const [home, fresh, ins, ev, shorts, saham, crypto, analisis] = await Promise.all([
    safe(api.home(), { top_story: null, latest: [], most_read: [], sections: [] }),
    safe(api.articles({ limit: 30 }, { revalidate: 60 }), { data: [] }),
    safe(api.instruments(), { data: [] }),
    safe(api.eventsWeek(today), { data: [] }),
    safe(api.shorts(), { data: [] }),
    safe(api.articles({ category: "saham", limit: 6 }, { revalidate: 60 }), { data: [] }),
    safe(api.articles({ category: "crypto", limit: 6 }, { revalidate: 60 }), { data: [] }),
    safe(api.articles({ category: "analisis", limit: 6 }, { revalidate: 120 }), { data: [] }),
  ]);
  const instruments = ins.data;
  const equities = instruments.filter((i) => i.asset_class === "equity").map((i) => i.symbol);
  const tabSyms = [...STOCK_TABS.filter((s) => equities.includes(s)), ...equities.filter((s) => !STOCK_TABS.includes(s))].slice(0, 7);
  const [qs, ...perStock] = await Promise.all([
    instruments.length ? safe(api.quotes(instruments.map((i) => i.symbol)), { data: [] }) : Promise.resolve({ data: [] }),
    ...tabSyms.map((s) => safe(api.articles({ symbols: s, limit: 3 }, { revalidate: 120 }), { data: [] })),
  ]);

  // Harga
  const quotes = new Map<string, Quote>();
  for (const it of qs.data) if (it.quote && Number.isFinite(it.quote.price) && it.quote.price > 0) quotes.set(it.instrument.symbol, it.quote);
  const ticks = instruments.filter((i) => quotes.has(i.symbol)).map((i) => tick(i, quotes.get(i.symbol)!));
  const bySym = new Map(ticks.map((t) => [t.sym, t]));
  const market = [...MARKET_TODAY.map((s) => bySym.get(s)).filter((t): t is Tick => !!t), ...ticks.filter((t) => !MARKET_TODAY.includes(t.sym))].slice(0, 5);
  const sorted = ticks.slice().sort((a, b) => b.pct - a.pct);
  const gainers = sorted.filter((t) => t.pct > 0).slice(0, 3);
  const losers = sorted.filter((t) => t.pct < 0).reverse().slice(0, 3);
  // Lagi Trading: volume (dalam dolar) tertinggi; aset tanpa volume (forex) diurutkan menurut gerak terbesar.
  const usdVol = (t: Tick) => (quotes.get(t.sym)?.volume ?? 0) * (quotes.get(t.sym)?.price ?? 0);
  const trading = ticks
    .slice()
    .sort((a, b) => usdVol(b) - usdVol(a) || Math.abs(b.pct) - Math.abs(a.pct))
    .slice(0, 9)
    .map((t) => ({ ...t, vol: t.vol ? `${t.name} · ${t.vol}` : t.name }));

  // Berita
  const pool: ArticleCard[] = [];
  const seen = new Set<string>();
  const add = (list: (ArticleCard | null | undefined)[]) => {
    for (const a of list) {
      if (!a || seen.has(a.slug)) continue;
      seen.add(a.slug);
      pool.push(a);
    }
  };
  add([...fresh.data, home.top_story, ...home.latest, ...home.most_read, ...home.sections.flatMap((s) => s.articles)]);
  const byTime = pool.slice().sort((a, b) => +new Date(b.published_at) - +new Date(a.published_at));
  const used = new Set<string>();
  const take = (list: ArticleCard[], n: number) => {
    const out: ArticleCard[] = [];
    for (const a of list) {
      if (out.length >= n) break;
      if (used.has(a.slug)) continue;
      used.add(a.slug);
      out.push(a);
    }
    return out;
  };
  // Breaking News: berita breaking aktif dulu, lalu berita paling baru.
  const breaking = take([...byTime.filter((a) => a.is_breaking), ...byTime], 3);
  // Berita Hari Ini: terbanyak dibaca hari ini (WIB), sisanya berita terbaru.
  const todays = byTime.filter((a) => wibDay(a.published_at) === today).sort((a, b) => (b.view_count ?? 0) - (a.view_count ?? 0));
  const todayCards = take([...todays, ...home.most_read, ...byTime], 3);
  const analysis = take(analisis.data, 5);
  const cryptoNews = take(crypto.data, 4);
  const stockAll = take(saham.data, 3);
  const latest = take(byTime, 4);

  const stockTabs: StockTab[] = tabSyms
    .map((s, k) => {
      const t = bySym.get(s);
      const inst = instruments.find((i) => i.symbol === s)!;
      return {
        sym: s,
        icon: inst ? symIcon(inst) : null,
        pct: t ? t.pctText : "",
        up: t ? t.pct >= 0 : true,
        news: (perStock[k]?.data ?? []).slice(0, 3).map((a) => card(a, now)),
      };
    })
    .filter((t) => t.news.length);

  // Kripto
  const coins = ["BTCUSD", "ETHUSD", "SOLUSD", "XRPUSD", "BNBUSD", "DOGEUSD"].map((s) => bySym.get(s)).filter((t): t is Tick => !!t);
  const coinOf = (a: ArticleCard) => {
    const txt = `${a.title} ${a.excerpt}`.toLowerCase();
    const hit = [
      ["BTCUSD", /bitcoin|\bbtc\b/],
      ["ETHUSD", /ethereum|\beth\b/],
      ["SOLUSD", /solana|\bsol\b/],
      ["XRPUSD", /\bxrp\b|ripple/],
      ["BNBUSD", /\bbnb\b|binance/],
      ["DOGEUSD", /doge/],
    ].find(([, re]) => (re as RegExp).test(txt));
    return hit ? bySym.get(hit[0] as string) ?? null : null;
  };

  // Agenda: rilis hari ini (dampak tertinggi dulu), bila kosong rilis terdekat berikutnya.
  const upcoming = ev.data.filter((e) => new Date(e.scheduled_at).getTime() >= now - 3 * 3600000).sort((a, b) => +new Date(a.scheduled_at) - +new Date(b.scheduled_at));
  const todayEv = ev.data.filter((e) => wibDay(e.scheduled_at) === today);
  const rank = { high: 0, medium: 1, low: 2 } as const;
  const pick = (todayEv.length ? todayEv.slice().sort((a, b) => rank[a.impact] - rank[b.impact] || +new Date(a.scheduled_at) - +new Date(b.scheduled_at)) : upcoming).slice(0, 3);
  const agenda = pick.sort((a, b) => +new Date(a.scheduled_at) - +new Date(b.scheduled_at)).map((e) => agendaRow(e, today, now));
  const highToday = todayEv.filter((e) => e.impact === "high").length;
  const agendaSub = todayEv.length ? (highToday ? `${highToday} rilis penting hari ini` : `${todayEv.length} rilis hari ini`) : agenda.length ? "Rilis terdekat" : "Belum ada jadwal rilis";

  const shortCards = shorts.data.slice(0, 10).map(shortCard);
  const firstName = (user?.full_name || "").trim().split(/\s+/)[0] || "";
  const initials = user ? ((user.full_name || user.email || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?") : null;

  const channels: Channel[] = [
    { label: "Untuk Anda", href: "/", img: "/img/home/mark-white.png", kind: "mark" },
    { label: "Forex", href: "/kategori/forex", img: "/img/home/ch-forex.webp", kind: "photo" },
    { label: "Saham AS", href: "/kategori/saham", img: "/img/home/ch-saham.webp", kind: "art" },
    { label: "Komoditas", href: "/kategori/komoditas", img: "/img/home/ch-komoditas.webp", kind: "art" },
    { label: "Crypto", href: "/kategori/crypto", img: "/img/home/ch-crypto.webp", kind: "photo" },
    ...(shortCards[0]?.poster ? [{ label: "Ocean Short", href: "/short", img: shortCards[0].poster, kind: "photo" as const }] : []),
    { label: "Aurora AI", href: "/ai", img: "/img/home/ch-aurora.svg", kind: "photo" },
    { label: "Semua", href: "/kategori", img: "/img/home/ch-all.svg", kind: "mark" },
  ];

  return {
    greeting: firstName ? `Halo, ${firstName}` : "Halo",
    initials,
    unread,
    channels,
    breaking: breaking.map((a) => card(a, now)),
    market,
    todayLabel: new Intl.DateTimeFormat("id-ID", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(now)),
    today: todayCards.map((a) => card(a, now)),
    agendaSub,
    agenda,
    gainers,
    losers,
    trading,
    stockAll: stockAll.map((a) => card(a, now)),
    stockTabs,
    crypto: {
      coins,
      news: cryptoNews.map((a) => {
        const c = coinOf(a);
        return { ...card(a, now), coin: c?.short ?? null, coinIcon: c?.icon ?? null };
      }),
    },
    shorts: shortCards,
    analysis: analysis.map((a) => card(a, now)),
    latest: latest.map((a) => card(a, now)),
  };
}
