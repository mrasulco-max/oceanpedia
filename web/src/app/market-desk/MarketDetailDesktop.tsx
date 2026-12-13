"use client";

/**
 * Detail Market (desktop) — ruang kerja grafik layar penuh tanpa header & footer situs:
 * grafik TradingView (Advanced Real-Time Chart: toolbar atas, alat gambar kiri, rentang di bawah)
 * mengisi halaman, panel kanan berisi daftar pantau + detail simbol dari data OceanBird,
 * dan rel ikon tipis paling kanan (logo untuk kembali ke beranda, pasar, peringatan, Aurora AI, akun).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ArticleCard, Candle, Instrument, Quote, QuoteItem } from "@/lib/types";
import PaperPanel, { PAPER_CSS } from "./PaperPanel";

const TV_SRC = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
const UP = "#089981";
const DOWN = "#F23645";
const CLASS_LABEL: Record<string, string> = { equity: "Saham", index: "Indeks", crypto: "Crypto", commodity: "Komoditas", forex: "Forex" };
const CLASS_BG: Record<string, string> = { equity: "#2962FF", index: "#E91E63", crypto: "#F7931A", commodity: "#D4A017", forex: "#00897B" };

function decimals(p: number, cls: string): number {
  if (cls === "forex" && p < 50) return 4;
  if (p >= 1000) return 2;
  if (p >= 1) return cls === "crypto" ? 3 : 2;
  return 6;
}
const fmt = (n: number, d: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const compact = (n: number) => new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 2 }).format(n);
const signed = (n: number, d: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n), d)}`;
const tone = (n: number) => (n > 0 ? UP : n < 0 ? DOWN : "#787B86");

function asOf(t: string): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "";
  const s = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(d);
  return `${s} GMT+7`;
}
function ago(t: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000));
  if (m < 60) return `${m} mnt lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }).format(new Date(t));
}

/** Kinerja dari candle harian: perbandingan harga terakhir dengan penutupan pada tanggal acuan. */
function performance(candles: Candle[]): { label: string; pct: number | null }[] {
  const cs = candles.filter((c) => c.c > 0).sort((a, b) => a.t.localeCompare(b.t));
  const last = cs[cs.length - 1];
  const at = (ms: number) => {
    let hit: Candle | undefined;
    for (const c of cs) if (new Date(c.t).getTime() <= ms) hit = c;
    return hit;
  };
  const pct = (base?: Candle) => (last && base && base !== last ? ((last.c - base.c) / base.c) * 100 : null);
  if (!last) return [];
  const end = new Date(last.t).getTime();
  const day = 86400000;
  const jan1 = Date.UTC(new Date(last.t).getUTCFullYear(), 0, 1) - 1;
  const first = cs[0] ? new Date(cs[0].t).getTime() : end;
  const span = (d: number) => (first <= end - d * day ? pct(at(end - d * day)) : null);
  return [
    { label: "1Mg", pct: span(7) },
    { label: "1Bln", pct: span(30) },
    { label: "3Bln", pct: span(91) },
    { label: "6Bln", pct: span(182) },
    { label: "YTD", pct: first <= jan1 ? pct(at(jan1)) : null },
    { label: "1Th", pct: span(364) },
  ];
}

type Props = {
  inst: Instrument;
  quote: Quote | null;
  /** Simbol widget TradingView (mis. BINANCE:BTCUSDT, IDX:BBCA). */
  tvSymbol: string;
  /** Candle harian (±1 tahun) untuk kinerja & rata-rata volume. */
  candles: Candle[];
  news: ArticleCard[];
  /** Daftar pantau: milik akun bila masuk dan tidak kosong, selain itu daftar populer. */
  list: QuoteItem[];
  listTitle: string;
  /** Semua instrumen, untuk pencarian simbol. */
  all: Instrument[];
  logos: Record<string, string>;
  loggedIn: boolean;
  watched: boolean;
  /** Preferensi akun tersimpan: panel kanan terbuka & tab aktif. */
  prefs?: { panel?: boolean; tab?: "pantau" | "simulasi" };
};

