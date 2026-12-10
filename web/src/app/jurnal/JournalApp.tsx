"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * Jurnal Trading (semua jenis akun): catat posisi, tutup posisi, P/L otomatis (termasuk biaya),
 * kelipatan risiko R dari stop loss, win rate, profit factor, kurva ekuitas, filter, dan ekspor CSV.
 * Data tersimpan di database lewat BFF /api/me/journal (token di cookie httpOnly).
 */

export type Asset = { symbol: string; name: string; market: string; currency: string; price: number | null };
type Entry = {
  id: string;
  symbol: string;
  market: string;
  side: "long" | "short";
  currency: string;
  entry_price: number;
  exit_price: number | null;
  quantity: number;
  contract_size: number;
  quote_currency: string;
  fx_rate: number | null;
  fx_source: string;
  fees: number;
  stop_loss: number | null;
  take_profit: number | null;
  opened_at: string;
  closed_at: string | null;
  strategy: string;
  emotion: string;
  notes: string;
  tags: string[];
  rating: number | null;
  pnl: number | null;
  pnl_pct: number | null;
  r_multiple: number | null;
  hold_hours: number | null;
};
type CurStat = { currency: string; closed: number; net: number; gross_win: number; gross_loss: number; profit_factor: number | null; best: number; worst: number };
type Stats = { total: number; open: number; closed: number; wins: number; losses: number; win_rate: number | null; avg_r: number | null; avg_hold_hours: number | null; currencies: CurStat[]; top_symbols: string[] };
const MARKETS: [string, string][] = [["saham", "Saham"], ["crypto", "Crypto"], ["forex", "Forex"], ["komoditas", "Komoditas"], ["indeks", "Indeks"], ["lainnya", "Lainnya"]];
const CURRENCIES = ["IDR", "USD", "USC", "USDT", "EUR", "SGD"];
/** Nama & keterangan mata uang modal (USC = akun sen: 100 USC = 1 USD). */
const CUR_INFO: Record<string, [string, string]> = {
  IDR: ["Rupiah", "Rp"],
  USD: ["Dolar AS", "$"],
  USC: ["Sen dolar AS · 100 USC = 1 USD", "¢"],
  USDT: ["Tether (stablecoin)", "₮"],
  EUR: ["Euro", "€"],
  SGD: ["Dolar Singapura", "S$"],
};

