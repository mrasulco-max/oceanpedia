"use client";

/**
 * Detail Market (mode app / ponsel) — gaya trading gelap: header bulat, nama aset + harga,
 * grafik candlestick interaktif (crosshair + tooltip OHLC/volume), pilihan rentang waktu,
 * lalu ringkasan, rentang 52 minggu, Aurora AI, dan berita terkait. Data nyata dari API OceanBird.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ArticleCard, Candle, Instrument, Quote } from "@/lib/types";
import { initAdSlider } from "@/dc/ad-slider";

type Range = "harian" | "mingguan" | "bulanan" | "tahunan";
const RANGES: { id: Range; label: string; interval: string; limit: number }[] = [
  { id: "harian", label: "Harian", interval: "1h", limit: 36 },
  { id: "mingguan", label: "Mingguan", interval: "4h", limit: 42 },
  { id: "bulanan", label: "Bulanan", interval: "1day", limit: 30 },
  { id: "tahunan", label: "Tahunan", interval: "1week", limit: 52 },
];

const RX = [
  { id: "bullish", label: "Bullish", icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/></svg>' },
  { id: "neutral", label: "Netral", icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 12h16"/><path d="M16 8l4 4-4 4"/></svg>' },
  { id: "bearish", label: "Bearish", icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7l5 5 4-4 7 7"/><path d="M15 15h5v-5"/></svg>' },
];
const CLASS_LABEL: Record<string, string> = { equity: "Saham", index: "Indeks", crypto: "Crypto", commodity: "Komoditas", forex: "Forex" };

function decimals(p: number, cls: string): number {
  if (cls === "forex" && p < 50) return 4;
  if (p >= 1000) return 2;
  if (p >= 1) return cls === "crypto" ? 3 : 2;
  return 6;
}
const fmt = (n: number, d: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
const axisNum = (n: number) => new Intl.NumberFormat("id-ID", { maximumSignificantDigits: n >= 100000 ? 6 : n >= 10000 ? 5 : 4 }).format(n);
const compact = (n: number) => new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 2 }).format(n);

function axisLabel(t: string, r: Range): string {
  const d = new Date(t);
  const tz = "Asia/Jakarta";
  if (r === "harian") return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(d);
  if (r === "mingguan") return new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: tz }).format(d);
  if (r === "bulanan") return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: tz }).format(d);
  return new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: tz }).format(d);
}
function tipDate(t: string, r: Range): string {
  const d = new Date(t);
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", ...(r === "harian" || r === "mingguan" ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "Asia/Jakarta" }).format(d);
}

type Props = {
  inst: Instrument;
  quote: Quote | null;
  candles: Candle[];
  news: ArticleCard[];
  logo: string | null;
  short: string;
  loggedIn: boolean;
  /** Iklan slider (HTML dari server); kosong untuk pelanggan Plus. */
  adsHtml?: string;
};

