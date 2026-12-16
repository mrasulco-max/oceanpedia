"use client";

/**
 * Panel paper trading (simulasi) di Detail Market desktop: beli/jual dengan uang virtual USD
 * (saldo awal maks. 100.000), harga eksekusi diambil server. Tidak ada uang sungguhan,
 * setoran, atau broker. Data akun tersimpan di database lewat BFF /api/me/paper.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

export type PaperReason = "manual" | "stop_out" | "close" | "entry" | "stop_loss" | "take_profit" | "tp_partial";
export type PaperOrder = { id: string; symbol: string; side: "buy" | "sell"; quantity: number; price: number; notional: number; leverage: number; margin: number; realized_pnl: number | null; reason: PaperReason; created_at: string };
/** Level keluar posisi long: stop loss, take profit, dan TP parsial (sebagian posisi ditutup sekali). */
export type PaperExits = { stop_loss: number | null; take_profit: number | null; tp_partial_price: number | null; tp_partial_pct: number | null };
export type PaperPosition = PaperExits & { symbol: string; name: string; asset_class: string; quantity: number; avg_price: number; leverage: number; margin: number; price: number | null; market_value: number; unrealized_pnl: number | null; unrealized_pct: number | null; roe: number | null; updated_at: string };
/** Order entry beli yang menunggu harga: limit (harga turun ke entry) atau stop (harga naik ke entry). */
export type PaperPending = PaperExits & { id: string; symbol: string; kind: "limit" | "stop"; quantity: number; entry_price: number; leverage: number; status: string; note?: string; created_at: string };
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
  pending: PaperPending[];
  triggered: PaperOrder[];
  rejected: PaperPending[];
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

/** Label singkat arah/sebab order di riwayat. */
export function reasonLabel(o: PaperOrder): string {
  switch (o.reason) {
    case "stop_out":
      return "Stop out";
    case "close":
      return "Tutup";
    case "entry":
      return "Entry";
    case "stop_loss":
      return "SL";
    case "take_profit":
      return "TP";
    case "tp_partial":
      return "TP parsial";
  }
  return o.side === "buy" ? "Beli" : "Jual";
}

export const kindLabel = (k: PaperPending["kind"]) => (k === "limit" ? "Buy limit" : "Buy stop");

/** Kalimat untuk kejadian otomatis (SL/TP/TP parsial/entry terisi) yang baru terjadi. */
export function eventText(o: PaperOrder): string {
  const what = `${qtyFmt(o.quantity)} ${o.symbol} @ ${pxFmt(o.price)} USD`;
  const pl = o.realized_pnl !== null ? `, P/L ${signedUsd(o.realized_pnl)} USD` : "";
  switch (o.reason) {
    case "stop_loss":
      return `Stop loss ${o.symbol} tersentuh: jual ${what}${pl}`;
    case "take_profit":
      return `Take profit ${o.symbol} tercapai: jual ${what}${pl}`;
    case "tp_partial":
      return `TP parsial ${o.symbol} tercapai: jual ${what}${pl}`;
    case "entry":
      return `Order entry ${o.symbol} terisi: beli ${what}`;
  }
  return `${reasonLabel(o)} ${what}${pl}`;
}

/** Angka → teks isian gaya Indonesia tanpa pemisah ribuan ("1234,5"). */
export const numStr = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(+n.toFixed(8)).replace(".", ","));

export type ExitDraft = { sl: string; tp: string; tpp: string; tpc: string };
export const emptyExits: ExitDraft = { sl: "", tp: "", tpp: "", tpc: "50" };
export const draftFrom = (e: PaperExits): ExitDraft => ({ sl: numStr(e.stop_loss), tp: numStr(e.take_profit), tpp: numStr(e.tp_partial_price), tpc: e.tp_partial_pct ? numStr(e.tp_partial_pct) : "50" });