/** Angka gaya Indonesia: "9.000,5" / "0,25" / "9000.5" / "0.25". */
function parseNum(s: string): number | null {
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const fmt = (n: number, max = 8) => {
  const a = Math.abs(n);
  const d = a >= 1000 ? 2 : a >= 1 ? 4 : max;
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: d }).format(n);
};
const money = (n: number, cur: string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))} ${cur}`;
const dateText = (iso: string) => new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Kurs pasar kini terhadap USD dari API, mis. { USDIDR: 18162.47, EURUSD: 1.126, USDJPY: 158.43 }. */
type Rates = Record<string, number>;
const FX_INV = new Set(["IDR", "JPY", "CHF", "CAD", "SGD", "HKD", "CNY", "MYR"]);
/** Nilai 1 satuan mata uang dalam USD (mid-market), atau null bila kurs belum tersedia. */
const usdPer = (cur: string, rates: Rates): number | null =>
  cur === "USC" ? 0.01 : cur === "USD" || cur === "USDT" || cur === "USDC" ? 1 : FX_INV.has(cur) ? (rates[`USD${cur}`] ? 1 / rates[`USD${cur}`]! : null) : rates[`${cur}USD`] ?? null;
/** Mata uang kuotasi (sama dengan API): forex & logam = mata uang kedua, crypto = USD, saham = mata uang instrumen. */
const quoteCur = (symbol: string, market: string, currency: string, assetCur?: string) => {
  const s = symbol.replace(/[/_-]/g, "");
  if (/^[A-Z]{6}$/.test(s) && (market === "forex" || /^X(AU|AG|PT|PD)/.test(s))) return s.slice(3);
  if (s.endsWith("USDT")) return "USDT";
  if (market === "crypto" && s.endsWith("USD")) return "USD";
  return assetCur || currency;
};
type FxIn = { symbol: string; market: string; currency: string; quote_currency?: string; fx_rate?: number | null; fx_source?: string };
/**
 * Faktor konversi mata uang kuotasi → mata uang P/L (konvensi internasional): kurs tetap broker bila diisi,
 * 1 bila sama, dibagi harga bila mata uang dasar = mata uang akun (USDJPY di akun USD), selain itu kurs pasar.
 */
const fxFactor = (e: FxIn, price: number, rates: Rates, assetCur?: string): number | null => {
  if (e.fx_source === "price") return price > 0 ? 1 / price : null;
  if (e.fx_rate) return e.fx_rate;
  const qc = e.quote_currency || quoteCur(e.symbol, e.market, e.currency, assetCur);
  if (qc === e.currency) return 1;
  const s = e.symbol.replace("/", "");
  if (s.length === 6 && s.slice(0, 3) === e.currency && s.slice(3) === qc) return price > 0 ? 1 / price : null;
  const a = usdPer(qc, rates), b = usdPer(e.currency, rates);
  return a && b ? a / b : null;
};
/** P/L pada harga tertentu = selisih harga × lot × ukuran kontrak × kurs − biaya. */
const pnlAt = (e: FxIn & { side: string; entry_price: number; quantity: number; contract_size: number; fees: number }, price: number, rates: Rates, assetCur?: string) =>
  ((e.side === "short" ? e.entry_price - price : price - e.entry_price) * e.quantity * (e.contract_size || 1)) * (fxFactor(e, price, rates, assetCur) ?? 1) - e.fees;
const qtyLabel = (market: string, symbol: string) => (market === "forex" || symbol.startsWith("XAU") || symbol.startsWith("XAG") ? "Lot" : market === "saham" ? "Lembar saham" : "Jumlah (unit)");
const holdText = (h: number) => (h < 1 ? `${Math.round(h * 60)} mnt` : h < 48 ? `${fmt(h, 1)} jam` : `${fmt(h / 24, 1)} hari`);

const numStr = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));


type Res = { ok: boolean; status: number; data: Record<string, unknown> & { detail?: string; title?: string; errors?: Record<string, string> } };
async function call(method: string, url: string, body?: unknown): Promise<Res> {
  try {
    const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    const data = r.status === 204 ? {} : ((await r.json().catch(() => ({}))) as Res["data"]);
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: { detail: "Koneksi bermasalah. Coba lagi." } };
  }
}

const STAT_ICON: Record<string, string> = {
  "Total transaksi": '<path d="M7 4v16M17 4v16"/><path d="M4 8l3-4 3 4M14 16l3 4 3-4"/>',
  "Win rate": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  "P/L bersih": '<path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/>',
  "Total semua mata uang": '<circle cx="9" cy="10" r="5"/><path d="M14.5 7.5a5 5 0 1 1-3.6 9"/>',
  "Profit factor": '<path d="M5 19V10M12 19V5M19 19v-7"/>',
  "Rata-rata R": '<path d="M6 18L18 6"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  "Rata-rata durasi": '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M10 3h4"/>',
};

/** Kurva ekuitas: P/L kumulatif posisi yang ditutup (per mata uang). */
function Equity({ items, currency }: { items: Entry[]; currency: string }) {
  const pts = items
    .filter((e) => e.pnl !== null && e.closed_at && e.currency === currency)
    .sort((a, b) => +new Date(a.closed_at!) - +new Date(b.closed_at!));
  if (pts.length < 2) return <p style={{ margin: 0, fontSize: 13, color: "#5F6B7D" }}>Kurva ekuitas tampil setelah minimal 2 posisi {currency} ditutup.</p>;
  let acc = 0;
  const ys = [0, ...pts.map((e) => (acc += e.pnl!))];
  const W = 640, H = 160, P = 10;
  const hi = Math.max(...ys), lo = Math.min(...ys), span = hi - lo || 1;
  const x = (i: number) => P + (i / (ys.length - 1)) * (W - 2 * P);
  const y = (v: number) => P + ((hi - v) / span) * (H - 2 * P);
  const d = ys.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const up = ys[ys.length - 1]! >= 0;
  const col = up ? "#16A34A" : "#DC2626";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Kurva ekuitas ${currency}`} style={{ width: "100%", height: "auto" }}>
      <line x1={P} x2={W - P} y1={y(0)} y2={y(0)} stroke="#CBD5E1" strokeDasharray="4 4" />
      <path d={`${d} L${x(ys.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={col} opacity={0.08} />
      <path d={d} fill="none" stroke={col} strokeWidth={2.2} strokeLinejoin="round" />
    </svg>
  );
}

export default function JournalApp({ firstName, assets }: { firstName: string; assets: Asset[] }) {
  // Slider statistik (ponsel): indikator halaman mengikuti posisi gulir.
  const statsRef = useRef<HTMLDivElement>(null);
  const [statIdx, setStatIdx] = useState(0);
  const onStatsScroll = () => {
    const el = statsRef.current;
    const first = el?.firstElementChild as HTMLElement | null;
    if (!el || !first) return;
    setStatIdx(Math.min(6, Math.round(el.scrollLeft / (first.offsetWidth + 10))));
  };
  const [items, setItems] = useState<Entry[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rates, setRates] = useState<Rates>({});
  const [totals, setTotals] = useState<{ usd?: number; idr?: number }>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"all" | "open" | "closed">("all");
  const [q, setQ] = useState("");
  const [mkt, setMkt] = useState("");
  const [armed, setArmed] = useState<string | null>(null);
  const [toast, setToast] = useState("");
  const [cur, setCur] = useState("");
  const [balance, setBalance] = useState<{ currency: string; opening_balance: number; closed_pnl: number; saldo: number } | null>(null);
  const [balEdit, setBalEdit] = useState(false);
  const [balOpen, setBalOpen] = useState("");
  const [balCur, setBalCur] = useState("IDR");
  const [busy, setBusy] = useState(false);
  const [sheetErr, setSheetErr] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const bySym = useMemo(() => new Map(assets.map((a) => [a.symbol, a])), [assets]);

  const flash = (t: string) => {
    setToast(t);
    window.setTimeout(() => setToast(""), 3200);
  };
  const load = useCallback(async () => {
    const r = await call("GET", "/api/me/journal");
    setLoading(false);
    if (r.status === 401) return location.assign("/masuk?next=%2Fjurnal");
    if (!r.ok) {
      const detail = r.data.detail || r.data.title || "Jurnal gagal dimuat.";
      return setErr(r.status >= 500 ? `${detail} Pastikan migrasi database hingga journal_balances (0026) sudah dijalankan.` : detail);
    }
    setErr("");
    setItems((r.data.data as Entry[]) ?? []);
    setStats((r.data.stats as Stats) ?? null);
    setRates((r.data.rates as Rates) ?? {});
    setTotals((r.data.totals as { usd?: number; idr?: number }) ?? {});
    const bal = r.data.balance as { currency: string; opening_balance: number; closed_pnl: number; saldo: number } | undefined;
    if (bal) {
      setBalance(bal);
      setBalOpen(numStr(bal.opening_balance));
      setBalCur(bal.currency);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (stats?.currencies.length && !stats.currencies.some((c) => c.currency === cur)) setCur(stats.currencies[0]!.currency);
  }, [stats, cur]);

  const shown = items.filter(
    (e) =>
      (tab === "all" || (tab === "open" ? e.exit_price === null : e.exit_price !== null)) &&
      (!mkt || e.market === mkt) &&
      (!q || e.symbol.includes(q.toUpperCase()) || e.strategy.toLowerCase().includes(q.toLowerCase()) || e.tags.some((t) => t.toLowerCase().includes(q.toLowerCase()))),
  );

  const unreal = (e: Entry): number | null => {
    const p = bySym.get(e.symbol)?.price;
    if (e.exit_price !== null || !p) return null;
    return pnlAt(e, p, rates, bySym.get(e.symbol)?.currency);
  };
  /** Setara Rupiah dengan kurs pasar kini (informasi; P/L tersimpan memakai kurs saat ditutup). */
  const idrOf = (v: number, cur: string) => {
    if (cur === "IDR") return null;
    const u = usdPer(cur, rates), i = usdPer("IDR", rates);
    return u && i ? (v * u) / i : null;
  };

  const saveBalance = async () => {
    if (busy) return;
    const opening = parseNum(balOpen);
    if (opening === null || opening < 0) return setSheetErr("Isi nominal modal awal (angka 0 atau lebih).");
    setBusy(true);
    setSheetErr("");
    const r = await call("PUT", "/api/me/journal/balance", { currency: balCur, opening_balance: opening });
    setBusy(false);
    if (!r.ok) {
      const e = r.data.errors ? Object.values(r.data.errors)[0] : "";
      return setSheetErr(e || (r.status >= 500 ? "Server sedang bermasalah, modal belum tersimpan. Coba lagi sebentar." : r.data.detail || "Gagal menyimpan modal."));
    }
    setBalEdit(false);
    flash(`Modal awal ${fmt(opening)} ${balCur} disimpan.`);
    void load();
  };

  const remove = async (e: Entry) => {
    if (armed !== e.id) {
      setArmed(e.id);
      window.setTimeout(() => setArmed((a) => (a === e.id ? null : a)), 4000);
      return;
    }
    const r = await call("DELETE", `/api/me/journal/${e.id}`);
    if (!r.ok && r.status !== 404) return flash(r.data.detail || "Gagal menghapus.");
    setArmed(null);
    flash("Catatan dihapus.");
    void load();
  };

  const exportCsv = () => {
    const head = ["Tanggal masuk", "Tanggal keluar", "Aset", "Pasar", "Posisi", "Mata uang", "Harga masuk", "Harga keluar", "Jumlah", "Biaya", "Stop loss", "Take profit", "P/L", "P/L %", "R", "Strategi", "Emosi", "Rating", "Tag", "Catatan"];
    const esc = (v: unknown) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = items.map((e) => [e.opened_at, e.closed_at ?? "", e.symbol, e.market, e.side, e.currency, e.entry_price, e.exit_price ?? "", e.quantity, e.fees, e.stop_loss ?? "", e.take_profit ?? "", e.pnl ?? "", e.pnl_pct ?? "", e.r_multiple ?? "", e.strategy, e.emotion, e.rating ?? "", e.tags.join(" "), e.notes]);
    const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `jurnal-trading-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const cs = stats?.currencies.find((c) => c.currency === cur);

  // —— Grafik mini: candle harian nyata (cache bersama API, limit sama dengan halaman market) ——
  const [spark, setSpark] = useState<Record<string, number[]>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const top = useMemo(() => {
    const m = new Map<string, { symbol: string; market: string; currency: string; n: number; pnl: number; last: number }>();
    for (const e of items) {
      const v = e.pnl ?? unreal(e) ?? 0;
      const t = +new Date(e.closed_at ?? e.opened_at);
      const g = m.get(e.symbol) ?? { symbol: e.symbol, market: e.market, currency: e.currency, n: 0, pnl: 0, last: 0 };
      g.n += 1;
      if (g.currency === e.currency) g.pnl += v;
      g.last = Math.max(g.last, t);
      m.set(e.symbol, g);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || b.last - a.last).slice(0, 6);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, rates]);
  useEffect(() => {
    const want = [...new Set([...top.map((t) => t.symbol), ...shown.slice(0, 8).map((e) => e.symbol)])].filter((s) => bySym.has(s) && !(s in spark));
    if (!want.length) return;
    let off = false;
    void Promise.all(
      want.map(async (sym) => {
        try {
          const r = await fetch(`/api/market/candles?symbol=${encodeURIComponent(sym)}&interval=1day&limit=260`);
          const j = (await r.json()) as { data?: { c: number }[] };
          return [sym, (j.data ?? []).slice(-30).map((c) => c.c)] as const;
        } catch {
          return [sym, [] as number[]] as const;
        }
      }),
    ).then((rows) => {
      if (!off) setSpark((o) => ({ ...o, ...Object.fromEntries(rows) }));
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [top, items, tab, mkt, q]);

  const nFilters = (tab !== "all" ? 1 : 0) + (mkt ? 1 : 0) + (q.trim() ? 1 : 0);
  const saldo = balance?.saldo ?? null;
  const [intPart, decPart] = splitMoney(saldo ?? 0);
  const growth = balance && balance.opening_balance ? (balance.closed_pnl / balance.opening_balance) * 100 : null;
  const list = all ? shown : shown.slice(0, 6);

  return (
    <main className="jr">
      <style>{CSS}</style>

      {/* —— Kepala: sapaan, saldo, aksi —— */}
      <section className="jr-hero">
        <div className="jr-glow" aria-hidden="true" />
        <div className="jr-wrap">
          <div className="jr-top">
            <Link href="/akun" className="jr-avatar" aria-label="Kembali ke profil">
              {firstName.slice(0, 1).toUpperCase()}
            </Link>
            <span className="jr-hello">
              <strong>Halo, {firstName}</strong>
              <span>Jurnal Trading · Aurora AI</span>
            </span>
            <span className="jr-sp" />
            <Link href="/ai" className="jr-iconbtn" aria-label="Tanya Aurora AI">
              <Ico d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
            </Link>
            <Link href="/notifikasi" className="jr-iconbtn" aria-label="Notifikasi">
              <Ico d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z M10 20a2 2 0 0 0 4 0" />
            </Link>
          </div>

          <div className="jr-balance">
            <span className="jr-label">
              Saldo jurnal <i className="jr-dot" />
            </span>
            <div className="jr-amount">
              <span className="jr-cur">{balance?.currency ?? "IDR"}</span>
              <strong>{saldo === null ? "–" : intPart}</strong>
              {saldo !== null ? <span className="jr-dec">,{decPart}</span> : null}
            </div>
            <div className="jr-sub">
              <span>{balance ? `P/L tertutup ${money(balance.closed_pnl, balance.currency)}` : "Atur modal awal untuk mulai melacak saldo"}</span>
              {growth !== null ? <span className={`jr-chip ${growth >= 0 ? "up" : "down"}`}>{growth >= 0 ? "▲" : "▼"} {pctFmt(Math.abs(growth))}%</span> : null}
              <button type="button" className="jr-curbtn" onClick={() => setBalEdit(true)} aria-haspopup="dialog">
                {balance?.currency ?? balCur} ▾
              </button>
            </div>
          </div>

          <nav className="jr-actions" aria-label="Aksi jurnal">
            <Link href="/jurnal/baru" className="jr-act">
              <span>
                <Ico d="M12 5v14M5 12h14" />
              </span>
              Catat
            </Link>
            <button type="button" className="jr-act" onClick={() => setBalEdit(true)}>
              <span>
                <Ico d="M4 7h16v12H4z M4 10h16 M8 15h3" />
              </span>
              Modal
            </button>
            <button type="button" className="jr-act" onClick={exportCsv} disabled={!items.length}>
              <span>
                <Ico d="M12 4v11 M7.5 10.5L12 15l4.5-4.5 M5 19h14" />
              </span>
              Ekspor
            </button>
            <button type="button" className="jr-act" onClick={() => document.getElementById("jr-stats")?.scrollIntoView({ behavior: "smooth" })}>
              <span>
                <Ico d="M5 5h5v5H5z M14 5h5v5h-5z M5 14h5v5H5z M14 14h5v5h-5z" />
              </span>
              Statistik
            </button>
          </nav>

          {top.length ? (
            <div className="jr-stack" aria-hidden="true">
              {top.slice(0, 3).map((t) => (
                <span key={t.symbol} style={{ background: badgeBg(t.market) }}>
                  {t.symbol.slice(0, 1)}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <div className="jr-wrap jr-body">
        {err ? (
          <div className="jr-err">
            {err}{" "}
            <button type="button" onClick={() => void load()}>
              Coba lagi
            </button>
          </div>
        ) : null}

        {/* —— Aset teratas —— */}
        {top.length ? (
          <section>
            <div className="jr-h">
              <h2>Aset teratas</h2>
              <Link href="/market">Market</Link>
            </div>
            <div className="jr-cards">
              {top.map((t) => {
                const a = bySym.get(t.symbol);
                const up = t.pnl >= 0;
                return (
                  <Link key={t.symbol} href={`/market/${encodeURIComponent(t.symbol)}`} className="jr-coin">
                    <span className="jr-coin-top">
                      <span className="jr-badge" style={{ background: badgeBg(t.market) }}>
                        {t.symbol.slice(0, 3)}
                      </span>
                      <span className="jr-coin-name">
                        <strong>{a?.name ?? t.symbol}</strong>
                        <span>{t.symbol}</span>
                      </span>
                    </span>
                    <strong className="jr-coin-px">{a?.price ? fmt(a.price) : "–"}</strong>
                    <span className="jr-coin-meta">
                      {t.n} transaksi · <b className={up ? "up" : "down"}>{money(t.pnl, t.currency)}</b>
                    </span>
                    <Area values={spark[t.symbol]} />
                    <span className="jr-coin-go" aria-hidden="true">
                      ↗
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}

        {/* —— Transaksi —— */}
        <section>
          <div className="jr-h">
            <h2>Transaksi</h2>
            <button type="button" className={`jr-filterbtn${nFilters ? " on" : ""}`} onClick={() => setFilterOpen(true)} aria-haspopup="dialog">
              <Ico d="M4 6h16 M7 12h10 M10 18h4" />
              Filter{nFilters ? <b>{nFilters}</b> : null}
            </button>
          </div>
          {nFilters ? (
            <div className="jr-filterbar">
              <span className="jr-filtersum">
                {tab !== "all" ? <span>{tab === "open" ? "Terbuka" : "Ditutup"}</span> : null}
                {mkt ? <span>{MARKETS.find(([v]) => v === mkt)?.[1] ?? mkt}</span> : null}
                {q ? <span>“{q}”</span> : null}
              </span>
              <button
                type="button"
                className="jr-reset"
                onClick={() => {
                  setTab("all");
                  setMkt("");
                  setQ("");
                }}
              >
                Reset
              </button>
            </div>
          ) : null}

          {loading ? <p className="jr-muted">Memuat jurnal…</p> : null}
          {!loading && !err && !items.length ? (
            <div className="jr-empty">
              <strong>Jurnal kamu masih kosong</strong>
              <span>Catat transaksi pertamamu: aset, harga masuk, jumlah, stop loss, dan alasan masuk. P/L dan statistik dihitung otomatis.</span>
              <Link href="/jurnal/baru">+ Catat transaksi pertama</Link>
            </div>
          ) : null}
          {!loading && items.length > 0 && !shown.length ? <p className="jr-muted">Tidak ada catatan yang cocok dengan filter.</p> : null}

          <div className="jr-list">
            {list.map((e) => {
              const u = unreal(e);
              const p = e.pnl ?? u;
              const live = bySym.get(e.symbol)?.price;
              const isOpen = open === e.id;
              const pct = e.pnl_pct ?? (u !== null && e.entry_price ? (((e.side === "short" ? e.entry_price - (live ?? e.entry_price) : (live ?? e.entry_price) - e.entry_price) / e.entry_price) * 100) : null);
              return (
                <article key={e.id} className={`jr-tx${isOpen ? " open" : ""}`}>
                  <button type="button" className="jr-tx-row" onClick={() => setOpen(isOpen ? null : e.id)} aria-expanded={isOpen}>
                    <span className="jr-badge" style={{ background: badgeBg(e.market) }}>
                      {e.symbol.slice(0, 3)}
                    </span>
                    <span className="jr-tx-name">
                      <strong>{e.symbol}</strong>
                      <span>
                        {e.side === "long" ? "Long" : "Short"} · {e.exit_price === null ? "Terbuka" : "Ditutup"} · {new Date(e.closed_at ?? e.opened_at).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}
                      </span>
                    </span>
                    <Bars values={spark[e.symbol]} up={(p ?? 0) >= 0} />
                    <span className="jr-tx-amt">
                      <strong className={p === null ? "" : p >= 0 ? "up" : "down"}>{p === null ? "–" : money(p, e.currency)}</strong>
                      <span className={pct === null ? "" : pct >= 0 ? "up" : "down"}>{pct === null ? (e.pnl === null ? "belum terealisasi" : "") : `${pct >= 0 ? "+" : "−"}${pctFmt(Math.abs(pct))}%`}</span>
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="jr-tx-detail">
                      <span className="jr-muted">
                        {dateText(e.opened_at)}
                        {e.closed_at ? ` → ${dateText(e.closed_at)}` : ""}
                        {e.hold_hours !== null ? ` · ${holdText(e.hold_hours)}` : ""}
                        {p !== null && idrOf(p, e.currency) !== null ? ` · ≈ ${money(idrOf(p, e.currency)!, "IDR")}` : ""}
                        {e.r_multiple !== null ? ` · ${e.r_multiple > 0 ? "+" : ""}${fmt(e.r_multiple, 2)}R` : ""}
                      </span>
                      {e.quote_currency && e.quote_currency !== e.currency && e.pnl !== null ? (
                        <span className="jr-muted">
                          {e.fx_source === "price" ? `Dikonversi ${e.quote_currency}→${e.currency} pada harga penutupan` : e.fx_rate ? `Kurs ${e.fx_source === "manual" ? "tetap" : "saat ditutup"}: 1 ${e.quote_currency} = ${fmt(e.fx_rate)} ${e.currency}` : ""}
                        </span>
                      ) : null}
                      <div className="jr-kv">
                        {[
                          ["Masuk", fmt(e.entry_price)],
                          ["Keluar", e.exit_price !== null ? fmt(e.exit_price) : live ? `${fmt(live)} (kini)` : "–"],
                          [qtyLabel(e.market, e.symbol), (e.contract_size || 1) !== 1 ? `${fmt(e.quantity)} × ${fmt(e.contract_size)}` : fmt(e.quantity)],
                          ["Stop loss", e.stop_loss !== null ? fmt(e.stop_loss) : "–"],
                          ["Take profit", e.take_profit !== null ? fmt(e.take_profit) : "–"],
                          ["Biaya", e.fees ? fmt(e.fees) : "–"],
                        ].map(([k, v]) => (
                          <span key={k}>
                            <small>{k}</small>
                            {v}
                          </span>
                        ))}
                      </div>
                      {e.strategy || e.emotion || e.rating || e.tags.length ? (
                        <div className="jr-tags">
                          {e.strategy ? <span>Strategi: {e.strategy}</span> : null}
                          {e.emotion ? <span>Emosi: {e.emotion}</span> : null}
                          {e.rating ? <span>{"★".repeat(e.rating)}{"☆".repeat(5 - e.rating)}</span> : null}
                          {e.tags.map((t) => (
                            <span key={t}>#{t}</span>
                          ))}
                        </div>
                      ) : null}
                      {e.notes ? <p className="jr-notes">{e.notes}</p> : null}
                      <div className="jr-row-actions">
                        {e.exit_price === null ? (
                          <Link href={`/jurnal/${e.id}/tutup`} className="primary">
                            Tutup posisi
                          </Link>
                        ) : null}
                        <Link href={`/jurnal/${e.id}`}>Ubah</Link>
                        <button type="button" onClick={() => void remove(e)} className={armed === e.id ? "danger armed" : "danger"}>
                          {armed === e.id ? "Yakin hapus?" : "Hapus"}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
          {shown.length > 6 ? (
            <button type="button" className="jr-more" onClick={() => setAll((v) => !v)}>
              {all ? "Ringkas" : `Lihat semua (${shown.length})`}
            </button>
          ) : null}
        </section>

        {/* —— Statistik —— */}
        {stats && stats.total > 0 ? (
          <section id="jr-stats">
            <div className="jr-h">
              <h2>Statistik</h2>
            </div>
            <div className="jr-stats" ref={statsRef} onScroll={onStatsScroll}>
              {[
                ["Total transaksi", String(stats.total), `${stats.open} terbuka · ${stats.closed} ditutup`],
                ["Win rate", stats.win_rate === null ? "–" : `${fmt(stats.win_rate, 1)}%`, `${stats.wins} profit · ${stats.losses} loss`],
                ["P/L bersih", cs ? money(cs.net, cs.currency) : "–", cs ? `${cs.closed} posisi ditutup` : "Belum ada posisi ditutup"],
                ["Total semua mata uang", totals.idr !== undefined ? money(totals.idr, "IDR") : "–", totals.usd !== undefined ? `≈ ${money(totals.usd, "USD")} · kurs pasar kini` : "Belum ada posisi ditutup"],
                ["Profit factor", cs?.profit_factor ? fmt(cs.profit_factor, 2) : "–", "Total profit ÷ total loss"],
                ["Rata-rata R", stats.avg_r === null ? "–" : `${stats.avg_r > 0 ? "+" : ""}${fmt(stats.avg_r, 2)}R`, "Dari posisi ber-stop loss"],
                ["Rata-rata durasi", stats.avg_hold_hours === null ? "–" : holdText(stats.avg_hold_hours), stats.top_symbols.length ? `Sering: ${stats.top_symbols.slice(0, 3).join(", ")}` : ""],
              ].map(([k, v, sub]) => {
                const signed = k === "P/L bersih" ? cs?.net : k === "Total semua mata uang" ? totals.idr : undefined;
                return (
                  <div key={k} className={k === "P/L bersih" ? "jr-st hero" : "jr-st"}>
                    <span className="jr-st-ic" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: STAT_ICON[k!] ?? STAT_ICON["Total transaksi"]! }} />
                    </span>
                    <small>{k}</small>
                    <strong className={signed === undefined ? "" : signed >= 0 ? "up" : "down"}>{v}</strong>
                    <span>{sub}</span>
                  </div>
                );
              })}
            </div>
            <div className="jr-st-dots" aria-hidden="true">
              {Array.from({ length: 7 }, (_, i) => (
                <i key={i} className={i === statIdx ? "on" : ""} />
              ))}
            </div>
            {stats.currencies.length ? (
              <div className="jr-equity">
                <div className="jr-h">
                  <h3>Kurva ekuitas</h3>
                  <span className="jr-filters">
                    {stats.currencies.map((c) => (
                      <button key={c.currency} type="button" onClick={() => setCur(c.currency)} className={c.currency === cur ? "on" : ""}>
                        {c.currency}
                      </button>
                    ))}
                  </span>
                </div>
                <Equity items={items} currency={cur} />
                {cs ? (
                  <span className="jr-muted">
                    Terbaik {money(cs.best, cs.currency)} · Terburuk {money(cs.worst, cs.currency)}
                  </span>
                ) : null}
              </div>
            ) : null}
            {rates.USDIDR ? (
              <p className="jr-muted">
                Kurs pasar kini: 1 USD = Rp{fmt(rates.USDIDR, 2)}
                {rates.EURUSD ? ` · 1 EUR = ${fmt(rates.EURUSD)} USD` : ""}
                {rates.USDJPY ? ` · 1 USD = ${fmt(rates.USDJPY, 2)} JPY` : ""} — mid-market (Twelve Data), dapat tertunda. P/L posisi tertutup memakai kurs saat ditutup.
              </p>
            ) : null}
          </section>
        ) : null}
      </div>

      {/* —— Navigasi bawah mengambang —— */}
      <nav className="jr-dock" aria-label="Navigasi jurnal">
        <Link href="/jurnal" className="on" aria-label="Jurnal" aria-current="page">
          <Ico d="M4 19V9l8-5 8 5v10 M9 19v-6h6v6" />
        </Link>
        <Link href="/watchlist" aria-label="Watchlist">
          <Ico d="M4 7h16v12H4z M16 13h2 M4 7l3-3h10l3 3" />
        </Link>
        <Link href="/jurnal/baru" aria-label="Catat transaksi">
          <Ico d="M7 4v16 M17 4v16 M4 8l3-4 3 4 M14 16l3 4 3-4" />
        </Link>
        <Link href="/akun" aria-label="Profil">
          <Ico d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 20c1-4 4-6 7-6s6 2 7 6" />
        </Link>
      </nav>

      {filterOpen ? (
        <FilterSheet
          tab={tab}
          mkt={mkt}
          q={q}
          count={(t, m, qq) =>
            items.filter(
              (e) =>
                (t === "all" || (t === "open" ? e.exit_price === null : e.exit_price !== null)) &&
                (!m || e.market === m) &&
                (!qq || e.symbol.includes(qq.toUpperCase()) || e.strategy.toLowerCase().includes(qq.toLowerCase()) || e.tags.some((x) => x.toLowerCase().includes(qq.toLowerCase()))),
            ).length
          }
          onApply={(t, m, qq) => {
            setTab(t);
            setMkt(m);
            setQ(qq);
            setFilterOpen(false);
          }}
          onClose={() => setFilterOpen(false)}
        />
      ) : null}

      {balEdit ? (
        <BalanceSheet
          value={balOpen}
          currency={balCur}
          busy={busy}
          error={sheetErr}
          rates={rates}
          onValue={setBalOpen}
          onCurrency={setBalCur}
          onSave={() => void saveBalance()}
          onClose={() => {
            setBalEdit(false);
            setSheetErr("");
          }}
        />
      ) : null}

      {toast ? (
        <div role="status" className="jr-toast">
          {toast}
        </div>
      ) : null}
    </main>
  );
}

// ======================================================================= lembar filter (popup dari bawah)
type Tab = "all" | "open" | "closed";
function FilterSheet(p: { tab: Tab; mkt: string; q: string; count: (t: Tab, m: string, q: string) => number; onApply: (t: Tab, m: string, q: string) => void; onClose: () => void }) {
  const [shown, setShown] = useState(false);
  const [t, setT] = useState<Tab>(p.tab);
  const [m, setM] = useState(p.mkt);
  const [qq, setQq] = useState(p.q);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 10);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = p.count(t, m, qq.trim());
  return (
    <div className={`jr-sheet-wrap${shown ? " in" : ""}`} role="presentation" onClick={p.onClose}>
      <div className="jr-sheet" role="dialog" aria-modal="true" aria-labelledby="jr-filter-title" onClick={(e) => e.stopPropagation()}>
        <span className="jr-grip" aria-hidden="true" />
        <div className="jr-sheet-head">
          <h2 id="jr-filter-title">Filter transaksi</h2>
          <button type="button" onClick={p.onClose} aria-label="Tutup">
            ✕
          </button>
        </div>
        <label className="jr-search">
          <Ico d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4" />
          <input value={qq} onChange={(e) => setQq(e.target.value)} onKeyDown={(e) => e.key === "Enter" && p.onApply(t, m, qq.trim())} placeholder="Cari aset, strategi, tag…" aria-label="Cari catatan" />
        </label>
        <span className="jr-sheet-label">Status posisi</span>
        <div className="jr-seg" role="radiogroup" aria-label="Status posisi">
          {([["all", "Semua"], ["open", "Terbuka"], ["closed", "Ditutup"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="radio" aria-checked={t === k} className={t === k ? "on" : ""} onClick={() => setT(k)}>
              {l}
            </button>
          ))}
        </div>
        <span className="jr-sheet-label">Pasar</span>
        <div className="jr-chips" role="radiogroup" aria-label="Pasar">
          {([["", "Semua pasar"], ...MARKETS] as [string, string][]).map(([v, l]) => (
            <button key={v || "all"} type="button" role="radio" aria-checked={m === v} className={m === v ? "on" : ""} onClick={() => setM(v)}>
              {l}
            </button>
          ))}
        </div>
        <div className="jr-sheet-actions">
          <button
            type="button"
            className="jr-sheet-ghost"
            onClick={() => {
              setT("all");
              setM("");
              setQq("");
            }}
          >
            Reset
          </button>
          <button type="button" className="jr-sheet-save" onClick={() => p.onApply(t, m, qq.trim())}>
            Tampilkan {n} transaksi
          </button>
        </div>
      </div>
    </div>
  );
}

// ======================================================================= lembar modal (popup dari bawah)
function BalanceSheet(p: {
  value: string;
  currency: string;
  busy: boolean;
  error: string;
  rates: Rates;
  onValue: (v: string) => void;
  onCurrency: (c: string) => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setShown(true), 10);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && p.onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = parseNum(p.value);
  const u = usdPer(p.currency, p.rates);
  const idr = usdPer("IDR", p.rates);
  const equiv =
    n === null || n === 0
      ? ""
      : p.currency === "USC"
        ? `= ${fmt(n / 100)} USD${u && idr ? ` ≈ Rp${fmt((n * u) / idr, 0)}` : ""}`
        : p.currency !== "IDR" && u && idr
          ? `≈ Rp${fmt((n * u) / idr, 0)} (kurs pasar kini)`
          : p.currency === "IDR" && idr
            ? `≈ ${fmt(n * idr)} USD`
            : "";
  const quick = p.currency === "IDR" ? [1_000_000, 5_000_000, 10_000_000, 50_000_000] : p.currency === "USC" ? [1_000, 10_000, 50_000, 100_000] : [100, 500, 1_000, 10_000];
  return (
    <div className={`jr-sheet-wrap${shown ? " in" : ""}`} role="presentation" onClick={p.onClose}>
      <div className="jr-sheet" role="dialog" aria-modal="true" aria-labelledby="jr-sheet-title" onClick={(e) => e.stopPropagation()}>
        <span className="jr-grip" aria-hidden="true" />
        <div className="jr-sheet-head">
          <h2 id="jr-sheet-title">Atur modal awal</h2>
          <button type="button" onClick={p.onClose} aria-label="Tutup">
            ✕
          </button>
        </div>
        <p className="jr-muted">Saldo jurnal = modal awal + P/L posisi yang sudah ditutup dalam mata uang yang sama.</p>
        <label className="jr-amount-in">
          <span>{CUR_INFO[p.currency]?.[1] ?? p.currency}</span>
          <input
            inputMode="decimal"
            autoFocus
            value={p.value}
            onChange={(e) => p.onValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && p.onSave()}
            placeholder="0"
            aria-label={`Nominal modal dalam ${p.currency}`}
          />
          <b>{p.currency}</b>
        </label>
        <span className="jr-equiv">{equiv || "\u00a0"}</span>
        <div className="jr-quick">
          {quick.map((q) => (
            <button key={q} type="button" onClick={() => p.onValue(String(q))}>
              {fmt(q)}
            </button>
          ))}
        </div>
        <span className="jr-sheet-label">Mata uang akun</span>
        <div className="jr-curs" role="radiogroup" aria-label="Mata uang akun">
          {CURRENCIES.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={p.currency === c} className={p.currency === c ? "on" : ""} onClick={() => p.onCurrency(c)}>
              <strong>{c}</strong>
              <span>{CUR_INFO[c]?.[0] ?? c}</span>
            </button>
          ))}
        </div>
        {p.error ? (
          <p className="jr-sheet-err" role="alert">
            {p.error}
          </p>
        ) : null}
        <button type="button" className="jr-sheet-save" onClick={p.onSave} disabled={p.busy}>
          {p.busy ? "Menyimpan…" : "Simpan modal"}
        </button>
      </div>
    </div>
  );
}

// ======================================================================= komponen kecil
function Ico({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Grafik area mini (harga penutupan harian 30 hari). */
function Area({ values }: { values?: number[] }) {
  if (!values || values.length < 2) return <span className="jr-area-empty" />;
  const W = 220, H = 64;
  const hi = Math.max(...values), lo = Math.min(...values), span = hi - lo || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - 4 - ((v - lo) / span) * (H - 10)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg className="jr-area" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="jr-ag" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2F74EB" stopOpacity=".35" />
          <stop offset="1" stopColor="#2F74EB" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L${W} ${H} L0 ${H} Z`} fill="url(#jr-ag)" />
      <path d={d} fill="none" stroke="#2F74EB" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Batang mini (perubahan harga harian) seperti grafik di baris transaksi referensi. */
function Bars({ values, up }: { values?: number[]; up: boolean }) {
  if (!values || values.length < 3) return <span className="jr-bars" />;
  const v = values.slice(-24);
  const hi = Math.max(...v), lo = Math.min(...v), span = hi - lo || 1;
  return (
    <span className="jr-bars" aria-hidden="true">
      {v.map((x, i) => (
        <i key={i} style={{ height: `${18 + ((x - lo) / span) * 82}%`, background: up ? "#16A34A" : "#DC2626", opacity: 0.35 + (i / v.length) * 0.65 }} />
      ))}
    </span>
  );
}

const pctFmt = (n: number) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

const badgeBg = (market: string) =>
  market === "crypto" ? "linear-gradient(135deg,#F59E0B,#FBBF24)" : market === "forex" ? "linear-gradient(135deg,#0F766E,#2DD4BF)" : market === "komoditas" ? "linear-gradient(135deg,#C2410C,#FB923C)" : "linear-gradient(135deg,#1E40AF,#4285F4)";

/** "12.505.000,00" → ["12.505.000", "00"]. */
function splitMoney(n: number): [string, string] {
  const s = new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  const i = s.lastIndexOf(",");
  return i < 0 ? [s, "00"] : [s.slice(0, i), s.slice(i + 1)];
}

const CSS = `
.jr{min-height:100dvh;background:#F6F8FC;font-family:Roboto,Arial,sans-serif;color:#0B0B0F;padding-bottom:120px}
.jr-wrap{max-width:980px;margin:0 auto;padding:0 20px;box-sizing:border-box;position:relative}
.jr-hero{position:relative;overflow:hidden;color:#FFFFFF;background:radial-gradient(120% 90% at 50% 100%,#2F74EB 0%,#1D4ED8 38%,#0B1F5C 72%,#050B24 100%);border-radius:0 0 36px 36px;padding:max(16px,env(safe-area-inset-top)) 0 28px}
.jr-glow{position:absolute;left:50%;bottom:-140px;width:520px;height:300px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(99,164,250,.55),rgba(99,164,250,0));pointer-events:none}
.jr-top{display:flex;align-items:center;gap:12px;padding-top:6px}
.jr-avatar{width:48px;height:48px;flex:none;border-radius:999px;border:2px solid rgba(255,255,255,.85);background:linear-gradient(135deg,#63A4FA,#2F74EB);display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;font-weight:700;text-decoration:none}
.jr-hello{display:flex;flex-direction:column;gap:2px;min-width:0}
.jr-hello strong{font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jr-hello span{font-size:13px;color:#C7D8FF}
.jr-sp{flex:1}
.jr-iconbtn{width:44px;height:44px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;color:#fff}
.jr-balance{margin-top:22px}
.jr-label{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:#C7D8FF}
.jr-dot{width:8px;height:8px;border-radius:999px;background:#63A4FA;display:inline-block}
.jr-amount{display:flex;align-items:baseline;gap:8px;margin-top:6px}
.jr-cur{font-size:22px;font-weight:500;color:#DCE7FF}
.jr-amount strong{font-size:44px;font-weight:700;letter-spacing:-1px;font-family:Roboto, Arial, sans-serif}
.jr-dec{font-size:22px;font-weight:500;color:#C7D8FF;font-family:Roboto, Arial, sans-serif}
.jr-sub{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:6px;font-size:13px;color:#C7D8FF}
.jr-chip{padding:3px 10px;border-radius:999px;font-weight:500;background:rgba(255,255,255,.14)}
.jr-chip.up{color:#86EFAC}.jr-chip.down{color:#FCA5A5}
.jr-curbtn{padding:4px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:13px;cursor:pointer}
.jr-actions{display:flex;justify-content:space-between;gap:8px;margin-top:26px;max-width:440px}
.jr-act{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px;background:none;border:0;color:#fff;font:inherit;font-size:13px;text-decoration:none;cursor:pointer}
.jr-act span{width:56px;height:56px;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center}
.jr-act:hover span{background:rgba(255,255,255,.2)}
.jr-act:disabled{opacity:.5;cursor:not-allowed}
.jr-stack{position:absolute;right:20px;top:118px;display:flex;flex-direction:column;gap:6px;padding:8px 6px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18)}
.jr-stack span{width:30px;height:30px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700}
.jr-body{display:flex;flex-direction:column;gap:26px;margin-top:24px}
.jr-h{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.jr-h h2{margin:0;font-size:18px;font-weight:700}
.jr-h h3{margin:0;font-size:16px;font-weight:700}
.jr-h a,.jr-h>button:not(.jr-filterbtn){color:#2F74EB;font-size:14px;text-decoration:none;background:none;border:0;font:inherit;cursor:pointer}
.jr-cards{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-left:20px;padding-bottom:4px;margin:0 -20px;padding-left:20px;padding-right:20px}
.jr-coin{position:relative;flex:none;width:230px;scroll-snap-align:start;display:flex;flex-direction:column;gap:6px;padding:16px;border-radius:24px;background:#FFFFFF;border:1px solid #E3EAF4;color:#0B0B0F;text-decoration:none}
.jr-coin-top{display:flex;align-items:center;gap:10px}
.jr-coin-name{display:flex;flex-direction:column;min-width:0}
.jr-coin-name strong{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jr-coin-name span{font-size:12px;color:#5F6B7D}
.jr-coin-px{margin-top:6px;font-size:20px;font-family:Roboto, Arial, sans-serif;font-weight:500}
.jr-coin-meta{font-size:12px;color:#5F6B7D}
.jr-coin-meta b{font-weight:500}
.jr-coin-go{position:absolute;right:14px;top:14px;width:30px;height:30px;border-radius:999px;background:#EEF5FF;color:#2F74EB;display:flex;align-items:center;justify-content:center;font-size:14px}
.jr-area{width:100%;height:64px;margin-top:4px}
.jr-area-empty{display:block;height:64px;margin-top:4px;border-radius:12px;background:linear-gradient(180deg,#EEF5FF,#FFFFFF)}
.jr-badge{width:42px;height:42px;flex:none;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;letter-spacing:.2px}
.up{color:#15803D}.down{color:#DC2626}
.jr-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:12px}
.jr-filters button{border:1px solid #E3EAF4;background:#FFFFFF;color:#0B0B0F;border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer}
.jr-filters button.on{background:#2F74EB;border-color:#2F74EB;color:#fff;font-weight:500}
.jr-filters select,.jr-filters input{height:38px;border-radius:999px;border:1px solid #E3EAF4;background:#FFFFFF;padding:0 14px;font:inherit;font-size:14px;color:#0B0B0F}
.jr-filters input{flex:1 1 180px}
.jr-list{display:flex;flex-direction:column;gap:10px}
.jr-tx{background:#FFFFFF;border:1px solid #E3EAF4;border-radius:22px;overflow:hidden}
.jr-tx.open{border-color:#BFD6FB}
.jr-tx-row{width:100%;display:flex;align-items:center;gap:12px;padding:12px 14px;background:none;border:0;font:inherit;color:inherit;text-align:left;cursor:pointer}
.jr-tx-name{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:2px}
.jr-tx-name strong{font-size:16px;font-weight:700}
.jr-tx-name span{font-size:12px;color:#5F6B7D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jr-bars{flex:1 1 0;max-width:150px;min-width:48px;height:34px;display:flex;align-items:flex-end;justify-content:center;gap:2px;margin:0 auto}
.jr-bars i{flex:1;border-radius:1px}
.jr-tx-amt{flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px;text-align:right}
.jr-tx-amt strong{font-family:Roboto, Arial, sans-serif;font-size:15px;font-weight:500}
.jr-tx-amt span{font-size:12px;color:#5F6B7D}
.jr-tx-amt span.up{color:#15803D}.jr-tx-amt span.down{color:#DC2626}
.jr-tx-detail{display:flex;flex-direction:column;gap:10px;padding:0 14px 14px}
.jr-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;font-size:13px;font-family:Roboto, Arial, sans-serif}
.jr-kv span{display:flex;flex-direction:column;gap:2px;padding:8px 10px;border-radius:12px;background:#F6F8FC}
.jr-kv small{font-family:Roboto,Arial,sans-serif;color:#5F6B7D;font-size:11px}
.jr-tags{display:flex;flex-wrap:wrap;gap:6px;font-size:12px}
.jr-tags span{padding:3px 10px;border-radius:999px;background:#EEF5FF;color:#1E40AF}
.jr-notes{margin:0;font-size:14px;line-height:1.55;color:#374151;white-space:pre-wrap}
.jr-row-actions{display:flex;gap:8px;flex-wrap:wrap}
.jr-row-actions a,.jr-row-actions button{border:1px solid #E3EAF4;background:#FFFFFF;color:#0B0B0F;border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;text-decoration:none;cursor:pointer}
.jr-row-actions .primary{background:#2F74EB;border-color:#2F74EB;color:#fff;font-weight:500}
.jr-row-actions .danger{color:#B42318}
.jr-row-actions .danger.armed{border-color:#B42318}
.jr-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px}
.jr-st{position:relative;display:flex;flex-direction:column;gap:4px;padding:16px;border-radius:22px;background:#FFFFFF;border:1px solid #E3EAF4;overflow:hidden}
.jr-st-ic{width:34px;height:34px;border-radius:12px;background:#EEF4FF;color:#2F74EB;display:flex;align-items:center;justify-content:center;margin-bottom:8px}
.jr-st small{font-size:12px;color:#5F6B7D}
.jr-st strong{font-size:22px;font-family:Roboto, Arial, sans-serif;font-weight:700;letter-spacing:-.01em;word-break:break-word}
.jr-st>span:last-child{font-size:12px;color:#9AA6B8;line-height:1.4}
.jr-st.hero{background:linear-gradient(145deg,#1E56C8 0%,#2F74EB 55%,#5B9BFF 100%);border-color:transparent;color:#fff}
.jr-st.hero::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:999px;background:rgba(255,255,255,.12)}
.jr-st.hero .jr-st-ic{background:rgba(255,255,255,.18);color:#fff}
.jr-st.hero small,.jr-st.hero>span:last-child{color:rgba(255,255,255,.8)}
.jr-st.hero strong,.jr-st.hero strong.up,.jr-st.hero strong.down{color:#fff}
.jr-st-dots{display:none}
@media (max-width:720px){
  .jr-stats{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;margin:0 -16px;padding:2px 16px 4px;gap:10px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
  .jr-stats::-webkit-scrollbar{display:none}
  .jr-st{flex:0 0 64%;scroll-snap-align:start;min-height:150px;box-sizing:border-box}
  .jr-st-dots{display:flex;justify-content:center;gap:6px;margin:10px 0 2px}
  .jr-st-dots i{width:6px;height:6px;border-radius:999px;background:#D5DEEB;transition:width .25s,background .25s}
  .jr-st-dots i.on{width:18px;background:#2F74EB}
}
.jr-equity{margin-top:12px;padding:16px;border-radius:22px;background:#FFFFFF;border:1px solid #E3EAF4;display:flex;flex-direction:column;gap:6px}
.jr-equity .jr-filters{margin:0}
.jr-muted{margin:0;font-size:13px;color:#5F6B7D}
#jr-stats>p.jr-muted{margin-top:12px;padding:12px 14px;border-radius:16px;background:#F1F5FB;font-size:12px;line-height:1.5}
.jr-err{padding:14px 16px;border-radius:18px;background:#FEF4F4;border:1px solid #F5C2C2;color:#991B1B;font-size:14px}
.jr-err button{margin-left:6px;border:1px solid #F5C2C2;background:#fff;border-radius:999px;padding:6px 12px;font:inherit;cursor:pointer}
.jr-empty{display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;padding:28px;border-radius:22px;background:#FFFFFF;border:1px solid #E3EAF4}
.jr-empty strong{font-size:18px}
.jr-empty span{font-size:14px;color:#5F6B7D;max-width:420px;line-height:1.5}
.jr-empty a{background:#2F74EB;color:#fff;border-radius:999px;padding:12px 18px;font-size:15px;font-weight:500;text-decoration:none}
.jr-dock{position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:20;display:flex;gap:2px;padding:6px;border-radius:999px;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);border:1px solid rgba(203,213,225,.7)}
.jr-dock a{width:52px;height:42px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#5F6B7D}
.jr-dock a.on{width:60px;background:linear-gradient(180deg,#4285F4,#2F74EB);color:#fff}
.jr-dock a:not(.on):hover{color:#0B0B0F}
.jr-sheet-wrap{position:fixed;inset:0;z-index:50;background:rgba(11,11,15,0);display:flex;align-items:flex-end;justify-content:center;transition:background .2s}
.jr-sheet-wrap.in{background:rgba(11,11,15,.45)}
.jr-sheet{width:100%;max-width:560px;max-height:92dvh;overflow-y:auto;box-sizing:border-box;background:#FFFFFF;border-radius:28px 28px 0 0;padding:10px 20px calc(20px + env(safe-area-inset-bottom));display:flex;flex-direction:column;gap:12px;transform:translateY(100%);transition:transform .25s ease}
.jr-sheet-wrap.in .jr-sheet{transform:translateY(0)}
.jr-grip{align-self:center;width:44px;height:5px;border-radius:999px;background:#DCE3EE}
.jr-sheet-head{display:flex;align-items:center;justify-content:space-between}
.jr-sheet-head h2{margin:0;font-size:20px;font-weight:700}
.jr-sheet-head button{width:40px;height:40px;border-radius:999px;border:1px solid #E3EAF4;background:#fff;font-size:16px;cursor:pointer;color:#0B0B0F}
.jr-amount-in{display:flex;align-items:center;gap:10px;padding:0 16px;height:68px;border-radius:20px;border:1.5px solid #2F74EB;background:#F6F8FC}
.jr-amount-in span{font-size:22px;color:#5F6B7D;min-width:22px}
.jr-amount-in input{flex:1;min-width:0;border:0;outline:none;background:transparent;font-family:Roboto, Arial, sans-serif;font-size:30px;font-weight:500;color:#0B0B0F}
.jr-amount-in b{font-size:15px;font-weight:700;color:#2F74EB}
.jr-equiv{font-size:13px;color:#5F6B7D;min-height:18px}
.jr-quick{display:flex;gap:8px;flex-wrap:wrap}
.jr-quick button{flex:1 1 0;min-width:70px;height:38px;border-radius:999px;border:1px solid #E3EAF4;background:#fff;font-family:Roboto, Arial, sans-serif;font-size:13px;cursor:pointer;color:#0B0B0F}
.jr-sheet-label{font-size:13px;font-weight:500;margin-top:4px}
.jr-curs{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.jr-curs button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:10px 12px;border-radius:16px;border:1px solid #E3EAF4;background:#fff;text-align:left;cursor:pointer;font:inherit;color:#0B0B0F}
.jr-curs button strong{font-size:15px}
.jr-curs button span{font-size:12px;color:#5F6B7D;line-height:1.35}
.jr-curs button.on{border:1.5px solid #2F74EB;background:#EEF5FF}
.jr-curs button.on strong{color:#1E40AF}
.jr-filterbar{display:flex;align-items:center;gap:10px;margin-bottom:12px}
.jr-filterbtn{flex:none;display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;border-radius:999px;border:1px solid #E3EAF4;background:#FFFFFF;color:#0B0B0F;font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.jr-more{width:100%;margin-top:10px;height:44px;border-radius:999px;border:1px solid #E3EAF4;background:#fff;color:#2F74EB;font:inherit;font-size:14px;font-weight:500;cursor:pointer}
.jr-filterbtn svg{width:18px;height:18px}
.jr-filterbtn.on{border-color:#2F74EB;color:#1E40AF;background:#EEF5FF}
.jr-filterbtn b{min-width:20px;height:20px;padding:0 6px;box-sizing:border-box;border-radius:999px;background:#2F74EB;color:#fff;font-size:12px;display:inline-flex;align-items:center;justify-content:center}
.jr-filtersum{flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;white-space:nowrap;scrollbar-width:none}
.jr-filtersum::-webkit-scrollbar{display:none}
.jr-filtersum span{padding:6px 10px;border-radius:999px;background:#EEF5FF;color:#1E40AF;font-size:13px}
.jr-filtersum span.all{background:transparent;color:#5F6B7D;padding:6px 0}
.jr-reset{flex:none;border:0;background:none;color:#2F74EB;font:inherit;font-size:14px;cursor:pointer}
.jr-search{display:flex;align-items:center;gap:10px;height:52px;padding:0 14px;border-radius:16px;border:1px solid #E3EAF4;background:#F6F8FC;color:#5F6B7D}
.jr-search input{flex:1;min-width:0;border:0;outline:none;background:transparent;font:inherit;font-size:15px;color:#0B0B0F}
.jr-search:focus-within{border-color:#2F74EB;background:#fff}
.jr-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;border-radius:999px;background:#EEF2F8}
.jr-seg button{height:42px;border:0;border-radius:999px;background:transparent;font:inherit;font-size:14px;color:#5F6B7D;cursor:pointer}
.jr-seg button.on{background:#FFFFFF;color:#0B0B0F;font-weight:700}
.jr-chips{display:flex;flex-wrap:wrap;gap:8px}
.jr-chips button{border:1px solid #E3EAF4;background:#fff;border-radius:999px;padding:9px 14px;font:inherit;font-size:14px;cursor:pointer;color:#0B0B0F}
.jr-chips button.on{background:#2F74EB;border-color:#2F74EB;color:#fff;font-weight:500}
.jr-sheet-actions{display:flex;gap:10px;margin-top:6px}
.jr-sheet-actions .jr-sheet-save{flex:1;margin-top:0}
.jr-sheet-ghost{flex:none;height:54px;padding:0 22px;border-radius:999px;border:1px solid #E3EAF4;background:#fff;font:inherit;font-size:15px;color:#0B0B0F;cursor:pointer}
.jr-sheet-err{margin:0;padding:10px 12px;border-radius:12px;background:#FEF2F2;color:#B91C1C;font-size:13px}
.jr-sheet-save{height:54px;border:0;border-radius:999px;background:linear-gradient(180deg,#4285F4,#2F74EB);color:#fff;font:inherit;font-size:16px;font-weight:500;cursor:pointer;margin-top:4px}
.jr-sheet-save:disabled{opacity:.7;cursor:progress}
.jr-toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 76px);transform:translateX(-50%);z-index:30;background:#0B0B0F;color:#fff;border-radius:999px;padding:10px 16px;font-size:14px;max-width:90vw}
@media (min-width:900px){.jr-amount strong{font-size:56px}.jr-hero{border-radius:0 0 48px 48px}}
@media (max-width:420px){.jr-bars{max-width:64px;gap:1px}.jr-amount strong{font-size:38px}.jr-stack{display:none}}
@media (prefers-reduced-motion:reduce){.jr *{scroll-behavior:auto!important}}
`;