export default function MarketDetailApp({ inst, quote, candles: initial, news, logo, short, loggedIn, adsHtml = "" }: Props) {
  const [range, setRange] = useState<Range>("mingguan");
  const [data, setData] = useState<Candle[]>(initial);
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState<"candle" | "line">("candle");
  const [sel, setSel] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [watch, setWatch] = useState<boolean | null>(null);
  const [toast, setToast] = useState("");
  const [w, setW] = useState(360);
  const box = useRef<HTMLDivElement>(null);
  // Slider ringkasan (ponsel): 6 kartu, 2 per layar → 3 halaman.
  const statsRef = useRef<HTMLDivElement>(null);
  const [statPage, setStatPage] = useState(0);
  const onStats = () => {
    const el = statsRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setStatPage(max > 0 ? Math.round((el.scrollLeft / max) * 2) : 0);
  };
  const cls = inst.asset_class;

  const last = data[data.length - 1];
  const price = last?.c ?? quote?.price ?? 0;
  const prevClose = quote?.previous_close || data[0]?.o || price;
  const chg = quote && Math.abs(quote.price - price) / Math.max(1e-9, price) < 0.02 ? price - quote.previous_close : price - prevClose;
  const chgPct = prevClose ? (chg / prevClose) * 100 : 0;
  const d = decimals(price || 1, cls);

  const load = useCallback(
    async (r: Range) => {
      const cfg = RANGES.find((x) => x.id === r)!;
      setLoading(true);
      try {
        const res = await fetch(`/api/market/candles?symbol=${encodeURIComponent(inst.symbol)}&interval=${cfg.interval}&limit=${cfg.limit}`);
        if (res.ok) {
          const j = (await res.json()) as { data: Candle[] };
          if (j.data?.length) {
            setData(j.data.slice(-cfg.limit));
            setSel(null);
          }
        }
      } catch {
        /* tetap pakai data lama */
      } finally {
        setLoading(false);
      }
    },
    [inst.symbol],
  );

  useEffect(() => {
    void load(range);
    const t = setInterval(() => document.visibilityState === "visible" && void load(range), 30000);
    return () => clearInterval(t);
  }, [range, load]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // Lebar isi (tanpa padding kiri 12px) agar SVG tidak melebihi layar → tidak bisa digeser ke samping.
    const inner = () => Math.max(120, el.clientWidth - 12);
    const ro = new ResizeObserver(() => setW(inner()));
    ro.observe(el);
    setW(inner());
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!loggedIn) return;
    fetch("/api/me/watchlist")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { data?: { instrument?: { symbol: string }; symbol?: string }[] } | null) => {
        if (j?.data) setWatch(j.data.some((x) => (x.instrument?.symbol ?? x.symbol) === inst.symbol));
      })
      .catch(() => undefined);
  }, [loggedIn, inst.symbol]);

  // ===== Iklan slider paling bawah
  const adsRef = useRef<HTMLDivElement>(null);
  const adsMarkup = useMemo(() => ({ __html: adsHtml }), [adsHtml]);
  useEffect(() => (adsRef.current ? initAdSlider(adsRef.current) : undefined), [adsHtml]);

  // ===== Reaksi pasar (Bullish / Netral / Bearish) & progres gulir =====
  const [rx, setRx] = useState<{ counts: Record<string, number>; mine: string }>({ counts: { bullish: 0, neutral: 0, bearish: 0 }, mine: "" });
  const [rxOpen, setRxOpen] = useState(false);
  const [prog, setProg] = useState(0);
  const applyRx = (j: { data?: { kind: string; count: number }[]; mine?: string }) => {
    const counts: Record<string, number> = { bullish: 0, neutral: 0, bearish: 0 };
    for (const x of j.data ?? []) counts[x.kind] = x.count;
    setRx({ counts, mine: j.mine ?? "" });
  };
  useEffect(() => {
    fetch(`/api/market/reaction?symbol=${encodeURIComponent(inst.symbol)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && applyRx(j))
      .catch(() => undefined);
  }, [inst.symbol]);
  useEffect(() => {
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProg(max > 0 ? Math.min(100, Math.round((window.scrollY / max) * 100)) : 100);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
    };
  }, []);
  const react = async (kind: string) => {
    if (!loggedIn) return void (window.location.href = `/masuk?next=${encodeURIComponent(location.pathname)}`);
    const off = rx.mine === kind;
    // Optimistis: perbarui hitungan langsung.
    setRx((cur) => {
      const counts = { ...cur.counts };
      if (cur.mine) counts[cur.mine] = Math.max(0, (counts[cur.mine] ?? 0) - 1);
      if (!off) counts[kind] = (counts[kind] ?? 0) + 1;
      return { counts, mine: off ? "" : kind };
    });
    try { navigator.vibrate?.(10); } catch { /* tidak didukung */ }
    const r = await fetch(`/api/market/reaction?symbol=${encodeURIComponent(inst.symbol)}`, off ? { method: "DELETE" } : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind }) }).catch(() => null);
    if (r?.ok) applyRx(await r.json());
    else flash("Reaksi gagal disimpan");
    setTimeout(() => setRxOpen(false), 350);
  };
  const rxTotal = (rx.counts.bullish ?? 0) + (rx.counts.neutral ?? 0) + (rx.counts.bearish ?? 0);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 2200);
  };
  const toggleWatch = async () => {
    setMenu(false);
    if (!loggedIn) return void (window.location.href = `/masuk?next=${encodeURIComponent(location.pathname)}`);
    const on = !watch;
    const r = await fetch(on ? "/api/me/watchlist" : `/api/me/watchlist/${encodeURIComponent(inst.symbol)}`, on ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol: inst.symbol }) } : { method: "DELETE" });
    if (r.ok) {
      setWatch(on);
      flash(on ? "Ditambahkan ke watchlist" : "Dihapus dari watchlist");
    } else flash("Gagal memperbarui watchlist");
  };
  const share = async () => {
    setMenu(false);
    const url = location.href;
    try {
      if (navigator.share) await navigator.share({ title: `${short} · ${inst.name}`, url });
      else {
        await navigator.clipboard.writeText(url);
        flash("Tautan disalin");
      }
    } catch {
      /* dibatalkan */
    }
  };

  // ===== Geometri grafik =====
  const H = 250;
  const padR = 60;
  const padT = 14;
  const padB = 26;
  const plotW = Math.max(100, w - padR);
  const plotH = H - padT - padB;
  const g = useMemo(() => {
    if (!data.length) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of data) {
      lo = Math.min(lo, c.l);
      hi = Math.max(hi, c.h);
    }
    const pad = (hi - lo) * 0.08 || hi * 0.01 || 1;
    lo -= pad;
    hi += pad;
    const y = (v: number) => padT + ((hi - v) / (hi - lo)) * plotH;
    const band = plotW / data.length;
    const x = (i: number) => band * i + band / 2;
    const ticks = [0, 1, 2, 3, 4].map((k) => hi - ((hi - lo) * (k + 0.5)) / 5);
    return { lo, hi, y, x, band, ticks };
  }, [data, plotW, plotH]);

  const active = sel ?? (data.length ? data.length - 1 : null);
  const ac = active !== null ? data[active] : undefined;

  const pick = (clientX: number) => {
    const el = box.current;
    if (!el || !g || !data.length) return;
    const rx = clientX - el.getBoundingClientRect().left;
    setSel(Math.max(0, Math.min(data.length - 1, Math.floor(rx / g.band))));
  };

  const xLabels = useMemo(() => {
    if (!data.length) return [];
    const n = Math.min(7, data.length);
    const out: { i: number; t: string }[] = [];
    for (let k = 0; k < n; k++) {
      const i = Math.round((k * (data.length - 1)) / Math.max(1, n - 1));
      out.push({ i, t: axisLabel(data[i]!.t, range) });
    }
    return out;
  }, [data, range]);

  const up = chg >= 0;
  const linePath = g ? data.map((c, i) => `${i ? "L" : "M"}${g.x(i).toFixed(1)},${g.y(c.c).toFixed(1)}`).join("") : "";

  return (
    <main className="md">
      <style>{CSS}</style>
      <header className="md-top">
        <span />
        <button type="button" className="md-round" onClick={() => setMenu(true)} aria-label="Menu lainnya">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5.5" r="1.5" />
            <circle cx="12" cy="12" r="1.5" />
            <circle cx="12" cy="18.5" r="1.5" />
          </svg>
        </button>
      </header>

      <section className="md-id">
        <span className="md-logo" aria-hidden="true">
          {logo ? <img src={logo} alt="" width={44} height={44} /> : <b>{short.split("/")[0]!.slice(0, 4)}</b>}
        </span>
        <div className="md-name">
          <h1>{inst.name}</h1>
          <span>
            {short} · {CLASS_LABEL[cls] ?? cls}
          </span>
        </div>
        <div className="md-price">
          <strong>
            {inst.currency === "USD" || cls === "crypto" ? "$" : ""}
            {fmt(price, d)}
          </strong>
          <span className={up ? "up" : "down"}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" style={{ transform: up ? "none" : "rotate(180deg)" }}>
              <path d="M12 19V5M6 11l6-6 6 6" />
            </svg>
            {up ? "+" : ""}
            {fmt(chg, d)} ({up ? "+" : ""}
            {fmt(chgPct, 2)}%)
          </span>
        </div>
      </section>

      <div
        className={`md-chart${loading ? " busy" : ""}`}
        ref={box}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && pick(e.clientX)}
        onTouchMove={(e) => e.touches[0] && pick(e.touches[0].clientX)}
        role="img"
        aria-label={`Grafik harga ${short}`}
      >
        {g ? (
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`}>
            <defs>
              <linearGradient id="md-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" className={up ? "md-s-up" : "md-s-down"} stopOpacity=".28" />
                <stop offset="1" className={up ? "md-s-up" : "md-s-down"} stopOpacity="0" />
              </linearGradient>
              <radialGradient id="md-glow">
                <stop offset="0" className="md-s-glow" stopOpacity=".9" />
                <stop offset="1" className="md-s-glow" stopOpacity="0" />
              </radialGradient>
            </defs>
            {g.ticks.map((t) => (
              <g key={t}>
                <line x1="0" x2={plotW} y1={g.y(t)} y2={g.y(t)} className="md-grid-l" strokeDasharray="3 5" />
                <text x={w - 4} y={g.y(t) + 4} textAnchor="end" className="md-ax">
                  {axisNum(t)}
                </text>
              </g>
            ))}
            {kind === "candle" ? (
              data.map((c, i) => {
                const col = c.c >= c.o ? "md-up" : "md-down";
                const bw = Math.max(2, Math.min(14, g.band * 0.58));
                const top = g.y(Math.max(c.o, c.c));
                const bh = Math.max(1.5, Math.abs(g.y(c.o) - g.y(c.c)));
                return (
                  <g key={c.t} opacity={active !== null && sel !== null && i !== active ? 0.55 : 1}>
                    <line x1={g.x(i)} x2={g.x(i)} y1={g.y(c.h)} y2={g.y(c.l)} className={col} strokeWidth="1.4" />
                    <rect x={g.x(i) - bw / 2} y={top} width={bw} height={bh} rx="1.5" className={col} />
                  </g>
                );
              })
            ) : (
              <>
                <path d={`${linePath}L${g.x(data.length - 1)},${padT + plotH}L${g.x(0)},${padT + plotH}Z`} fill="url(#md-area)" />
                <path d={linePath} className={up ? "md-ln-up" : "md-ln-down"} strokeWidth="2" strokeLinejoin="round" />
              </>
            )}
            {last ? (
              <g>
                <line x1="0" x2={plotW} y1={g.y(last.c)} y2={g.y(last.c)} className="md-last-l" strokeDasharray="2 4" />
                <rect x={plotW + 2} y={g.y(last.c) - 11} width={padR - 4} height="22" rx="11" className="md-pill-bg" />
                <text x={plotW + padR / 2} y={g.y(last.c) + 4} textAnchor="middle" className="md-pill">
                  {axisNum(last.c)}
                </text>
              </g>
            ) : null}
            {ac && active !== null ? (
              <g>
                <line x1={g.x(active)} x2={g.x(active)} y1={padT} y2={padT + plotH} className="md-cross" strokeDasharray="3 4" />
                <circle cx={g.x(active)} cy={g.y(ac.c)} r="11" fill="url(#md-glow)" />
                <circle cx={g.x(active)} cy={g.y(ac.c)} r="3.5" className="md-dot" />
              </g>
            ) : null}
            {xLabels.map((l) => (
              <text key={l.i} x={Math.min(plotW - 14, Math.max(14, g.x(l.i)))} y={H - 6} textAnchor="middle" className="md-ax">
                {l.t}
              </text>
            ))}
          </svg>
        ) : (
          <p className="md-empty">Data grafik belum tersedia.</p>
        )}
        {g && ac && active !== null ? (
          <div className="md-tip" style={{ left: Math.min(plotW - 182, Math.max(4, g.x(active) + (g.x(active) > plotW / 2 ? -190 : 12))), top: 8 }}>
            <Row k="Tanggal" v={tipDate(ac.t, range)} />
            <Row k="Buka" v={fmt(ac.o, d)} />
            <Row k="Tertinggi" v={fmt(ac.h, d)} />
            <Row k="Terendah" v={fmt(ac.l, d)} />
            <Row k="Tutup" v={fmt(ac.c, d)} />
            {ac.v ? <Row k="Volume" v={compact(ac.v)} /> : null}
          </div>
        ) : null}
      </div>

      <div className="md-ctl">
        <div className="md-seg" role="tablist" aria-label="Rentang waktu">
          {RANGES.map((r) => (
            <button key={r.id} type="button" role="tab" aria-selected={range === r.id} className={range === r.id ? "on" : ""} onClick={() => setRange(r.id)}>
              {r.label}
            </button>
          ))}
        </div>
        <button type="button" className="md-round sm" onClick={() => setKind((k) => (k === "candle" ? "line" : "candle"))} aria-label={kind === "candle" ? "Tampilkan grafik garis" : "Tampilkan candlestick"}>
          {kind === "candle" ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 17l5-5 4 4 7-7" />
              <path d="M15 9h5v5" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
              <path d="M7 4v16M17 6v12" />
              <rect x="5" y="8" width="4" height="7" rx="1" fill="currentColor" />
              <rect x="15" y="9" width="4" height="5" rx="1" />
            </svg>
          )}
        </button>
      </div>

      <section className="md-sec">
        <h2>Ringkasan</h2>
        <div className="md-grid" ref={statsRef} onScroll={onStats}>
          <Stat k="Buka" v={quote ? fmt(quote.open, d) : "—"} />
          <Stat k="Tutup sebelumnya" v={quote ? fmt(quote.previous_close, d) : "—"} />
          <Stat k="Tertinggi hari ini" v={quote ? fmt(quote.high, d) : "—"} />
          <Stat k="Terendah hari ini" v={quote ? fmt(quote.low, d) : "—"} />
          <Stat k="Volume" v={quote?.volume ? compact(quote.volume) : "—"} />
          <Stat k="Bursa" v={inst.exchange || "—"} />
        </div>
        <div className="md-dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i === statPage ? "on" : ""} />
          ))}
        </div>
        {quote && quote.week52_high > quote.week52_low ? (
          <div className="md-range">
            <div className="md-range-h">
              <span>Rentang 52 minggu</span>
              <span>
                {fmt(quote.week52_low, d)} – {fmt(quote.week52_high, d)}
              </span>
            </div>
            <div className="md-bar">
              <i style={{ left: `${Math.max(0, Math.min(100, ((price - quote.week52_low) / (quote.week52_high - quote.week52_low)) * 100))}%` }} />
            </div>
          </div>
        ) : null}
      </section>

      <Link href={`/ai?q=${encodeURIComponent(`Analisis ${short} hari ini`)}`} className="md-ai">
        <span className="md-orb" aria-hidden="true" />
        <span>
          <strong>Tanya Aurora AI tentang {short}</strong>
          <small>Analisis tren, level penting & sentimen berita</small>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>

      {news.length ? (
        <section className="md-sec">
          <h2>Berita terkait</h2>
          <ul className="md-news">
            {news.slice(0, 6).map((a) => (
              <li key={a.slug}>
                <Link href={`/berita/${a.slug}`}>
                  {a.cover_url ? <img src={a.cover_url} alt="" loading="lazy" /> : <span className="md-ph" />}
                  <span>
                    <strong>{a.title}</strong>
                    <small>
                      {a.category?.name ?? "Berita"} · {new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(a.published_at))}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="md-note">Data pasar dapat tertunda. Bukan saran investasi.</p>
      {adsHtml ? <div ref={adsRef} className="md-ads" dangerouslySetInnerHTML={adsMarkup} /> : null}

      {menu ? (
        <div className="md-sheet-bg" onClick={() => setMenu(false)}>
          <div className="md-sheet" role="dialog" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
            <i className="md-grab" />
            <button type="button" onClick={() => void toggleWatch()}>
              {watch ? "Hapus dari watchlist" : "Tambah ke watchlist"}
            </button>
            <button type="button" onClick={() => void share()}>
              Bagikan
            </button>
            <Link href="/watchlist" onClick={() => setMenu(false)}>
              Buka watchlist
            </Link>
            <button type="button" className="md-cancel" onClick={() => setMenu(false)}>
              Batal
            </button>
          </div>
        </div>
      ) : null}
      {toast ? <div className="md-toast" role="status">{toast}</div> : null}

      {rxOpen ? <div className="md-rx-bg" onClick={() => setRxOpen(false)} /> : null}
      <nav className="md-bar-nav" aria-label="Navigasi detail market">
        {rxOpen ? (
          <div className="md-rx" role="dialog" aria-label={`Reaksi pasar ${short}`}>
            <strong>Bagaimana pandanganmu soal {short}?</strong>
            <div className="md-rx-row">
              {RX.map((k) => {
                const n = rx.counts[k.id] ?? 0;
                const pct = rxTotal ? Math.round((n / rxTotal) * 100) : 0;
                return (
                  <button key={k.id} type="button" className={`md-rx-b ${k.id}${rx.mine === k.id ? " on" : ""}`} onClick={() => void react(k.id)} aria-pressed={rx.mine === k.id}>
                    <span className="md-rx-ic" dangerouslySetInnerHTML={{ __html: k.icon }} />
                    <b>{k.label}</b>
                    <small>{pct}%</small>
                  </button>
                );
              })}
            </div>
            <div className="md-rx-meter" aria-hidden="true">
              <i className="bullish" style={{ flexGrow: rx.counts.bullish || (rxTotal ? 0 : 1) }} />
              <i className="neutral" style={{ flexGrow: rx.counts.neutral || (rxTotal ? 0 : 1) }} />
              <i className="bearish" style={{ flexGrow: rx.counts.bearish || (rxTotal ? 0 : 1) }} />
            </div>
            <small className="md-rx-n">{rxTotal ? `${rxTotal} pembaca memberi reaksi` : "Jadilah yang pertama memberi reaksi"}</small>
          </div>
        ) : null}
        <button type="button" className="md-back" onClick={() => (history.length > 1 ? history.back() : (location.href = "/market"))}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          Kembali
        </button>
        <button type="button" className={`md-chip${rx.mine ? ` ${rx.mine}` : ""}`} onClick={() => setRxOpen((o) => !o)} aria-expanded={rxOpen} aria-label="Reaksi pasar">
          <span className="md-rx-ic" dangerouslySetInnerHTML={{ __html: (RX.find((k) => k.id === rx.mine) ?? RX[0]!).icon }} />
          <span>{rx.mine ? RX.find((k) => k.id === rx.mine)!.label : "Reaksi"}</span>
          <b>{rxTotal}</b>
        </button>
        <button type="button" className={`md-chip ic${watch ? " on" : ""}`} onClick={() => void toggleWatch()} aria-pressed={!!watch} aria-label={watch ? "Hapus dari watchlist" : "Tambah ke watchlist"}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill={watch ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
          </svg>
        </button>
        <span className="md-ring" role="progressbar" aria-valuenow={prog} aria-valuemin={0} aria-valuemax={100} aria-label="Progres membaca">
          <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true">
            <circle cx="23" cy="23" r="20" fill="none" strokeWidth="3" className="md-ring-bg" />
            <circle cx="23" cy="23" r="20" fill="none" strokeWidth="3" strokeLinecap="round" className="md-ring-fg" strokeDasharray={`${(prog / 100) * 125.66} 125.66`} transform="rotate(-90 23 23)" />
          </svg>
          <b>{prog}%</b>
        </span>
      </nav>
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="md-row">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}
function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="md-stat">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}

const CSS = `
/* Terang (bawaan, warna OceanBird) — gelap mengikuti tema akun/perangkat. */
.md{--bg:#F5F8FC;--bg2:#FFFFFF;--ink:#0B0B0F;--mut:#5F6B7D;--mut2:#8A94A6;--line:#E6ECF4;--card:#FFFFFF;--soft:#EEF3FA;--segOn:#FFFFFF;--up:#16A34A;--down:#DC2626;--glow:#2F74EB;--dot:#2F74EB;--grid:rgba(15,23,42,.08);--cross:rgba(15,23,42,.35);--tip:rgba(255,255,255,.92);--pill:#0B0B0F;--pillInk:#FFFFFF;--btn:rgba(255,255,255,.9)}
html[data-theme=dark] .md{--bg:#0B0B0F;--bg2:#1B1C22;--ink:#F5F6F8;--mut:#9AA0AE;--mut2:#7D8392;--line:rgba(255,255,255,.08);--card:rgba(255,255,255,.05);--soft:rgba(255,255,255,.06);--segOn:#2A2C34;--up:#22C55E;--down:#EF4444;--glow:#7CFFB2;--dot:#D9FFE8;--grid:rgba(255,255,255,.08);--cross:rgba(255,255,255,.35);--tip:rgba(38,40,48,.9);--pill:#1F2026;--pillInk:#F5F6F8;--btn:rgba(255,255,255,.06);filter:invert(1) hue-rotate(180deg)}
html[data-theme=dark] .md img{filter:none!important}
@media (prefers-color-scheme:dark){html[data-theme=system] .md{--bg:#0B0B0F;--bg2:#1B1C22;--ink:#F5F6F8;--mut:#9AA0AE;--mut2:#7D8392;--line:rgba(255,255,255,.08);--card:rgba(255,255,255,.05);--soft:rgba(255,255,255,.06);--segOn:#2A2C34;--up:#22C55E;--down:#EF4444;--glow:#7CFFB2;--dot:#D9FFE8;--grid:rgba(255,255,255,.08);--cross:rgba(255,255,255,.35);--tip:rgba(38,40,48,.9);--pill:#1F2026;--pillInk:#F5F6F8;--btn:rgba(255,255,255,.06);filter:invert(1) hue-rotate(180deg)}html[data-theme=system] .md img{filter:none!important}}
.md{overflow-x:hidden;overflow-x:clip;width:100%;min-height:100dvh;background:radial-gradient(120% 60% at 50% 0%,var(--bg2) 0%,var(--bg) 60%);color:var(--ink);padding:max(12px,env(safe-area-inset-top)) 0 calc(28px + env(safe-area-inset-bottom));max-width:560px;margin:0 auto;-webkit-tap-highlight-color:transparent}
.md *{box-sizing:border-box}
.md-top{display:flex;justify-content:space-between;align-items:center;padding:6px 16px 0}
.md-round{width:46px;height:46px;border-radius:999px;border:1px solid var(--line);background:var(--btn);color:var(--ink);display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px)}
.md-round.sm{width:44px;height:44px;flex:none}
.md-id{display:flex;align-items:center;gap:12px;padding:18px 16px 8px}
.md-logo{width:44px;height:44px;border-radius:999px;background:#2F74EB;display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none}
.md-logo img{width:100%;height:100%;object-fit:contain}
.md-logo b{font-size:11px;font-weight:700;color:#fff}
.md-name{flex:1;min-width:0}
.md-name h1{margin:0;font-size:20px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-name span{font-size:13px;color:var(--mut)}
.md-price{text-align:right;display:flex;flex-direction:column;gap:3px;flex:none}
.md-price strong{font-size:22px;font-weight:700;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.md-price span{display:inline-flex;align-items:center;justify-content:flex-end;gap:3px;font-size:12px;font-weight:500}
.md-price .up{color:var(--up)}.md-price .down{color:var(--down)}
.md-chart{position:relative;margin:6px 0 0;padding:0 0 0 12px;overflow:hidden;touch-action:pan-y;user-select:none;-webkit-user-select:none;min-height:250px;transition:opacity .2s}
.md-chart.busy{opacity:.6}
.md-chart svg{display:block;overflow:visible}
.md-up{fill:var(--up);stroke:var(--up)}.md-down{fill:var(--down);stroke:var(--down)}
.md-ln-up{fill:none;stroke:var(--up)}.md-ln-down{fill:none;stroke:var(--down)}
.md-s-up{stop-color:var(--up)}.md-s-down{stop-color:var(--down)}.md-s-glow{stop-color:var(--glow)}
.md-grid-l{stroke:var(--grid)}.md-last-l{stroke:var(--cross);opacity:.7}.md-cross{stroke:var(--cross)}.md-dot{fill:var(--dot)}
.md-pill-bg{fill:var(--pill)}
.md-ax{font-size:11px;fill:var(--mut2)}
.md-pill{font-size:11px;font-weight:700;fill:var(--pillInk)}
.md-tip{position:absolute;width:178px;padding:10px 12px;border-radius:14px;background:var(--tip);border:1px solid var(--line);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);pointer-events:none;display:flex;flex-direction:column;gap:4px}
.md-row{display:flex;justify-content:space-between;gap:8px;font-size:11.5px}
.md-row span{color:var(--mut)}.md-row b{font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap}
.md-empty{margin:0;padding:90px 16px;text-align:center;color:var(--mut2);font-size:14px}
.md-ctl{display:flex;align-items:center;gap:10px;padding:14px 16px 6px}
.md-seg{flex:1;display:flex;padding:4px;border-radius:16px;background:var(--soft);border:1px solid var(--line)}
.md-seg button{flex:1;height:38px;border:0;border-radius:12px;background:transparent;color:var(--mut);font:inherit;font-size:13px;font-weight:500;cursor:pointer;transition:background .2s,color .2s}
.md-seg button.on{background:var(--segOn);color:var(--ink);font-weight:700}
.md-sec{padding:18px 16px 4px}
.md-sec h2{margin:0 0 12px;font-size:17px;font-weight:700}
.md-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.md-stat{padding:12px 14px;border-radius:16px;background:var(--card);border:1px solid var(--line);display:flex;flex-direction:column;gap:4px}
.md-stat span{font-size:12px;color:var(--mut)}.md-stat b{font-size:15px;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.md-dots{display:none}
@media (max-width:720px){
  .md-grid{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;margin:0 -16px;padding:2px 16px 4px;gap:10px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
  .md-grid::-webkit-scrollbar{display:none}
  .md-stat{flex:0 0 42%;scroll-snap-align:start;padding:14px 16px;gap:8px}
  .md-stat b{font-size:17px;font-weight:700}
  .md-dots{display:flex;justify-content:center;gap:6px;margin:10px 0 0}
  .md-dots i{width:6px;height:6px;border-radius:999px;background:var(--line);transition:width .25s,background .25s}
  .md-dots i.on{width:18px;background:#2F74EB}
}
.md-range{margin-top:10px;padding:14px;border-radius:16px;background:var(--card);border:1px solid var(--line)}
.md-range-h{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--mut);margin-bottom:10px}
.md-range-h span:last-child{color:var(--ink);font-variant-numeric:tabular-nums}
.md-bar{position:relative;height:6px;border-radius:999px;background:linear-gradient(90deg,var(--down),#F59E0B,var(--up))}
.md-bar i{position:absolute;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:999px;background:#fff;border:3px solid var(--ink)}
.md-ai{display:flex;align-items:center;gap:12px;margin:16px 16px 0;padding:14px;border-radius:18px;background:linear-gradient(120deg,rgba(124,58,237,.12),rgba(47,116,235,.12));border:1px solid rgba(124,58,237,.25);color:var(--ink);text-decoration:none}
.md-ai>span:nth-child(2){flex:1;display:flex;flex-direction:column;gap:2px}
.md-ai strong{font-size:14px;font-weight:700}.md-ai small{font-size:12px;color:var(--mut)}
.md-orb{width:36px;height:36px;border-radius:999px;flex:none;background:radial-gradient(circle at 30% 30%,#F0ABFC,#C084FC 40%,#7C3AED 75%,#2F74EB);animation:md-hue 6s ease-in-out infinite}
@keyframes md-hue{50%{filter:hue-rotate(-30deg)}}
.md-news{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.md-news a{display:flex;gap:12px;align-items:center;padding:10px 0;border-top:1px solid var(--line);color:inherit;text-decoration:none}
.md-news li:first-child a{border-top:0}
.md-news img,.md-ph{width:72px;height:56px;border-radius:12px;object-fit:cover;flex:none;background:var(--soft)}
.md-news span{display:flex;flex-direction:column;gap:4px;min-width:0}
.md-news strong{font-size:14px;font-weight:500;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.md-news small{font-size:12px;color:var(--mut2)}
.md-note{margin:18px 16px 0;font-size:11px;color:var(--mut2);text-align:center}
.md-sheet-bg{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;justify-content:center}
.md-sheet{width:100%;max-width:560px;background:var(--bg2);color:var(--ink);border-radius:24px 24px 0 0;padding:10px 16px calc(16px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:6px;animation:md-up .22s ease-out}
@keyframes md-up{from{transform:translateY(30px);opacity:.5}}
.md-grab{width:40px;height:4px;border-radius:999px;background:var(--line);align-self:center;margin-bottom:8px}
.md-sheet button,.md-sheet a{height:52px;border:0;border-radius:14px;background:var(--soft);color:var(--ink);font:inherit;font-size:15px;font-weight:500;text-align:left;padding:0 16px;display:flex;align-items:center;text-decoration:none;cursor:pointer}
.md-sheet .md-cancel{justify-content:center;background:transparent;color:var(--mut)}
.md-toast{position:fixed;left:50%;bottom:calc(24px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:70;padding:10px 16px;border-radius:999px;background:var(--ink);color:var(--bg);font-size:13px;font-weight:500}
.md{padding-bottom:calc(100px + env(safe-area-inset-bottom))!important}
.md-ads{padding:0 16px}.md-ads .oas{margin:4px 0 8px}
.md-bar-nav{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;align-items:center;gap:8px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:var(--bg2);border-top:1px solid var(--line);max-width:560px;margin:0 auto}
.md-back{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 20px 0 16px;border:0;border-radius:999px;background:var(--ink);color:var(--bg2);font:inherit;font-size:15px;font-weight:700;cursor:pointer;flex:none}
.md-chip{display:inline-flex;align-items:center;gap:8px;height:48px;padding:0 16px;border:0;border-radius:999px;background:var(--soft);color:var(--ink);font:inherit;font-size:15px;font-weight:500;cursor:pointer;flex:none;transition:background .2s,color .2s,transform .15s}
.md-chip:active{transform:scale(.96)}
.md-chip b{font-weight:500}
.md-chip .md-rx-ic,.md-chip.ic{color:#2F74EB}
.md-chip.ic{width:48px;justify-content:center;padding:0}
.md-chip.ic.on{color:#F59E0B}
.md-chip.bullish .md-rx-ic{color:var(--up)}.md-chip.bearish .md-rx-ic{color:var(--down)}.md-chip.neutral .md-rx-ic{color:var(--mut)}
.md-rx-ic{display:inline-flex}
.md-ring{position:relative;margin-left:auto;width:46px;height:46px;display:flex;align-items:center;justify-content:center;flex:none}
.md-ring svg{position:absolute;inset:0}
.md-ring-bg{stroke:var(--soft)}.md-ring-fg{stroke:#2F74EB;transition:stroke-dasharray .2s}
.md-ring b{font-size:11px;font-weight:700;color:#2F74EB}
.md-rx-bg{position:fixed;inset:0;z-index:49}
.md-rx{position:absolute;left:12px;right:12px;bottom:calc(100% + 8px);padding:14px;border-radius:20px;background:var(--bg2);border:1px solid var(--line);box-shadow:0 12px 32px rgba(15,23,42,.14);display:flex;flex-direction:column;gap:10px;animation:md-pop .2s cubic-bezier(.2,.8,.2,1.2)}
@keyframes md-pop{from{transform:translateY(10px) scale(.97);opacity:0}}
.md-rx>strong{font-size:14px;font-weight:700}
.md-rx-row{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.md-rx-b{display:flex;flex-direction:column;align-items:center;gap:4px;padding:12px 6px;border-radius:16px;border:1.5px solid var(--line);background:var(--card);color:var(--ink);font:inherit;cursor:pointer;transition:border-color .2s,background .2s,transform .15s}
.md-rx-b:active{transform:scale(.95)}
.md-rx-b .md-rx-ic{width:34px;height:34px;border-radius:999px;align-items:center;justify-content:center;background:var(--soft)}
.md-rx-b.bullish .md-rx-ic{color:var(--up)}.md-rx-b.bearish .md-rx-ic{color:var(--down)}.md-rx-b.neutral .md-rx-ic{color:var(--mut)}
.md-rx-b b{font-size:13px;font-weight:700}.md-rx-b small{font-size:12px;color:var(--mut)}
.md-rx-b.on.bullish{border-color:var(--up);background:color-mix(in srgb,var(--up) 10%,transparent)}
.md-rx-b.on.bearish{border-color:var(--down);background:color-mix(in srgb,var(--down) 10%,transparent)}
.md-rx-b.on.neutral{border-color:var(--mut);background:var(--soft)}
.md-rx-meter{display:flex;height:6px;border-radius:999px;overflow:hidden;gap:2px}
.md-rx-meter i{flex-basis:0;transition:flex-grow .4s}
.md-rx-meter .bullish{background:var(--up)}.md-rx-meter .neutral{background:var(--line)}.md-rx-meter .bearish{background:var(--down)}
.md-rx-n{font-size:12px;color:var(--mut)}
.md-toast{bottom:calc(84px + env(safe-area-inset-bottom))!important}
@media (prefers-reduced-motion:reduce){.md-orb,.md-sheet,.md-rx{animation:none}}
`;
