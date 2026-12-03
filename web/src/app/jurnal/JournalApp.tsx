"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";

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
const BLUE = "linear-gradient(110deg,#2563EB 0%,#4285F4 35%,#63A4FA 55%,#4285F4 75%,#2563EB 100%)";
const MARKETS: [string, string][] = [["saham", "Saham"], ["crypto", "Crypto"], ["forex", "Forex"], ["komoditas", "Komoditas"], ["indeks", "Indeks"], ["lainnya", "Lainnya"]];
const CURRENCIES = ["IDR", "USD", "USDT", "EUR", "SGD"];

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
  cur === "USD" || cur === "USDT" || cur === "USDC" ? 1 : FX_INV.has(cur) ? (rates[`USD${cur}`] ? 1 / rates[`USD${cur}`]! : null) : rates[`${cur}USD`] ?? null;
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

const card: CSSProperties = { background: "#FFFFFF", border: "1px solid #E3EAF4", borderRadius: 20, padding: 16 };
const input: CSSProperties = { width: "100%", minHeight: 46, boxSizing: "border-box", padding: "0 14px", borderRadius: 14, border: "1px solid #E3EAF4", background: "#F6F8FC", fontSize: 15, color: "#0B0B0F", fontFamily: "inherit" };
const pill = (on: boolean): CSSProperties => ({ border: `1px solid ${on ? "#2F74EB" : "#E3EAF4"}`, background: on ? "#EEF5FF" : "#FFFFFF", color: on ? "#1E40AF" : "#374151", borderRadius: 999, padding: "8px 14px", fontSize: 14, cursor: "pointer", fontFamily: "inherit" });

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
    if (opening === null) return flash("Isi modal awal.");
    setBusy(true);
    const r = await call("PUT", "/api/me/journal/balance", { currency: balCur, opening_balance: opening });
    setBusy(false);
    if (!r.ok) return flash(r.data.detail || "Gagal menyimpan saldo.");
    setBalEdit(false);
    flash("Modal awal disimpan.");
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

  return (
    <main style={{ minHeight: "100dvh", background: "#F6F8FC", fontFamily: "Roboto, Arial, sans-serif", color: "#0B0B0F" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", alignItems: "center", gap: 12, padding: "max(10px, env(safe-area-inset-top)) 16px 10px", background: "#FFFFFF", borderBottom: "1px solid #E3EAF4" }}>
        <Link href="/akun" aria-label="Kembali ke profil" style={{ width: 40, height: 40, flex: "none", borderRadius: 999, border: "1px solid #E3EAF4", display: "flex", alignItems: "center", justifyContent: "center", color: "#0B0B0F", textDecoration: "none", fontSize: 18 }}>
          ‹
        </Link>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <strong style={{ fontSize: 18 }}>Jurnal Trading</strong>
          <span style={{ fontSize: 12, color: "#5F6B7D" }}>Catatan pribadi · hanya kamu yang bisa melihat</span>
        </span>
        <button type="button" onClick={exportCsv} disabled={!items.length} style={{ ...pill(false), display: items.length ? undefined : "none" }}>
          Ekspor CSV
        </button>
      </header>

      <div style={{ maxWidth: 980, margin: "0 auto", padding: "16px 16px 120px", display: "flex", flexDirection: "column", gap: 16 }}>
        <section style={{ ...card, background: BLUE, color: "#fff", border: 0, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <span style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 4 }}>
            <strong style={{ fontSize: 20 }}>Halo, {firstName}.</strong>
            <span style={{ fontSize: 14, lineHeight: 1.5, color: "#E6EEFF" }}>Catat setiap transaksi, evaluasi strategi & emosi, dan lihat win rate serta P/L kamu berkembang.</span>
          </span>
          <Link href="/jurnal/baru" style={{ border: 0, background: "#FFFFFF", color: "#1E40AF", borderRadius: 999, padding: "12px 18px", fontSize: 15, fontWeight: 500, textDecoration: "none", fontFamily: "inherit" }}>
            + Catat transaksi
          </Link>
        </section>

        <section style={{ ...card, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
          <span style={{ flex: "1 1 220px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: "#5F6B7D" }}>Saldo jurnal</span>
            <strong style={{ fontSize: 22, fontFamily: "'Roboto Mono', monospace", color: (balance?.saldo ?? 0) >= 0 ? "#15803D" : "#B42318" }}>
              {balance ? money(balance.saldo, balance.currency).replace(/^\+/, "") : "–"}
            </strong>
            <span style={{ fontSize: 12, color: "#9AA6B8" }}>
              {balance ? `Modal ${fmt(balance.opening_balance)} + P/L tertutup ${money(balance.closed_pnl, balance.currency)}` : "Atur modal awal untuk mulai melacak saldo"}
            </span>
          </span>
          {balEdit ? (
            <span style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <select value={balCur} onChange={(e) => setBalCur(e.target.value)} style={{ ...input, width: 90, minHeight: 40 }}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
              <input inputMode="decimal" value={balOpen} onChange={(e) => setBalOpen(e.target.value)} placeholder="Modal awal" style={{ ...input, width: 140, minHeight: 40 }} />
              <button type="button" onClick={() => void saveBalance()} disabled={busy} style={{ ...pill(true), fontWeight: 500 }}>
                Simpan
              </button>
              <button type="button" onClick={() => setBalEdit(false)} style={pill(false)}>
                Batal
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setBalEdit(true)} style={pill(false)}>
              Atur modal awal
            </button>
          )}
        </section>

        {rates.USDIDR ? (
          <section style={{ ...card, padding: 12, display: "flex", flexWrap: "wrap", gap: "6px 16px", alignItems: "center", fontSize: 13 }}>
            <strong style={{ fontSize: 13 }}>Kurs pasar kini</strong>
            <span style={{ fontFamily: "'Roboto Mono', monospace" }}>1 USD = Rp{fmt(rates.USDIDR, 2)}</span>
            {rates.EURUSD ? <span style={{ fontFamily: "'Roboto Mono', monospace" }}>1 EUR = {fmt(rates.EURUSD)} USD</span> : null}
            {rates.GBPUSD ? <span style={{ fontFamily: "'Roboto Mono', monospace" }}>1 GBP = {fmt(rates.GBPUSD)} USD</span> : null}
            {rates.USDJPY ? <span style={{ fontFamily: "'Roboto Mono', monospace" }}>1 USD = {fmt(rates.USDJPY, 2)} JPY</span> : null}
            <span style={{ color: "#9AA6B8", fontSize: 12 }}>Mid-market (Twelve Data), dapat tertunda. P/L posisi tertutup memakai kurs saat ditutup.</span>
          </section>
        ) : null}

        {err ? <div style={{ ...card, background: "#FEF4F4", borderColor: "#F5C2C2", color: "#991B1B" }}>{err} <button type="button" onClick={() => void load()} style={pill(false)}>Coba lagi</button></div> : null}

        {stats && stats.total > 0 ? (
          <>
            <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
              {[
                ["Total transaksi", String(stats.total), `${stats.open} terbuka · ${stats.closed} ditutup`],
                ["Win rate", stats.win_rate === null ? "–" : `${fmt(stats.win_rate, 1)}%`, `${stats.wins} profit · ${stats.losses} loss`],
                ["P/L bersih", cs ? money(cs.net, cs.currency) : "–", cs ? `${cs.closed} posisi ditutup` : "Belum ada posisi ditutup"],
                ["Total semua mata uang", totals.idr !== undefined ? money(totals.idr, "IDR") : "–", totals.usd !== undefined ? `≈ ${money(totals.usd, "USD")} · kurs pasar kini` : "Belum ada posisi ditutup"],
                ["Profit factor", cs?.profit_factor ? fmt(cs.profit_factor, 2) : "–", "Total profit ÷ total loss"],
                ["Rata-rata R", stats.avg_r === null ? "–" : `${stats.avg_r > 0 ? "+" : ""}${fmt(stats.avg_r, 2)}R`, "Dari posisi ber-stop loss"],
                ["Rata-rata durasi", stats.avg_hold_hours === null ? "–" : holdText(stats.avg_hold_hours), stats.top_symbols.length ? `Sering: ${stats.top_symbols.slice(0, 3).join(", ")}` : ""],
              ].map(([k, v, s]) => (
                <div key={k} style={{ ...card, padding: 14, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, color: "#5F6B7D" }}>{k}</span>
                  <strong style={{ fontSize: 20, fontFamily: "'Roboto Mono', monospace", color: k === "P/L bersih" && cs ? (cs.net >= 0 ? "#15803D" : "#B42318") : k === "Total semua mata uang" && totals.idr !== undefined ? (totals.idr >= 0 ? "#15803D" : "#B42318") : "#0B0B0F", wordBreak: "break-word" }}>{v}</strong>
                  <span style={{ fontSize: 12, color: "#9AA6B8" }}>{s}</span>
                </div>
              ))}
            </section>
            {stats.currencies.length ? (
              <section style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 16, flex: 1 }}>Kurva ekuitas</strong>
                  {stats.currencies.map((c) => (
                    <button key={c.currency} type="button" onClick={() => setCur(c.currency)} style={pill(c.currency === cur)}>
                      {c.currency}
                    </button>
                  ))}
                </div>
                <Equity items={items} currency={cur} />
                {cs ? (
                  <span style={{ fontSize: 12, color: "#5F6B7D" }}>
                    Terbaik {money(cs.best, cs.currency)} · Terburuk {money(cs.worst, cs.currency)}
                  </span>
                ) : null}
              </section>
            ) : null}
          </>
        ) : null}

        <section style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {([["all", "Semua"], ["open", "Terbuka"], ["closed", "Ditutup"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} style={pill(tab === k)}>
              {l}
            </button>
          ))}
          <select value={mkt} onChange={(e) => setMkt(e.target.value)} aria-label="Saring pasar" style={{ ...input, width: "auto", minHeight: 38, borderRadius: 999 }}>
            <option value="">Semua pasar</option>
            {MARKETS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari aset, strategi, tag…" aria-label="Cari catatan" style={{ ...input, flex: "1 1 180px", width: "auto", minHeight: 38, borderRadius: 999 }} />
        </section>

        {loading ? <p style={{ color: "#5F6B7D" }}>Memuat jurnal…</p> : null}
        {!loading && !err && !items.length ? (
          <section style={{ ...card, textAlign: "center", padding: 28, display: "flex", flexDirection: "column", gap: 10, alignItems: "center" }}>
            <span style={{ fontSize: 34 }}>📒</span>
            <strong style={{ fontSize: 18 }}>Jurnal kamu masih kosong</strong>
            <span style={{ fontSize: 14, color: "#5F6B7D", maxWidth: 420, lineHeight: 1.5 }}>Mulai catat transaksi pertamamu: aset, harga masuk, jumlah, stop loss, dan alasan masuk. P/L dan statistik dihitung otomatis.</span>
            <Link href="/jurnal/baru" style={{ border: 0, background: "#2F74EB", color: "#fff", borderRadius: 999, padding: "12px 18px", fontSize: 15, fontWeight: 500, textDecoration: "none", fontFamily: "inherit" }}>
              + Catat transaksi pertama
            </Link>
          </section>
        ) : null}
        {!loading && items.length > 0 && !shown.length ? <p style={{ color: "#5F6B7D", margin: 0 }}>Tidak ada catatan yang cocok dengan filter.</p> : null}

        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {shown.map((e) => {
            const u = unreal(e);
            const p = e.pnl ?? u;
            const live = bySym.get(e.symbol)?.price;
            return (
              <article key={e.id} style={{ ...card, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ flex: "1 1 200px", display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 17 }}>{e.symbol}</strong>
                      <span style={{ fontSize: 12, fontWeight: 500, padding: "3px 8px", borderRadius: 999, background: e.side === "long" ? "#DCF5E4" : "#FDE2E2", color: e.side === "long" ? "#166534" : "#991B1B" }}>{e.side === "long" ? "Long / Beli" : "Short / Jual"}</span>
                      <span style={{ fontSize: 12, padding: "3px 8px", borderRadius: 999, background: "#F1F5F9", color: "#475569" }}>{MARKETS.find(([v]) => v === e.market)?.[1] ?? e.market}</span>
                      <span style={{ fontSize: 12, padding: "3px 8px", borderRadius: 999, background: e.exit_price === null ? "#FEF3C7" : "#EEF5FF", color: e.exit_price === null ? "#854D0E" : "#1E40AF" }}>{e.exit_price === null ? "Terbuka" : "Ditutup"}</span>
                    </span>
                    <span style={{ fontSize: 13, color: "#5F6B7D" }}>
                      {dateText(e.opened_at)}
                      {e.closed_at ? ` → ${dateText(e.closed_at)}` : ""}
                      {e.hold_hours !== null ? ` · ${holdText(e.hold_hours)}` : ""}
                    </span>
                  </span>
                  {p !== null ? (
                    <span style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 2 }}>
                      <strong style={{ fontFamily: "'Roboto Mono', monospace", fontSize: 17, color: p >= 0 ? "#15803D" : "#B42318" }}>{money(p, e.currency)}</strong>
                      {idrOf(p, e.currency) !== null ? <span style={{ fontSize: 12, color: "#5F6B7D", fontFamily: "'Roboto Mono', monospace" }}>≈ {money(idrOf(p, e.currency)!, "IDR")}</span> : null}
                      {e.quote_currency && e.quote_currency !== e.currency && e.pnl !== null ? (
                        <span style={{ fontSize: 11, color: "#9AA6B8" }}>
                          {e.fx_source === "price" ? `Dikonversi ${e.quote_currency}→${e.currency} pada harga penutupan` : e.fx_rate ? `Kurs ${e.fx_source === "manual" ? "tetap" : "saat ditutup"}: 1 ${e.quote_currency} = ${fmt(e.fx_rate)} ${e.currency}` : ""}
                        </span>
                      ) : null}
                      <span style={{ fontSize: 12, color: "#5F6B7D" }}>
                        {e.pnl === null ? "Belum terealisasi (harga terkini)" : `${e.pnl_pct !== null ? `${e.pnl_pct > 0 ? "+" : ""}${fmt(e.pnl_pct, 2)}%` : ""}${e.r_multiple !== null ? ` · ${e.r_multiple > 0 ? "+" : ""}${fmt(e.r_multiple, 2)}R` : ""}`}
                      </span>
                    </span>
                  ) : null}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8, fontSize: 13 }}>
                  {[
                    ["Masuk", fmt(e.entry_price)],
                    ["Keluar", e.exit_price !== null ? fmt(e.exit_price) : live ? `${fmt(live)} (kini)` : "–"],
                    [qtyLabel(e.market, e.symbol), (e.contract_size || 1) !== 1 ? `${fmt(e.quantity)} × ${fmt(e.contract_size)}` : fmt(e.quantity)],
                    ["Stop loss", e.stop_loss !== null ? fmt(e.stop_loss) : "–"],
                    ["Take profit", e.take_profit !== null ? fmt(e.take_profit) : "–"],
                    ["Biaya", e.fees ? fmt(e.fees) : "–"],
                  ].map(([k, v]) => (
                    <span key={k} style={{ display: "flex", flexDirection: "column", gap: 2, padding: "8px 10px", borderRadius: 12, background: "#F6F8FC" }}>
                      <span style={{ color: "#5F6B7D", fontSize: 11 }}>{k}</span>
                      <span style={{ fontFamily: "'Roboto Mono', monospace" }}>{v}</span>
                    </span>
                  ))}
                </div>
                {e.strategy || e.emotion || e.rating || e.tags.length ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
                    {e.strategy ? <span style={{ padding: "3px 8px", borderRadius: 999, background: "#EEF5FF", color: "#1E40AF" }}>Strategi: {e.strategy}</span> : null}
                    {e.emotion ? <span style={{ padding: "3px 8px", borderRadius: 999, background: "#F5F3FF", color: "#5B21B6" }}>Emosi: {e.emotion}</span> : null}
                    {e.rating ? <span style={{ padding: "3px 8px", borderRadius: 999, background: "#FFF7E6", color: "#92400E" }}>{"★".repeat(e.rating)}{"☆".repeat(5 - e.rating)}</span> : null}
                    {e.tags.map((t) => (
                      <span key={t} style={{ padding: "3px 8px", borderRadius: 999, background: "#F1F5F9", color: "#475569" }}>#{t}</span>
                    ))}
                  </div>
                ) : null}
                {e.notes ? <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: "#374151", whiteSpace: "pre-wrap" }}>{e.notes}</p> : null}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {e.exit_price === null ? (
                    <Link href={`/jurnal/${e.id}/tutup`} style={{ ...pill(true), fontWeight: 500, textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                      Tutup posisi
                    </Link>
                  ) : null}
                  <Link href={`/jurnal/${e.id}`} style={{ ...pill(false), textDecoration: "none", display: "inline-flex", alignItems: "center" }}>
                    Ubah
                  </Link>
                  <button type="button" onClick={() => void remove(e)} style={{ ...pill(false), color: "#B42318", borderColor: armed === e.id ? "#B42318" : "#E3EAF4" }}>
                    {armed === e.id ? "Yakin hapus?" : "Hapus"}
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      </div>

      {toast ? (
        <div role="status" style={{ position: "fixed", left: "50%", bottom: "max(20px, env(safe-area-inset-bottom))", transform: "translateX(-50%)", zIndex: 30, background: "#0B0B0F", color: "#fff", borderRadius: 999, padding: "10px 16px", fontSize: 14, maxWidth: "90vw" }}>
          {toast}
        </div>
      ) : null}
    </main>
  );
}
