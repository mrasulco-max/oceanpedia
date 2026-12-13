"use client";

/**
 * Panel paper trading (simulasi) di Detail Market desktop: beli/jual dengan uang virtual USD
 * (saldo awal maks. 100.000), harga eksekusi diambil server. Tidak ada uang sungguhan,
 * setoran, atau broker. Data akun tersimpan di database lewat BFF /api/me/paper.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export type PaperOrder = { id: string; symbol: string; side: "buy" | "sell"; quantity: number; price: number; notional: number; leverage: number; margin: number; realized_pnl: number | null; reason: "manual" | "stop_out"; created_at: string };
export type PaperPosition = { symbol: string; name: string; asset_class: string; quantity: number; avg_price: number; leverage: number; margin: number; price: number | null; market_value: number; unrealized_pnl: number | null; unrealized_pct: number | null; roe: number | null; updated_at: string };
export type PaperSummary = {
  simulation: true;
  currency: "USD";
  max_balance: number;
  starting_balance: number;
  balance: number;
  cash: number;
  used_margin: number;
  free_margin: number;
  margin_level: number | null;
  margin_call: boolean;
  margin_call_level: number;
  stop_out_level: number;
  default_leverage: number;
  leverages: number[];
  stop_outs: PaperOrder[];
  invested: number;
  equity: number;
  unrealized_pnl: number;
  realized_pnl: number;
  total_pnl: number;
  total_pnl_pct: number;
  reset_at: string;
  positions: PaperPosition[];
  orders: PaperOrder[];
  quote?: { symbol: string; price_usd: number; currency: string } | null;
};

const UP = "#089981";
const DOWN = "#F23645";
export const usd = (n: number, d = 2) => new Intl.NumberFormat("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);
export const qtyFmt = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: n >= 100 ? 2 : n >= 1 ? 4 : 8 }).format(n);
export const pxFmt = (n: number) => usd(n, n >= 1000 ? 2 : n >= 1 ? 4 : 8);
export const signedUsd = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${usd(Math.abs(n))}`;
export const tone = (n: number) => (n > 0 ? UP : n < 0 ? DOWN : "#787B86");

/** Angka gaya Indonesia: "1.000,5" / "0,25" / "1000.5". */
export function parseNum(s: string): number | null {
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export const levLabel = (l: number) => `1:${new Intl.NumberFormat("id-ID").format(l)}`;

/** Ringkasan margin akun simulasi (ekuitas, saldo, margin terpakai/bebas, level margin). */
export function MarginSummary({ acc }: { acc: PaperSummary }) {
  return (
    <>
      <div className="pp-sum">
        <div>
          <span>Ekuitas</span>
          <b>{usd(acc.equity)}</b>
        </div>
        <div>
          <span>Saldo</span>
          <b>{usd(acc.balance)}</b>
        </div>
        <div>
          <span>Margin terpakai</span>
          <b>{usd(acc.used_margin)}</b>
        </div>
        <div>
          <span>Margin bebas</span>
          <b>{usd(acc.free_margin)}</b>
        </div>
        <div>
          <span>Level margin</span>
          <b style={{ color: acc.margin_level === null ? undefined : acc.margin_level < acc.margin_call_level ? DOWN : UP }}>{acc.margin_level === null ? "—" : `${usd(acc.margin_level)}%`}</b>
        </div>
        <div>
          <span>P/L total</span>
          <b style={{ color: tone(acc.total_pnl) }}>
            {signedUsd(acc.total_pnl)} <small>({acc.total_pnl_pct > 0 ? "+" : ""}{usd(acc.total_pnl_pct)}%)</small>
          </b>
        </div>
      </div>
      {acc.margin_call && (
        <p className="pp-warn" role="alert">
          Level margin di bawah {acc.margin_call_level}%. Posisi akan ditutup otomatis bila turun di bawah {acc.stop_out_level}%.
        </p>
      )}
      {acc.stop_outs.length > 0 && (
        <p className="pp-warn" role="alert">
          Stop out: {acc.stop_outs.map((o) => o.symbol).join(", ")} ditutup otomatis karena level margin di bawah {acc.stop_out_level}%.
        </p>
      )}
    </>
  );
}

export function SimBadge({ small }: { small?: boolean }) {
  return (
    <span className={`pp-badge${small ? " sm" : ""}`} title="Simulasi dengan uang virtual. Bukan uang sungguhan, tidak terhubung ke broker.">
      SIMULASI · UANG VIRTUAL
    </span>
  );
}

type Props = { symbol: string; loggedIn: boolean; onToast: (msg: string) => void };

export default function PaperPanel({ symbol, loggedIn, onToast }: Props) {
  const [acc, setAcc] = useState<PaperSummary | null>(null);
  const [loading, setLoading] = useState(loggedIn);
  const [failed, setFailed] = useState(false);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [mode, setMode] = useState<"usd" | "unit">("usd");
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [lev, setLev] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!loggedIn) return;
    const r = await fetch(`/api/me/paper?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) {
      setFailed(true);
      setLoading(false);
      return;
    }
    setAcc((await r.json()) as PaperSummary);
    setFailed(false);
    setLoading(false);
  }, [loggedIn, symbol]);

  useEffect(() => {
    setLoading(loggedIn);
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 20000);
    return () => window.clearInterval(id);
  }, [load, loggedIn]);

  if (!loggedIn) {
    return (
      <div className="pp">
        <SimBadge />
        <h3 className="pp-h">Paper trading</h3>
        <p className="pp-p">Latih strategi beli dan jual dengan saldo virtual hingga 100.000 USD memakai harga pasar terkini. Bukan uang sungguhan, tanpa setoran dan tidak terhubung ke broker.</p>
        <Link className="pp-btn buy" href={`/masuk?next=${encodeURIComponent(`/market/${symbol}`)}`}>
          Masuk untuk mulai simulasi
        </Link>
      </div>
    );
  }
  if (loading && !acc) return <div className="pp pp-muted">Memuat akun simulasi…</div>;
  if (failed && !acc) {
    return (
      <div className="pp">
        <p className="pp-p">Akun simulasi belum bisa dimuat.</p>
        <button type="button" className="pp-btn ghost" onClick={() => void load()}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (!acc) return null;

  const pos = acc.positions.find((p) => p.symbol === symbol);
  const price = acc.quote?.price_usd ?? pos?.price ?? null;
  const n = parseNum(val);
  const qty = n && price ? (mode === "usd" ? n / price : n) : 0;
  const notional = n && price ? (mode === "usd" ? n : n * price) : 0;
  // Leverage: posisi terbuka mengunci leverage-nya; selain itu pilihan pengguna atau bawaan akun.
  const leverage = pos ? pos.leverage : lev ?? acc.default_leverage;
  const margin = notional / leverage;
  const maxBuy = Math.max(acc.free_margin, 0) * leverage;
  const maxSell = pos?.quantity ?? 0;
  const over = side === "buy" ? margin > acc.free_margin + 0.005 : qty > maxSell * (1 + 1e-9);
  const recent = acc.orders.filter((o) => o.symbol === symbol).slice(0, 5);

  const fill = (f: number) => {
    setErr("");
    if (side === "buy") {
      const amt = Math.floor(maxBuy * f * 100) / 100;
      if (mode === "usd") setVal(usd(amt).replace(/\./g, ""));
      else if (price) setVal(String(+(amt / price).toFixed(8)).replace(".", ","));
    } else {
      const q = f === 1 ? maxSell : maxSell * f;
      if (mode === "unit") setVal(String(+q.toFixed(8)).replace(".", ","));
      else if (price) setVal(usd(Math.floor(q * price * 100) / 100).replace(/\./g, ""));
    }
  };

  const submit = async () => {
    setErr("");
    if (!n || n <= 0) return setErr(mode === "usd" ? "Isi nominal dalam USD." : "Isi jumlah unit.");
    if (!price) return setErr("Harga simbol ini sedang tidak tersedia.");
    if (over) return setErr(side === "buy" ? "Margin bebas tidak cukup." : `Jumlah melebihi posisi ${symbol} kamu.`);
    setBusy(true);
    // Jual seluruh posisi: kirim jumlah unit persis agar tidak tersisa debu pembulatan.
    const sellAll = side === "sell" && pos && qty >= pos.quantity * 0.9999;
    const base = sellAll ? { symbol, side, quantity: pos!.quantity } : mode === "usd" ? { symbol, side, amount: n } : { symbol, side, quantity: n };
    const body = side === "buy" ? { ...base, leverage } : base;
    const r = await fetch("/api/me/paper/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    const j = (await r?.json().catch(() => null)) as (PaperSummary & { order?: PaperOrder; detail?: string; errors?: Record<string, string> }) | null;
    if (!r?.ok || !j) {
      setErr(j?.errors ? Object.values(j.errors)[0]! : j?.detail ?? "Order simulasi gagal. Coba lagi.");
      return;
    }
    setAcc((cur) => ({ ...j, quote: cur?.quote }));
    setVal("");
    const o = j.order;
    onToast(o ? `${o.side === "buy" ? "Beli" : "Jual"} ${qtyFmt(o.quantity)} ${o.symbol} @ ${pxFmt(o.price)} USD${o.side === "buy" && o.leverage > 1 ? `, ${levLabel(o.leverage)}` : ""} (simulasi)` : "Order simulasi tercatat");
    void load();
  };

  return (
    <div className="pp">
      <SimBadge />
      <MarginSummary acc={acc} />

      <div className="pp-seg" role="tablist" aria-label="Arah order">
        <button type="button" role="tab" aria-selected={side === "buy"} className={side === "buy" ? "on buy" : ""} onClick={() => { setSide("buy"); setErr(""); }}>
          Beli
        </button>
        <button type="button" role="tab" aria-selected={side === "sell"} className={side === "sell" ? "on sell" : ""} onClick={() => { setSide("sell"); setErr(""); }}>
          Jual
        </button>
      </div>

      {side === "buy" && (
        <div className="pp-lev">
          <span>Leverage</span>
          <div role="radiogroup" aria-label="Leverage">
            {acc.leverages.map((l) => (
              <button
                key={l}
                type="button"
                role="radio"
                aria-checked={leverage === l}
                className={leverage === l ? "on" : ""}
                disabled={!!pos && pos.leverage !== l}
                onClick={() => {
                  setLev(l);
                  setErr("");
                  // Leverage pilihan tersimpan otomatis sebagai bawaan akun.
                  void fetch("/api/me/paper/leverage", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leverage: l }) }).catch(() => undefined);
                }}
              >
                {levLabel(l)}
              </button>
            ))}
          </div>
          {pos && <em>Posisi {symbol} terbuka dengan {levLabel(pos.leverage)}. Tutup dulu untuk memakai leverage lain.</em>}
        </div>
      )}

      <label className="pp-lbl" htmlFor="pp-val">
        <span>{mode === "usd" ? "Nilai posisi (USD virtual)" : `Jumlah unit ${symbol}`}</span>
        <button type="button" className="pp-link" onClick={() => { setMode((m) => (m === "usd" ? "unit" : "usd")); setVal(""); setErr(""); }}>
          Pakai {mode === "usd" ? "unit" : "USD"}
        </button>
      </label>
      <div className="pp-input">
        <input id="pp-val" inputMode="decimal" value={val} onChange={(e) => { setVal(e.target.value); setErr(""); }} onKeyDown={(e) => e.key === "Enter" && void submit()} placeholder={mode === "usd" ? "Contoh: 1.000" : "Contoh: 0,5"} autoComplete="off" />
        <em>{mode === "usd" ? "USD" : symbol}</em>
      </div>
      <div className="pp-chips">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <button key={f} type="button" onClick={() => fill(f)} disabled={side === "sell" && !maxSell}>
            {f === 1 ? "Maks" : `${f * 100}%`}
          </button>
        ))}
      </div>
      <div className="pp-est">
        {price ? (
          <>
            <span>Harga eksekusi kini</span>
            <b>{pxFmt(price)} USD</b>
          </>
        ) : (
          <span>Harga belum tersedia</span>
        )}
      </div>
      {notional > 0 && price && (
        <div className="pp-est">
          <span>Perkiraan</span>
          <b>
            {qtyFmt(qty)} unit ≈ {usd(notional)} USD
          </b>
        </div>
      )}
      {notional > 0 && price && side === "buy" && (
        <div className="pp-est">
          <span>Margin wajib ({levLabel(leverage)})</span>
          <b>{usd(margin)} USD</b>
        </div>
      )}
      {acc.quote && acc.quote.currency !== "USD" && <p className="pp-note">Harga {symbol} dalam {acc.quote.currency} dikonversi ke USD dengan kurs pasar terkini.</p>}
      {err && (
        <p className="pp-err" role="alert">
          {err}
        </p>
      )}
      <button type="button" className={`pp-btn ${side}`} disabled={busy || !price} onClick={() => void submit()}>
        {busy ? "Memproses…" : `${side === "buy" ? "Beli" : "Jual"} ${symbol} (simulasi)`}
      </button>

      <div className="pp-sec">
        <h4>Posisi {symbol}</h4>
        {pos ? (
          <dl className="pp-dl">
            <div>
              <dt>Jumlah</dt>
              <dd>{qtyFmt(pos.quantity)}</dd>
            </div>
            <div>
              <dt>Harga rata-rata</dt>
              <dd>{pxFmt(pos.avg_price)}</dd>
            </div>
            <div>
              <dt>Nilai kini</dt>
              <dd>{usd(pos.market_value)}</dd>
            </div>
            <div>
              <dt>Leverage · margin</dt>
              <dd>
                {levLabel(pos.leverage)} · {usd(pos.margin)}
              </dd>
            </div>
            <div>
              <dt>P/L belum terealisasi</dt>
              <dd style={{ color: tone(pos.unrealized_pnl ?? 0) }}>{pos.unrealized_pnl === null ? "—" : `${signedUsd(pos.unrealized_pnl)}${pos.roe !== null ? ` (${pos.roe > 0 ? "+" : ""}${usd(pos.roe)}% margin)` : ""}`}</dd>
            </div>
          </dl>
        ) : (
          <p className="pp-muted">Belum ada posisi {symbol}.</p>
        )}
      </div>

      {recent.length > 0 && (
        <div className="pp-sec">
          <h4>Order terakhir {symbol}</h4>
          <ul className="pp-orders">
            {recent.map((o) => (
              <li key={o.id}>
                <b style={{ color: o.side === "buy" ? UP : DOWN }}>{o.reason === "stop_out" ? "Stop" : o.side === "buy" ? "Beli" : "Jual"}</b>
                <span>
                  {qtyFmt(o.quantity)} @ {pxFmt(o.price)}
                  {o.leverage > 1 ? ` · ${levLabel(o.leverage)}` : ""}
                </span>
                <em style={o.realized_pnl !== null ? { color: tone(o.realized_pnl) } : undefined}>{o.realized_pnl !== null ? signedUsd(o.realized_pnl) : usd(o.notional)}</em>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Link className="pp-btn ghost" href="/simulasi">
        Buka portofolio simulasi
      </Link>
      <p className="pp-note">Saldo awal maksimal 100.000 USD virtual dan bisa direset di halaman portofolio. Order dieksekusi pada harga terakhir dari data pasar OceanBird, tanpa biaya. Margin wajib = nilai posisi ÷ leverage, dan P/L dihitung dari nilai posisi penuh. Bila level margin turun di bawah {acc.stop_out_level}%, posisi ditutup otomatis dan saldo tidak bisa negatif. Semua tersimpan otomatis di akunmu.</p>
    </div>
  );
}

export const PAPER_CSS = `
.pp { padding: 12px 14px 18px; display: flex; flex-direction: column; gap: 10px; font-size: 13px; color: #131722; }
.pp-badge { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; padding: 4px 8px; border-radius: 6px; background: #FFF4E0; color: #B26A00; font-size: 11px; font-weight: 700; letter-spacing: .04em; }
.pp-badge.sm { font-size: 10px; padding: 3px 6px; }
.pp-h { margin: 2px 0 0; font-size: 16px; font-weight: 600; }
.pp-p { margin: 0; color: #50535E; line-height: 1.5; }
.pp-muted { color: #787B86; font-size: 13px; margin: 0; }
.pp-sum { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; padding: 10px; border-radius: 8px; background: #F8F9FD; }
.pp-sum div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pp-sum span { font-size: 12px; color: #787B86; }
.pp-sum b { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; }
.pp-sum small { font-size: 12px; font-weight: 500; }
.pp-seg { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; gap: 3px; border-radius: 8px; background: #F0F3FA; }
.pp-seg button { height: 34px; border-radius: 6px; font-weight: 600; color: #50535E; }
.pp-seg button.on.buy { background: #089981; color: #FFFFFF; }
.pp-seg button.on.sell { background: #F23645; color: #FFFFFF; }
.pp-lbl { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #787B86; }
.pp-link { color: #2962FF !important; font-size: 12px; padding: 0; }
.pp-input { display: flex; align-items: center; height: 40px; border: 1px solid #D1D4DC; border-radius: 8px; padding: 0 10px; }
.pp-input:focus-within { border-color: #2962FF; }
.pp-input input { flex: 1; min-width: 0; border: 0; outline: none; font: inherit; font-size: 15px; font-variant-numeric: tabular-nums; background: transparent; }
.pp-input em { font-style: normal; font-size: 12px; color: #787B86; }
.pp-chips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.pp-chips button { height: 28px; border-radius: 6px; border: 1px solid #E0E3EB !important; font-size: 12px; color: #50535E; }
.pp-chips button:hover:not(:disabled) { background: #F0F3FA; }
.pp-chips button:disabled { opacity: .4; cursor: default; }
.pp-est { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: #787B86; }
.pp-est b { color: #131722; font-weight: 500; font-variant-numeric: tabular-nums; text-align: right; }
.pp-warn { margin: 0; padding: 8px 10px; border-radius: 8px; background: #FDECEE; color: #B42318; font-size: 12.5px; line-height: 1.45; }
.pp-lev { display: flex; flex-direction: column; gap: 6px; }
.pp-lev > span { font-size: 12px; color: #787B86; }
.pp-lev > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.pp-lev button { height: 30px; border-radius: 6px; border: 1px solid #E0E3EB !important; font-size: 12.5px; font-variant-numeric: tabular-nums; color: #50535E; }
.pp-lev button.on { border-color: #2962FF !important; background: #EEF3FF; color: #2962FF; font-weight: 600; }
.pp-lev button:disabled { opacity: .35; cursor: default; }
.pp-lev em { font-style: normal; font-size: 11.5px; color: #787B86; }
.pp-note { margin: 0; font-size: 11.5px; color: #787B86; line-height: 1.5; }
.pp-err { margin: 0; font-size: 12.5px; color: #F23645; }
.pp-btn { display: inline-flex; align-items: center; justify-content: center; height: 40px; border-radius: 8px; font-weight: 600; font-size: 14px; text-decoration: none; }
.pp-btn.buy { background: #089981; color: #FFFFFF !important; }
.pp-btn.sell { background: #F23645; color: #FFFFFF !important; }
.pp-btn.ghost { border: 1px solid #D1D4DC !important; color: #131722; height: 36px; font-weight: 500; font-size: 13px; }
.pp-btn.ghost:hover { background: #F8F9FD; }
.pp-btn:disabled { opacity: .55; cursor: default; }
.pp-sec { border-top: 1px solid #F0F3FA; padding-top: 10px; }
.pp-sec h4 { margin: 0 0 8px; font-size: 13.5px; font-weight: 600; }
.pp-dl { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; margin: 0; }
.pp-dl dt { font-size: 12px; color: #787B86; }
.pp-dl dd { margin: 2px 0 0; font-variant-numeric: tabular-nums; }
.pp-orders { list-style: none; margin: 0; padding: 0; }
.pp-orders li { display: grid; grid-template-columns: 36px 1fr auto; gap: 6px; padding: 6px 0; border-bottom: 1px solid #F0F3FA; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.pp-orders b { font-weight: 600; }
.pp-orders em { font-style: normal; }
`;