/** Isian level → body API, atau pesan galat (posisi long: SL di bawah acuan, TP di atasnya). */
export function exitsBody(d: ExitDraft, ref: number | null, refName: string): { body: PaperExits } | { error: string } {
  const read = (t: string) => (t.trim() ? parseNum(t) : null);
  const sl = read(d.sl), tp = read(d.tp), tpp = read(d.tpp), tpc = d.tpp.trim() ? read(d.tpc) : null;
  for (const [v, t, name] of [[sl, d.sl, "Stop loss"], [tp, d.tp, "Take profit"], [tpp, d.tpp, "Harga TP parsial"]] as const)
    if (t.trim() && (v === null || v <= 0)) return { error: `${name} harus angka lebih dari 0.` };
  if (ref) {
    if (sl !== null && sl >= ref) return { error: `Stop loss harus di bawah ${refName} (${pxFmt(ref)} USD).` };
    if (tp !== null && tp <= ref) return { error: `Take profit harus di atas ${refName} (${pxFmt(ref)} USD).` };
    if (tpp !== null && tpp <= ref) return { error: `TP parsial harus di atas ${refName} (${pxFmt(ref)} USD).` };
  }
  if (tpp !== null && tp !== null && tpp >= tp) return { error: "TP parsial harus di bawah take profit." };
  if (tpp !== null && (tpc === null || tpc < 1 || tpc > 99)) return { error: "Persentase TP parsial antara 1 dan 99%." };
  return { body: { stop_loss: sl, take_profit: tp, tp_partial_price: tpp, tp_partial_pct: tpp !== null ? tpc : null } };
}