export default function MarketDetailDesktop({ inst, quote: initialQuote, tvSymbol, candles, news, list: initialList, listTitle, all, logos, loggedIn, watched: initialWatched, prefs }: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState(prefs?.panel ?? true);
  const [tab, setTab] = useState<"pantau" | "simulasi">(prefs?.tab ?? "pantau");
  const [list, setList] = useState(initialList);
  const [quote, setQuote] = useState(initialQuote);
  const [search, setSearch] = useState<string | null>(null);
  const [watched, setWatched] = useState(initialWatched);
  const [toast, setToast] = useState("");
  const [chartReady, setChartReady] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);

  // Status panel kanan (terbuka/tertutup, tab) tersimpan otomatis di preferensi akun (database).
  const firstPrefs = useRef(true);
  useEffect(() => {
    if (firstPrefs.current) {
      firstPrefs.current = false;
      return;
    }
    if (!loggedIn) return;
    const t = window.setTimeout(() => {
      void fetch("/api/me", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferences: { market_panel: panel, market_tab: tab } }) }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [panel, tab, loggedIn]);

  useEffect(() => setList(initialList), [initialList]);
  useEffect(() => setQuote(initialQuote), [initialQuote]);
  useEffect(() => setWatched(initialWatched), [initialWatched]);

  // Halaman ini memenuhi layar: gulir dokumen dimatikan selama halaman terbuka.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, []);

  // Widget TradingView (Advanced Real-Time Chart) — dipasang ulang saat simbol berganti.
  useEffect(() => {
    const box = chartRef.current;
    if (!box) return;
    setChartReady(false);
    box.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "tradingview-widget-container";
    wrap.style.height = "100%";
    wrap.style.width = "100%";
    const inner = document.createElement("div");
    inner.className = "tradingview-widget-container__widget";
    inner.style.height = "100%";
    inner.style.width = "100%";
    wrap.appendChild(inner);
    const s = document.createElement("script");
    s.src = TV_SRC;
    s.async = true;
    s.type = "text/javascript";
    s.textContent = JSON.stringify({
      autosize: true,
      symbol: tvSymbol,
      interval: "1",
      timezone: "Asia/Jakarta",
      theme: "light",
      style: "1",
      locale: "id",
      backgroundColor: "#FFFFFF",
      gridColor: "rgba(240, 243, 250, 0)",
      hide_top_toolbar: false,
      hide_side_toolbar: false,
      hide_legend: false,
      allow_symbol_change: false,
      withdateranges: true,
      save_image: true,
      calendar: false,
      details: false,
      hotlist: false,
      studies: [],
      support_host: "https://www.tradingview.com",
    });
    wrap.appendChild(s);
    box.appendChild(wrap);
    const mo = new MutationObserver(() => {
      const f = wrap.querySelector("iframe");
      if (!f) return;
      mo.disconnect();
      f.addEventListener("load", () => setChartReady(true), { once: true });
    });
    mo.observe(wrap, { childList: true, subtree: true });
    const t = window.setTimeout(() => setChartReady(true), 8000);
    return () => {
      mo.disconnect();
      window.clearTimeout(t);
      box.innerHTML = "";
    };
  }, [tvSymbol]);

  // Harga panel kanan diperbarui tiap 20 detik (grafik sendiri sudah real-time dari TradingView).
  const symbols = useMemo(() => [...new Set([inst.symbol, ...initialList.map((x) => x.instrument.symbol)])].slice(0, 30), [inst.symbol, initialList]);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (document.hidden) return;
      const r = await fetch(`/api/market/quotes?symbols=${symbols.join(",")}`).catch(() => null);
      if (!alive || !r?.ok) return;
      const j = (await r.json().catch(() => null)) as { data?: QuoteItem[] } | null;
      if (!j?.data) return;
      const m = new Map(j.data.filter((x) => x.quote).map((x) => [x.instrument.symbol, x.quote!]));
      setList((cur) => cur.map((x) => (m.has(x.instrument.symbol) ? { ...x, quote: m.get(x.instrument.symbol)! } : x)));
      const mine = m.get(inst.symbol);
      if (mine) setQuote(mine);
    };
    const id = window.setInterval(tick, 20000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [symbols, inst.symbol]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 2400);
  };

  const toggleWatch = async () => {
    if (!loggedIn) {
      router.push(`/masuk?next=${encodeURIComponent(`/market/${inst.symbol}`)}`);
      return;
    }
    const on = !watched;
    setWatched(on);
    const r = await fetch(on ? "/api/me/watchlist" : `/api/me/watchlist/${encodeURIComponent(inst.symbol)}`, on ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: inst.symbol }) } : { method: "DELETE" }).catch(() => null);
    if (!r?.ok) {
      setWatched(!on);
      flash("Gagal memperbarui daftar pantau");
      return;
    }
    flash(on ? `${inst.symbol} ditambahkan ke daftar pantau` : `${inst.symbol} dihapus dari daftar pantau`);
    router.refresh();
  };

  const share = async () => {
    const url = `${window.location.origin}/market/${inst.symbol}`;
    try {
      await navigator.clipboard.writeText(url);
      flash("Tautan disalin");
    } catch {
      flash(url);
    }
  };

  const results = useMemo(() => {
    const q = (search ?? "").trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all.filter((i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)).slice(0, 12);
  }, [all, search]);

  const cls = inst.asset_class;
  const q = quote;
  const d = q ? decimals(q.price, cls) : 2;
  const unit = cls === "index" ? "POIN" : inst.currency;
  // Crypto buka 24 jam; lainnya mengikuti penyedia, dan dianggap tutup bila harga terakhir sudah lama (akhir pekan/libur).
  const stale = q ? Date.now() - new Date(q.as_of).getTime() > 3 * 3600000 : true;
  const open = cls === "crypto" ? true : !!q?.is_market_open && !stale;
  const avgVol = q?.average_volume && q.average_volume > 0 ? q.average_volume : (() => {
    const v = candles.slice(-30).filter((c) => c.v > 0);
    return v.length ? v.reduce((a, c) => a + c.v, 0) / v.length : 0;
  })();
  const perf = useMemo(() => performance(candles), [candles]);

  const avatar = (i: Instrument, size: number) => {
    const src = logos[i.symbol];
    return (
      <span className="mdw-av" style={{ width: size, height: size, background: src ? "transparent" : CLASS_BG[i.asset_class] ?? "#2962FF", fontSize: size * 0.36 }} aria-hidden="true">
        {src ? <img src={src} alt="" width={size} height={size} /> : i.symbol.replace(/[^A-Z0-9]/g, "").slice(0, 3)}
      </span>
    );
  };

  return (
    <div className={`mdw${panel ? "" : " mdw-nopanel"}`}>
      <style>{CSS}</style>

      {/* ===== Grafik ===== */}
      <section className="mdw-chart" aria-label={`Grafik ${inst.symbol}`}>
        <div ref={chartRef} className="mdw-tv" />
        {!chartReady && (
          <div className="mdw-loading" aria-live="polite">
            <span className="mdw-spin" aria-hidden="true" />
            Memuat grafik {inst.symbol}…
          </div>
        )}
      </section>

      {/* ===== Panel kanan: daftar pantau + detail simbol ===== */}
      <aside className="mdw-panel" aria-label="Daftar pantau, detail simbol dan simulasi" hidden={!panel}>
        <div className="mdw-tabs" role="tablist" aria-label="Isi panel">
          <button type="button" role="tab" aria-selected={tab === "pantau"} className={tab === "pantau" ? "on" : ""} onClick={() => setTab("pantau")}>
            Daftar pantau
          </button>
          <button type="button" role="tab" aria-selected={tab === "simulasi"} className={tab === "simulasi" ? "on" : ""} onClick={() => setTab("simulasi")}>
            Paper trading
          </button>
        </div>
        {tab === "simulasi" ? (
          <div className="mdw-det mdw-paper">
            <PaperPanel symbol={inst.symbol} loggedIn={loggedIn} onToast={flash} />
          </div>
        ) : (
        <>
        <div className="mdw-wl">
          <div className="mdw-wl-head">
            <span className="mdw-flag" aria-hidden="true" />
            <strong>{listTitle}</strong>
            <span className="mdw-sp" />
            <button type="button" className="mdw-ib" aria-label="Cari simbol" title="Cari simbol" onClick={() => setSearch((s) => (s === null ? "" : null))}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </button>
            <Link href="/watchlist" className="mdw-ib" aria-label="Buka halaman watchlist" title="Buka halaman watchlist">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
            </Link>
          </div>
          {search !== null && (
            <div className="mdw-search">
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setSearch(null)} placeholder="Cari simbol atau nama" aria-label="Cari simbol atau nama" />
              <ul>
                {results.map((i) => (
                  <li key={i.symbol}>
                    <Link href={`/market/${i.symbol}`} onClick={() => setSearch(null)}>
                      {avatar(i, 22)}
                      <b>{i.symbol}</b>
                      <span>{i.name}</span>
                      <em>{CLASS_LABEL[i.asset_class] ?? ""}</em>
                    </Link>
                  </li>
                ))}
                {!results.length && <li className="mdw-empty">Simbol tidak ditemukan</li>}
              </ul>
            </div>
          )}
          <div className="mdw-wl-cols">
            <span>Simbol</span>
            <span>Harga · Perubahan</span>
          </div>
          <ul className="mdw-wl-list">
            {list.map(({ instrument: i, quote: iq }) => {
              const dd = iq ? decimals(iq.price, i.asset_class) : 2;
              return (
                <li key={i.symbol}>
                  <Link href={`/market/${i.symbol}`} className={i.symbol === inst.symbol ? "on" : undefined} aria-current={i.symbol === inst.symbol ? "page" : undefined}>
                    {avatar(i, 26)}
                    <span className="mdw-wl-id">
                      <b>{i.symbol}</b>
                      <span>{i.name}</span>
                    </span>
                    <span className="mdw-wl-px">
                      <b>{iq ? fmt(iq.price, dd) : "—"}</b>
                      {iq && (
                        <span style={{ color: tone(iq.change) }}>
                          {signed(iq.change, dd)}&nbsp;&nbsp;{signed(iq.change_percent, 2)}%
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
            {!list.length && <li className="mdw-empty">Belum ada simbol di daftar pantau.</li>}
          </ul>
        </div>

        <div className="mdw-det">
          <div className="mdw-det-head">
            {avatar(inst, 26)}
            <strong>{inst.symbol}</strong>
            <span className="mdw-sp" />
            <button type="button" className={`mdw-ib${watched ? " on" : ""}`} aria-pressed={watched} aria-label={watched ? "Hapus dari daftar pantau" : "Tambah ke daftar pantau"} title={watched ? "Hapus dari daftar pantau" : "Tambah ke daftar pantau"} onClick={toggleWatch}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill={watched ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></svg>
            </button>
            <button type="button" className="mdw-ib" aria-label="Salin tautan" title="Salin tautan" onClick={share}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
            </button>
          </div>
          <p className="mdw-name">
            {[...new Set([inst.name, inst.exchange, CLASS_LABEL[cls] ?? cls])].join(" · ")}
          </p>

          {q ? (
            <>
              <div className="mdw-price">
                <span>{fmt(q.price, d)}</span>
                <small>{unit}</small>
              </div>
              <div className="mdw-chg" style={{ color: tone(q.change) }}>
                {signed(q.change, d)}&nbsp;&nbsp;{signed(q.change_percent, 2)}%
              </div>
              <div className="mdw-status">
                <span className={`mdw-dot${open ? " live" : ""}`} aria-hidden="true" />
                {open ? "Pasar buka" : "Pasar tutup"}
              </div>
              <div className="mdw-asof">Update terakhir pada {asOf(q.as_of)}</div>

              <div className="mdw-vol">
                <div className="mdw-row">
                  <span>Volume</span>
                  <span>Volume rata-rata (30H)</span>
                </div>
                <div className="mdw-row mdw-strong">
                  <span>{q.volume > 0 ? compact(q.volume) : "—"}</span>
                  <span>{avgVol > 0 ? compact(avgVol) : "—"}</span>
                </div>
                {q.volume > 0 && avgVol > 0 && (
                  <div className="mdw-volbar" aria-hidden="true">
                    <i style={{ flex: q.volume }} />
                    <b style={{ flex: avgVol }} />
                  </div>
                )}
              </div>

              <RangeBar title="Rentang hari ini" low={q.low} high={q.high} value={q.price} d={d} />
              {q.week52_high > 0 && <RangeBar title="Rentang 52 minggu" low={q.week52_low} high={q.week52_high} value={q.price} d={d} />}

              <dl className="mdw-stats">
                <div>
                  <dt>Pembukaan</dt>
                  <dd>{q.open > 0 ? fmt(q.open, d) : "—"}</dd>
                </div>
                <div>
                  <dt>Penutupan sebelumnya</dt>
                  <dd>{q.previous_close > 0 ? fmt(q.previous_close, d) : "—"}</dd>
                </div>
                <div>
                  <dt>Tertinggi hari ini</dt>
                  <dd>{q.high > 0 ? fmt(q.high, d) : "—"}</dd>
                </div>
                <div>
                  <dt>Terendah hari ini</dt>
                  <dd>{q.low > 0 ? fmt(q.low, d) : "—"}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="mdw-empty">Harga belum tersedia untuk simbol ini.</p>
          )}

          {perf.some((p) => p.pct !== null) && <Performance items={perf} />}

          {news.length > 0 && (
            <div className="mdw-news">
              <h3>Berita terkait</h3>
              <ul>
                {news.slice(0, 6).map((a) => (
                  <li key={a.slug}>
                    <Link href={`/berita/${a.slug}`}>
                      <b>{a.title}</b>
                      <span>{a.published_at ? ago(a.published_at) : ""}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mdw-credit">
            Grafik oleh{" "}
            <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
              TradingView
            </a>
            . Harga panel dari {q?.source === "binance" ? "Binance" : "Twelve Data"}, diperbarui berkala.
          </p>
        </div>
        </>
        )}
      </aside>

      {/* ===== Rel ikon kanan ===== */}
      <nav className="mdw-rail" aria-label="Navigasi">
        <Link href="/" className="mdw-logo" aria-label="Kembali ke beranda OceanBird" title="Kembali ke beranda">
          <span className="mdw-mark" aria-hidden="true" />
        </Link>
        <button type="button" className={`mdw-rb${panel && tab === "pantau" ? " on" : ""}`} aria-pressed={panel && tab === "pantau"} aria-label={panel ? "Sembunyikan daftar pantau" : "Tampilkan daftar pantau"} title={panel ? "Sembunyikan daftar pantau" : "Tampilkan daftar pantau"} onClick={() => {
            if (panel && tab !== "pantau") setTab("pantau");
            else setPanel((p) => !p);
          }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M7.5 8.5h9M7.5 12h9M7.5 15.5h6" /></svg>
        </button>
        <button type="button" className={`mdw-rb${panel && tab === "simulasi" ? " on" : ""}`} aria-label="Paper trading (simulasi)" title="Paper trading (simulasi)" onClick={() => { setPanel(true); setTab("simulasi"); }}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="6" width="17" height="12.5" rx="3" /><path d="M7.5 15l3-3.2 2.2 2 3.8-4.3" /><path d="M8.5 6V4.5M15.5 6V4.5" /></svg>
        </button>
        <Link href={`/alert?symbol=${encodeURIComponent(inst.symbol)}`} className="mdw-rb" aria-label="Peringatan harga" title="Peringatan harga">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="13" r="7.5" /><path d="M12 9.5V13l2.5 1.5M5 4 2.5 6.5M19 4l2.5 2.5" /></svg>
        </Link>
        <Link href="/market" className="mdw-rb" aria-label="Semua pasar" title="Semua pasar">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 18.5 9 13l3.5 3.5 8-8" /><path d="M15.5 8.5h5v5" /></svg>
        </Link>
        <Link href="/ai" className="mdw-rb" aria-label="Aurora AI" title="Aurora AI">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"><path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" /><path d="M18.5 15.5c.3 1.6 1.1 2.4 2.5 2.5-1.4.2-2.2 1-2.5 2.5-.3-1.5-1.1-2.3-2.5-2.5 1.4-.1 2.2-.9 2.5-2.5z" /></svg>
        </Link>
        <Link href="/" className="mdw-rb" aria-label="Berita" title="Berita">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4.5h11.5v15H6.5A1.5 1.5 0 0 1 5 18z" /><path d="M16.5 8.5H19v9.5a1.5 1.5 0 0 1-3 0M8 8.5h5.5M8 12h5.5M8 15.5h3.5" /></svg>
        </Link>
        <span className="mdw-sp" />
        <Link href={loggedIn ? "/akun" : `/masuk?next=${encodeURIComponent(`/market/${inst.symbol}`)}`} className="mdw-rb" aria-label={loggedIn ? "Akun" : "Masuk"} title={loggedIn ? "Akun" : "Masuk"}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="12" cy="8.5" r="4" /><path d="M4.5 20c1.3-3.6 4.1-5.3 7.5-5.3s6.2 1.7 7.5 5.3" /></svg>
        </Link>
      </nav>

      {toast && (
        <div className="mdw-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function RangeBar({ title, low, high, value, d }: { title: string; low: number; high: number; value: number; d: number }) {
  if (!(high > 0) || !(low > 0) || high < low) return null;
  const pos = high === low ? 50 : Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100));
  return (
    <div className="mdw-range">
      <div className="mdw-row">
        <span>{title}</span>
      </div>
      <div className="mdw-range-bar" aria-hidden="true">
        <i style={{ left: `${pos}%` }} />
      </div>
      <div className="mdw-row mdw-strong">
        <span>{fmt(low, d)}</span>
        <span>{fmt(high, d)}</span>
      </div>
    </div>
  );
}

function Performance({ items }: { items: { label: string; pct: number | null }[] }) {
  const W = 300;
  const H = 150;
  const mid = 70;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.pct ?? 0)));
  const bw = 30;
  const gap = (W - bw * items.length) / items.length;
  return (
    <div className="mdw-perf">
      <h3>Kinerja</h3>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={items.map((i) => `${i.label} ${i.pct === null ? "tidak tersedia" : `${i.pct.toFixed(2)}%`}`).join(", ")}>
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="#D1D4DC" strokeDasharray="3 3" />
        {items.map((it, k) => {
          const x = gap / 2 + k * (bw + gap);
          if (it.pct === null) {
            return (
              <g key={it.label}>
                <text x={x + bw / 2} y={mid - 6} textAnchor="middle" fontSize="11" fill="#B2B5BE">—</text>
                <text x={x + bw / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="#787B86">{it.label}</text>
              </g>
            );
          }
          const h = Math.max(2, (Math.abs(it.pct) / max) * 52);
          const up = it.pct >= 0;
          const y = up ? mid - h : mid;
          return (
            <g key={it.label}>
              <rect x={x} y={y} width={bw} height={h} rx="2" fill={up ? UP : DOWN} />
              <text x={x + bw / 2} y={up ? y - 5 : y + h + 13} textAnchor="middle" fontSize="10.5" fill={up ? UP : DOWN}>
                {`${up ? "+" : "−"}${fmt(Math.abs(it.pct), Math.abs(it.pct) >= 100 ? 0 : 1)}%`}
              </text>
              <text x={x + bw / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="#787B86">{it.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const CSS = PAPER_CSS + `
.mdw-tabs { flex: none; display: grid; grid-template-columns: 1fr 1fr; background: #FFFFFF; border-bottom: 1px solid #E0E3EB; }
.mdw-tabs button { height: 40px; font-size: 13.5px; font-weight: 500; color: #787B86; border-bottom: 2px solid transparent !important; }
.mdw-tabs button.on { color: #131722; border-bottom-color: #2962FF !important; }
.mdw-paper { flex: 1 1 auto; }
/* Area gulir tetap bisa digulir, tanpa batang scroll yang terlihat. */
.mdw-wl-list, .mdw-det, .mdw-search ul { scrollbar-width: none; -ms-overflow-style: none; }
.mdw-wl-list::-webkit-scrollbar, .mdw-det::-webkit-scrollbar, .mdw-search ul::-webkit-scrollbar { display: none; width: 0; height: 0; }
.mdw { position: fixed; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr) 340px 52px; background: #F0F3FA; color: #131722; font-family: Roboto, system-ui, sans-serif; z-index: 0; }
.mdw.mdw-nopanel { grid-template-columns: minmax(0, 1fr) 0 52px; }
.mdw a { color: inherit; text-decoration: none; }
.mdw button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; }
.mdw-sp { flex: 1; }
.mdw-chart { position: relative; min-width: 0; background: #FFFFFF; }
.mdw-tv { position: absolute; inset: 0; }
.mdw-loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 10px; background: #FFFFFF; color: #787B86; font-size: 14px; }
.mdw-spin { width: 18px; height: 18px; border-radius: 50%; border: 2px solid #E0E3EB; border-top-color: #2962FF; animation: mdw-spin .8s linear infinite; }
@keyframes mdw-spin { to { transform: rotate(360deg) } }
.mdw-panel { display: flex; flex-direction: column; min-width: 0; min-height: 0; gap: 4px; background: #F0F3FA; border-left: 1px solid #E0E3EB; overflow: hidden; }
.mdw-panel[hidden] { display: none; }
.mdw-wl { flex: 0 0 auto; max-height: 45%; min-height: 160px; display: flex; flex-direction: column; background: #FFFFFF; position: relative; }
.mdw-wl-head, .mdw-det-head { display: flex; align-items: center; gap: 8px; height: 50px; padding: 0 8px 0 14px; flex: none; }
.mdw-wl-head strong, .mdw-det-head strong { font-size: 15px; font-weight: 500; }
.mdw-flag { width: 12px; height: 13px; background: #F23645; clip-path: polygon(0 0, 100% 0, 70% 50%, 100% 100%, 0 100%); }
.mdw-ib { width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; color: #131722; }
.mdw-ib:hover { background: #F0F3FA; }
.mdw-ib.on { color: #F7A600; }
.mdw-wl-cols { display: flex; justify-content: space-between; padding: 6px 14px; font-size: 13px; color: #787B86; flex: none; }
.mdw-wl-list { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; }
.mdw-wl-list a { display: flex; align-items: center; gap: 10px; padding: 7px 14px; border-left: 3px solid transparent; border-bottom: 1px solid #F0F3FA; }
.mdw-wl-list a:hover { background: #F8F9FD; }
.mdw-wl-list a.on { background: #EEF3FF; border-left-color: #2962FF; }
.mdw-av { flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; color: #FFFFFF; font-weight: 700; overflow: hidden; letter-spacing: -.02em; }
.mdw-av img { display: block; width: 100%; height: 100%; object-fit: contain; }
.mdw-wl-id { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.mdw-wl-id b { font-size: 13.5px; font-weight: 500; }
.mdw-wl-id span { font-size: 12px; color: #787B86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mdw-wl-px { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; }
.mdw-wl-px b { font-size: 13.5px; font-weight: 500; }
.mdw-wl-px span { font-size: 12px; white-space: nowrap; }
.mdw-search { position: absolute; left: 8px; right: 8px; top: 48px; z-index: 5; background: #FFFFFF; border: 1px solid #E0E3EB; border-radius: 8px; box-shadow: 0 10px 30px rgba(19,23,34,.15); padding: 8px; }
.mdw-search input { width: 100%; box-sizing: border-box; height: 36px; border: 1px solid #D1D4DC; border-radius: 6px; padding: 0 10px; font: inherit; font-size: 14px; outline: none; }
.mdw-search input:focus { border-color: #2962FF; }
.mdw-search ul { list-style: none; margin: 6px 0 0; padding: 0; max-height: 300px; overflow-y: auto; }
.mdw-search li a { display: flex; align-items: center; gap: 8px; padding: 7px 6px; border-radius: 6px; font-size: 13px; }
.mdw-search li a:hover { background: #F0F3FA; }
.mdw-search li b { font-weight: 500; }
.mdw-search li span { color: #787B86; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mdw-search li em { font-style: normal; font-size: 11px; color: #787B86; }
.mdw-empty { padding: 14px; font-size: 13px; color: #787B86; list-style: none; margin: 0; }
.mdw-det { flex: 1 1 60%; min-height: 0; overflow-y: auto; background: #FFFFFF; padding-bottom: 16px; }
.mdw-name { margin: -6px 14px 10px; font-size: 12.5px; color: #787B86; }
.mdw-price { display: flex; align-items: flex-start; gap: 4px; padding: 0 14px; font-variant-numeric: tabular-nums; }
.mdw-price span { font-size: 30px; font-weight: 600; letter-spacing: -.01em; line-height: 1.1; }
.mdw-price small { font-size: 11px; font-weight: 500; margin-top: 15px; color: #131722; }
.mdw-chg { padding: 4px 14px 0; font-size: 16px; font-weight: 500; font-variant-numeric: tabular-nums; }
.mdw-status { display: flex; align-items: center; gap: 6px; padding: 6px 14px 0; font-size: 13px; color: #131722; }
.mdw-dot { width: 8px; height: 3px; border-radius: 2px; background: #787B86; }
.mdw-dot.live { width: 8px; height: 8px; border-radius: 50%; background: #089981; box-shadow: 0 0 0 3px rgba(8,153,129,.18); }
.mdw-asof { padding: 4px 14px 0; font-size: 13px; color: #787B86; }
.mdw-row { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: #787B86; }
.mdw-row.mdw-strong { color: #131722; font-size: 13.5px; font-variant-numeric: tabular-nums; margin-top: 2px; }
.mdw-vol, .mdw-range { padding: 16px 14px 0; }
.mdw-volbar { display: flex; gap: 2px; height: 6px; margin-top: 8px; border-radius: 3px; overflow: hidden; }
.mdw-volbar i { background: #2962FF; }
.mdw-volbar b { background: #22AB94; opacity: .8; }
.mdw-range-bar { position: relative; height: 4px; margin: 10px 0 6px; border-radius: 2px; background: linear-gradient(90deg, #F23645, #F7A600 50%, #089981); }
.mdw-range-bar i { position: absolute; top: -4px; width: 2px; height: 12px; margin-left: -1px; background: #131722; border-radius: 1px; }
.mdw-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 10px; margin: 16px 14px 0; padding: 14px 0 0; border-top: 1px solid #F0F3FA; }
.mdw-stats div { min-width: 0; }
.mdw-stats dt { font-size: 12px; color: #787B86; }
.mdw-stats dd { margin: 2px 0 0; font-size: 13.5px; font-variant-numeric: tabular-nums; }
.mdw-perf, .mdw-news { margin: 18px 14px 0; padding-top: 14px; border-top: 1px solid #F0F3FA; }
.mdw-perf h3, .mdw-news h3 { margin: 0 0 8px; font-size: 15px; font-weight: 500; }
.mdw-news ul { list-style: none; margin: 0; padding: 0; }
.mdw-news a { display: flex; flex-direction: column; gap: 3px; padding: 8px 0; border-bottom: 1px solid #F0F3FA; }
.mdw-news a:hover b { color: #2962FF; }
.mdw-news b { font-size: 13.5px; font-weight: 500; line-height: 1.35; }
.mdw-news span { font-size: 12px; color: #787B86; }
.mdw-credit { margin: 16px 14px 0; font-size: 11.5px; color: #787B86; line-height: 1.5; }
.mdw-credit a { color: #2962FF !important; }
.mdw-rail { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 0; background: #FFFFFF; border-left: 1px solid #E0E3EB; }
.mdw-logo { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; margin-bottom: 6px; }
.mdw-logo:hover { background: #F0F3FA; }
.mdw-mark { display: block; width: 23px; height: 30px; background: url(/logo.png) left center / auto 30px no-repeat; }
.mdw-rb { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; color: #131722; }
.mdw-rb:hover { background: #F0F3FA; }
.mdw-rb.on { background: #EEF3FF; color: #2962FF; }
.mdw-toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); z-index: 20; background: #131722; color: #FFFFFF; font-size: 13.5px; padding: 10px 16px; border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,.2); max-width: 70vw; }
`;