/** Isian stop loss, take profit, dan TP parsial (dengan perkiraan P/L pada tiap level). */
export function ExitFields({ d, set, refPx, qty, idp }: { d: ExitDraft; set: (d: ExitDraft) => void; refPx: number | null; qty: number; idp: string }) {
  const est = (t: string, part = 1) => {
    const v = parseNum(t);
    if (!t.trim() || v === null || !refPx || !qty) return null;
    const pl = (v - refPx) * qty * part;
    return <small style={{ color: tone(pl) }}>{signedUsd(pl)} USD</small>;
  };
  const pct = parseNum(d.tpc) ?? 0;
  return (
    <div className="pp-exits">
      <label htmlFor={`${idp}-sl`}>
        <span>Stop loss {est(d.sl)}</span>
        <div className="pp-input sm">
          <input id={`${idp}-sl`} inputMode="decimal" value={d.sl} onChange={(e) => set({ ...d, sl: e.target.value })} placeholder="Harga" autoComplete="off" />
          <em>USD</em>
        </div>
      </label>
      <label htmlFor={`${idp}-tp`}>
        <span>Take profit {est(d.tp)}</span>
        <div className="pp-input sm">
          <input id={`${idp}-tp`} inputMode="decimal" value={d.tp} onChange={(e) => set({ ...d, tp: e.target.value })} placeholder="Harga" autoComplete="off" />
          <em>USD</em>
        </div>
      </label>
      <label htmlFor={`${idp}-tpp`} className="wide">
        <span>TP parsial {est(d.tpp, pct / 100)}</span>
        <div className="pp-tpp">
          <div className="pp-input sm">
            <input id={`${idp}-tpp`} inputMode="decimal" value={d.tpp} onChange={(e) => set({ ...d, tpp: e.target.value })} placeholder="Harga" autoComplete="off" />
            <em>USD</em>
          </div>
          <div className="pp-input sm pct">
            <input aria-label="Persen posisi yang ditutup di TP parsial" inputMode="decimal" value={d.tpc} onChange={(e) => set({ ...d, tpc: e.target.value })} autoComplete="off" />
            <em>%</em>
          </div>
        </div>
      </label>
      <p className="pp-note wide">TP parsial menutup {pct > 0 && pct < 100 ? `${usd(pct, 0)}%` : "sebagian"} posisi sekali saat harga mencapai levelnya; sisanya tetap terbuka dengan SL/TP.</p>
    </div>
  );
}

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
  const [otype, setOtype] = useState<"market" | "entry">("market");
  const [entry, setEntry] = useState("");
  const [showExits, setShowExits] = useState(false);
  const [ex, setEx] = useState<ExitDraft>(emptyExits);
  const [editOpen, setEditOpen] = useState(false);
  const [edit, setEdit] = useState<ExitDraft>(emptyExits);
  const [posErr, setPosErr] = useState("");
  const [posBusy, setPosBusy] = useState("");

  const load = useCallback(async () => {
    if (!loggedIn) return;
    const r = await fetch(`/api/me/paper?symbol=${encodeURIComponent(symbol)}`, { cache: "no-store" }).catch(() => null);
    if (!r?.ok) {
      setFailed(true);
      setLoading(false);
      return;
    }
    const j = (await r.json()) as PaperSummary;
    setAcc(j);
    announce(j);
    setFailed(false);
    setLoading(false);
  }, [loggedIn, symbol]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kejadian otomatis (SL/TP/TP parsial/entry) diberitahukan sekali lewat toast.
  function announce(j: PaperSummary) {
    for (const o of j.triggered ?? []) onToast(`${eventText(o)} (simulasi)`);
    for (const x of j.rejected ?? []) onToast(`Order entry ${x.symbol} batal: ${x.note ?? "tidak bisa diisi"}`);
  }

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
  const pend = acc.pending.filter((x) => x.symbol === symbol);
  const isEntry = side === "buy" && otype === "entry";
  const entryPx = isEntry ? parseNum(entry) : null;
  const ref = isEntry ? entryPx : price;
  const eQty = n && ref ? (mode === "usd" ? n / ref : n) : 0;
  const eNotional = n && ref ? (mode === "usd" ? n : n * ref) : 0;
  const entryKind = entryPx && price ? (entryPx < price ? "limit" : "stop") : null;

  const post = async (url: string, method: string, body?: unknown) => {
    const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as (PaperSummary & { order?: PaperOrder; pending_order?: PaperPending; detail?: string; errors?: Record<string, string> }) | null;
    if (!r?.ok || !j) return { error: j?.errors ? Object.values(j.errors)[0]! : j?.detail ?? "Permintaan gagal. Coba lagi." };
    setAcc((cur) => ({ ...j, quote: cur?.quote }));
    announce(j);
    return { data: j };
  };

  const closePos = async (pct: number) => {
    setPosErr("");
    setPosBusy(`close${pct}`);
    const res = await post(`/api/me/paper/positions/${encodeURIComponent(symbol)}/close`, "POST", { percent: pct });
    setPosBusy("");
    if ("error" in res) return setPosErr(res.error ?? "");
    const o = res.data.order;
    if (o) onToast(`Tutup ${pct < 100 ? `${pct}% ` : ""}posisi: jual ${qtyFmt(o.quantity)} ${o.symbol} @ ${pxFmt(o.price)} USD${o.realized_pnl !== null ? `, P/L ${signedUsd(o.realized_pnl)} USD` : ""} (simulasi)`);
    if (pct >= 100) setEditOpen(false);
  };

  const saveExits = async (clear = false) => {
    setPosErr("");
    const parsed = clear ? { body: { stop_loss: null, take_profit: null, tp_partial_price: null, tp_partial_pct: null } } : exitsBody(edit, price, "harga kini");
    if ("error" in parsed) return setPosErr(parsed.error);
    setPosBusy("exits");
    const res = await post(`/api/me/paper/positions/${encodeURIComponent(symbol)}`, "PUT", parsed.body);
    setPosBusy("");
    if ("error" in res) return setPosErr(res.error ?? "");
    setEditOpen(false);
    onToast(clear ? `Level SL/TP ${symbol} dihapus` : `Level SL/TP ${symbol} disimpan`);
  };

  const cancelPending = async (id: string) => {
    setPosErr("");
    setPosBusy(id);
    const res = await post(`/api/me/paper/pending/${id}`, "DELETE");
    setPosBusy("");
    if ("error" in res) return setPosErr(res.error ?? "");
    onToast(`Order entry ${symbol} dibatalkan`);
  };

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
    if (isEntry && (!entryPx || entryPx <= 0)) return setErr("Isi harga entry.");
    if (!isEntry && over) return setErr(side === "buy" ? "Margin bebas tidak cukup." : `Jumlah melebihi posisi ${symbol} kamu.`);
    if (isEntry && eNotional / leverage > acc.free_margin + 0.005) return setErr("Margin bebas tidak cukup untuk order entry ini.");
    let exits: PaperExits | null = null;
    if (side === "buy" && showExits) {
      const parsed = exitsBody(ex, ref, isEntry ? "harga entry" : "harga kini");
      if ("error" in parsed) return setErr(parsed.error);
      exits = parsed.body;
    }
    setBusy(true);
    // Jual seluruh posisi: kirim jumlah unit persis agar tidak tersisa debu pembulatan.
    const sellAll = side === "sell" && pos && qty >= pos.quantity * 0.9999;
    const base = sellAll ? { symbol, side, quantity: pos!.quantity } : mode === "usd" ? { symbol, side, amount: n } : { symbol, side, quantity: n };
    const body: Record<string, unknown> = side === "buy" ? { ...base, leverage } : { ...base };
    if (isEntry) body.entry_price = entryPx;
    if (exits) for (const [k, v] of Object.entries(exits)) if (v !== null) body[k] = v;
    const res = await post("/api/me/paper/orders", "POST", body);
    setBusy(false);
    if ("error" in res) return setErr(res.error ?? "");
    setVal("");
    if (exits) setEx(emptyExits);
    const o = res.data.order;
    const x = res.data.pending_order;
    if (x) onToast(`${kindLabel(x.kind)} ${qtyFmt(x.quantity)} ${x.symbol} @ ${pxFmt(x.entry_price)} USD dipasang, menunggu harga (simulasi)`);
    else onToast(o ? `${o.side === "buy" ? "Beli" : "Jual"} ${qtyFmt(o.quantity)} ${o.symbol} @ ${pxFmt(o.price)} USD${o.side === "buy" && o.leverage > 1 ? `, ${levLabel(o.leverage)}` : ""} (simulasi)` : "Order simulasi tercatat");
    if (x) setEntry("");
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

      {side === "buy" && (
        <div className="pp-seg sm" role="tablist" aria-label="Jenis order">
          <button type="button" role="tab" aria-selected={otype === "market"} className={otype === "market" ? "on" : ""} onClick={() => { setOtype("market"); setErr(""); }}>
            Pasar
          </button>
          <button type="button" role="tab" aria-selected={otype === "entry"} className={otype === "entry" ? "on" : ""} onClick={() => { setOtype("entry"); setErr(""); if (!entry && price) setEntry(numStr(+price.toPrecision(6))); }}>
            Entry (limit/stop)
          </button>
        </div>
      )}
      {isEntry && (
        <>
          <label className="pp-lbl" htmlFor="pp-entry">
            <span>Harga entry (USD)</span>
            {entryKind && <b className="pp-kind">{kindLabel(entryKind)}</b>}
          </label>
          <div className="pp-input">
            <input id="pp-entry" inputMode="decimal" value={entry} onChange={(e) => { setEntry(e.target.value); setErr(""); }} placeholder="Harga entry" autoComplete="off" />
            <em>USD</em>
          </div>
          {entryKind && <p className="pp-note">{entryKind === "limit" ? "Terisi saat harga turun ke harga entry atau lebih rendah." : "Terisi saat harga naik ke harga entry atau lebih tinggi."}</p>}
        </>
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
      {eNotional > 0 && ref && (
        <div className="pp-est">
          <span>Perkiraan{isEntry ? " di harga entry" : ""}</span>
          <b>
            {qtyFmt(eQty)} unit ≈ {usd(eNotional)} USD
          </b>
        </div>
      )}
      {eNotional > 0 && ref && side === "buy" && (
        <div className="pp-est">
          <span>Margin wajib ({levLabel(leverage)})</span>
          <b>{usd(isEntry ? eNotional / leverage : margin)} USD</b>
        </div>
      )}
      {side === "buy" && (
        <div className="pp-sltp">
          <button type="button" className="pp-link" aria-expanded={showExits} onClick={() => setShowExits((v) => !v)}>
            {showExits ? "Sembunyikan" : "Pasang"} stop loss & take profit
          </button>
          {showExits && <ExitFields d={ex} set={(d) => { setEx(d); setErr(""); }} refPx={ref} qty={eQty} idp="pp-new" />}
        </div>
      )}
      {acc.quote && acc.quote.currency !== "USD" && <p className="pp-note">Harga {symbol} dalam {acc.quote.currency} dikonversi ke USD dengan kurs pasar terkini.</p>}
      {err && (
        <p className="pp-err" role="alert">
          {err}
        </p>
      )}
      <button type="button" className={`pp-btn ${side}`} disabled={busy || !price} onClick={() => void submit()}>
        {busy ? "Memproses…" : isEntry ? `Pasang ${entryKind ? kindLabel(entryKind).toLowerCase() : "order entry"} ${symbol} (simulasi)` : `${side === "buy" ? "Beli" : "Jual"} ${symbol} (simulasi)`}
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
            <div>
              <dt>Stop loss</dt>
              <dd style={pos.stop_loss !== null ? { color: DOWN } : undefined}>{pos.stop_loss !== null ? pxFmt(pos.stop_loss) : "—"}</dd>
            </div>
            <div>
              <dt>Take profit</dt>
              <dd style={pos.take_profit !== null ? { color: UP } : undefined}>{pos.take_profit !== null ? pxFmt(pos.take_profit) : "—"}</dd>
            </div>
            <div className="wide">
              <dt>TP parsial</dt>
              <dd>{pos.tp_partial_price !== null && pos.tp_partial_pct !== null ? `${usd(pos.tp_partial_pct, 0)}% di ${pxFmt(pos.tp_partial_price)}` : "—"}</dd>
            </div>
          </dl>
        ) : (
          <p className="pp-muted">Belum ada posisi {symbol}.</p>
        )}
        {pos && (
          <>
            {editOpen ? (
              <div className="pp-edit">
                <ExitFields d={edit} set={(d) => { setEdit(d); setPosErr(""); }} refPx={pos.avg_price} qty={pos.quantity} idp="pp-edit" />
                <p className="pp-note">Perkiraan P/L dihitung dari harga rata-rata posisi. SL harus di bawah dan TP di atas harga kini.</p>
                <div className="pp-row2">
                  <button type="button" className="pp-btn primary sm" disabled={!!posBusy} onClick={() => void saveExits()}>
                    {posBusy === "exits" ? "Menyimpan…" : "Simpan level"}
                  </button>
                  <button type="button" className="pp-btn ghost sm" disabled={!!posBusy} onClick={() => { setEditOpen(false); setPosErr(""); }}>
                    Batal
                  </button>
                </div>
                {(pos.stop_loss !== null || pos.take_profit !== null || pos.tp_partial_price !== null) && (
                  <button type="button" className="pp-link" disabled={!!posBusy} onClick={() => void saveExits(true)}>
                    Hapus semua level
                  </button>
                )}
              </div>
            ) : (
              <button type="button" className="pp-btn ghost sm pp-mt" onClick={() => { setEdit(draftFrom(pos)); setEditOpen(true); setPosErr(""); }}>
                {pos.stop_loss !== null || pos.take_profit !== null || pos.tp_partial_price !== null ? "Ubah SL / TP" : "Pasang SL / TP"}
              </button>
            )}
            <div className="pp-close" aria-label="Tutup posisi">
              <span>Tutup posisi</span>
              {[25, 50, 75].map((pc) => (
                <button key={pc} type="button" disabled={!!posBusy} onClick={() => void closePos(pc)}>
                  {posBusy === `close${pc}` ? "…" : `${pc}%`}
                </button>
              ))}
              <button type="button" className="all" disabled={!!posBusy} onClick={() => void closePos(100)}>
                {posBusy === "close100" ? "Menutup…" : "Semua"}
              </button>
            </div>
          </>
        )}
        {posErr && (
          <p className="pp-err" role="alert">
            {posErr}
          </p>
        )}
      </div>

      {pend.length > 0 && (
        <div className="pp-sec">
          <h4>Order entry {symbol}</h4>
          <ul className="pp-pend">
            {pend.map((x) => (
              <li key={x.id}>
                <div>
                  <b>{kindLabel(x.kind)}</b> {qtyFmt(x.quantity)} @ {pxFmt(x.entry_price)}
                  {x.leverage > 1 ? ` · ${levLabel(x.leverage)}` : ""}
                  {(x.stop_loss !== null || x.take_profit !== null || x.tp_partial_price !== null) && (
                    <em>
                      {[x.stop_loss !== null && `SL ${pxFmt(x.stop_loss)}`, x.take_profit !== null && `TP ${pxFmt(x.take_profit)}`, x.tp_partial_price !== null && x.tp_partial_pct !== null && `TP parsial ${usd(x.tp_partial_pct, 0)}% @ ${pxFmt(x.tp_partial_price)}`].filter(Boolean).join(" · ")}
                    </em>
                  )}
                </div>
                <button type="button" className="pp-link" disabled={!!posBusy} onClick={() => void cancelPending(x.id)}>
                  {posBusy === x.id ? "…" : "Batalkan"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {recent.length > 0 && (
        <div className="pp-sec">
          <h4>Order terakhir {symbol}</h4>
          <ul className="pp-orders">
            {recent.map((o) => (
              <li key={o.id}>
                <b style={{ color: o.side === "buy" ? UP : DOWN }}>{reasonLabel(o)}</b>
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
      <p className="pp-note">Saldo awal maksimal 100.000 USD virtual dan bisa direset di halaman portofolio. Order dieksekusi pada harga terakhir dari data pasar OceanPedia, tanpa biaya. Margin wajib = nilai posisi ÷ leverage, dan P/L dihitung dari nilai posisi penuh. Order entry, stop loss, take profit, dan TP parsial diperiksa setiap akun dimuat (tiap 20 detik saat panel ini atau portofolio terbuka) dan dijalankan pada harga terakhir saat itu, jadi bisa sedikit berbeda dari levelnya bila harga bergerak cepat. Bila level margin turun di bawah {acc.stop_out_level}%, posisi ditutup otomatis dan saldo tidak bisa negatif. Semua tersimpan otomatis di akunmu.</p>
    </div>
  );
}

export const PAPER_CSS = `
.pp-seg.sm button { height: 28px; font-size: 12.5px; }
.pp-seg.sm button.on { background: #FFFFFF; color: #131722; box-shadow: 0 0 0 1px #E0E3EB; }
.pp-kind { font-size: 11.5px; font-weight: 600; color: #2962FF; }
.pp-sltp { display: flex; flex-direction: column; gap: 8px; }
.pp-sltp > .pp-link { align-self: flex-start; }
.pp-exits { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pp-exits label { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.pp-exits label > span { display: flex; justify-content: space-between; gap: 4px; font-size: 12px; color: #787B86; }
.pp-exits small { font-size: 11.5px; font-variant-numeric: tabular-nums; }
.pp-exits .wide { grid-column: 1 / -1; }
.pp-input.sm { height: 34px; }
.pp-input.sm input { font-size: 14px; }
.pp-tpp { display: grid; grid-template-columns: 1fr 76px; gap: 6px; }
.pp-edit { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.pp-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.pp-btn.sm { height: 34px; font-size: 13px; }
.pp-btn.primary { background: #2962FF; color: #FFFFFF !important; }
.pp-mt { margin-top: 10px; width: 100%; }
.pp-close { display: grid; grid-template-columns: auto repeat(4, 1fr); align-items: center; gap: 6px; margin-top: 8px; }
.pp-close > span { font-size: 12px; color: #787B86; }
.pp-close button { height: 30px; border-radius: 6px; border: 1px solid #E0E3EB !important; font-size: 12.5px; color: #50535E; }
.pp-close button.all { border-color: #F23645 !important; color: #F23645; font-weight: 600; }
.pp-close button:hover:not(:disabled) { background: #F8F9FD; }
.pp-close button:disabled { opacity: .5; cursor: default; }
.pp-dl .wide { grid-column: 1 / -1; }
.pp-pend { list-style: none; margin: 0; padding: 0; }
.pp-pend li { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 6px 0; border-bottom: 1px solid #F0F3FA; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.pp-pend li > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.pp-pend b { font-weight: 600; color: #2962FF; }
.pp-pend em { font-style: normal; font-size: 11.5px; color: #787B86; }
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
.pp-orders li { display: grid; grid-template-columns: 62px 1fr auto; gap: 6px; padding: 6px 0; border-bottom: 1px solid #F0F3FA; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.pp-orders b { font-weight: 600; }
.pp-orders em { font-style: normal; }
`;
