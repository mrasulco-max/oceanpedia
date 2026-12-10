"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Asset } from "./JournalApp";

type Form = {
  id?: string;
  symbol: string;
  market: string;
  side: "long" | "short";
  currency: string;
  entry_price: string;
  quantity: string;
  contract_size: string;
  fx_rate: string;
  fx_keep?: { rate: number; exit: number };
  fees: string;
  stop_loss: string;
  take_profit: string;
  opened_at: string;
  closed: boolean;
  exit_price: string;
  closed_at: string;
  strategy: string;
  emotion: string;
  notes: string;
  tags: string;
  rating: number;
};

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
};

const MARKETS: [string, string][] = [["saham", "Saham"], ["crypto", "Crypto"], ["forex", "Forex"], ["komoditas", "Komoditas"], ["indeks", "Indeks"], ["lainnya", "Lainnya"]];
const STRATEGIES = ["Breakout", "Pullback", "Reversal", "Swing", "Scalping", "Trend following", "News trading", "Buy the dip"];
const EMOTIONS = ["Tenang", "Percaya diri", "Ragu", "Takut", "Serakah", "FOMO", "Balas dendam", "Lelah"];
const CURRENCIES = ["IDR", "USD", "USC", "USDT", "EUR", "SGD"];

function parseNum(s: string): number | null {
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (iso: string | Date) => {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const numStr = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
const defaultCS = (market: string, symbol: string) => (symbol.startsWith("XAU") ? 100 : symbol.startsWith("XAG") ? 5000 : market === "forex" ? 100000 : 1);
const qtyLabel = (market: string, symbol: string) => (market === "forex" || symbol.startsWith("XAU") || symbol.startsWith("XAG") ? "Lot" : market === "saham" ? "Lembar saham" : "Jumlah (unit)");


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

const emptyForm = (): Form => ({ symbol: "", market: "saham", side: "long", currency: "IDR", entry_price: "", quantity: "", contract_size: "1", fx_rate: "", fees: "", stop_loss: "", take_profit: "", opened_at: toLocalInput(new Date()), closed: false, exit_price: "", closed_at: toLocalInput(new Date()), strategy: "", emotion: "", notes: "", tags: "", rating: 0 });

function fromEntry(e: Entry): Form {
  return {
    id: e.id,
    symbol: e.symbol,
    market: e.market,
    side: e.side,
    currency: e.currency,
    entry_price: numStr(e.entry_price),
    quantity: numStr(e.quantity),
    contract_size: numStr(e.contract_size || 1),
    fx_rate: e.fx_source === "manual" ? numStr(e.fx_rate) : "",
    fx_keep: e.fx_source === "market" && e.fx_rate && e.exit_price !== null ? { rate: e.fx_rate, exit: e.exit_price } : undefined,
    fees: e.fees ? numStr(e.fees) : "",
    stop_loss: numStr(e.stop_loss),
    take_profit: numStr(e.take_profit),
    opened_at: toLocalInput(e.opened_at),
    closed: e.exit_price !== null,
    exit_price: numStr(e.exit_price),
    closed_at: toLocalInput(e.closed_at ?? new Date()),
    strategy: e.strategy,
    emotion: e.emotion,
    notes: e.notes,
    tags: e.tags.join(", "),
    rating: e.rating ?? 0,
  };
}

export default function JournalForm({ assets, entryId }: { assets: Asset[]; entryId?: string }) {
  const [form, setForm] = useState<Form>(emptyForm());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(!!entryId);
  const [assetQ, setAssetQ] = useState("");
  const [picked, setPicked] = useState(false);
  const [toast, setToast] = useState("");
  const bySym = useMemo(() => new Map(assets.map((a) => [a.symbol, a])), [assets]);

  const filtered = useMemo(() => {
    const q = assetQ.trim().toUpperCase();
    const list = !q ? assets : assets.filter((a) => a.symbol.includes(q) || a.name.toUpperCase().includes(q));
    return list.slice(0, 80);
  }, [assets, assetQ]);

  useEffect(() => {
    if (!entryId) return;
    void (async () => {
      const r = await call("GET", "/api/me/journal");
      setLoading(false);
      if (r.status === 401) return location.assign("/masuk?next=" + encodeURIComponent(`/jurnal/${entryId}`));
      if (!r.ok) return setToast(r.data.detail || "Gagal memuat catatan.");
      const row = ((r.data.data as Entry[]) ?? []).find((e) => e.id === entryId);
      if (!row) return setToast("Catatan tidak ditemukan.");
      setForm(fromEntry(row));
      setPicked(true);
      setAssetQ(row.symbol);
    })();
  }, [entryId]);

  const pickSymbol = (a: Asset) => {
    const s = a.symbol;
    const market = a.market;
    const currency = a.market === "forex" && s.startsWith("USD") ? "USD" : a.currency;
    setForm((f) => ({
      ...f,
      symbol: s,
      market,
      currency,
      contract_size: numStr(defaultCS(market, s)),
      ...(a.price && !f.entry_price ? { entry_price: numStr(a.price) } : {}),
    }));
    setAssetQ(s);
    setPicked(true);
  };

  const fxPayload = (f: Form) => {
    const manual = parseNum(f.fx_rate);
    if (manual && manual > 0) return { fx_rate: manual, fx_source: "manual" };
    if (f.fx_keep && f.closed && parseNum(f.exit_price) === f.fx_keep.exit) return { fx_rate: f.fx_keep.rate, fx_source: "market" };
    return { fx_rate: null, fx_source: "" };
  };
  const payload = (f: Form) => ({
    symbol: f.symbol.trim().toUpperCase(),
    market: f.market,
    side: f.side,
    currency: f.currency,
    entry_price: parseNum(f.entry_price) ?? 0,
    quantity: parseNum(f.quantity) ?? 0,
    contract_size: parseNum(f.contract_size) || defaultCS(f.market, f.symbol.trim().toUpperCase()),
    ...fxPayload(f),
    fees: parseNum(f.fees) ?? 0,
    stop_loss: parseNum(f.stop_loss),
    take_profit: parseNum(f.take_profit),
    opened_at: new Date(f.opened_at).toISOString(),
    exit_price: f.closed ? parseNum(f.exit_price) : null,
    closed_at: f.closed ? new Date(f.closed_at).toISOString() : "",
    strategy: f.strategy,
    emotion: f.emotion,
    notes: f.notes,
    tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
    rating: f.rating || null,
  });

  const save = async () => {
    if (busy) return;
    const local: Record<string, string> = {};
    if (!form.symbol.trim()) local.symbol = "Pilih aset dari daftar market.";
    if (!(parseNum(form.entry_price) ?? 0)) local.entry_price = "Isi harga masuk.";
    if (!(parseNum(form.quantity) ?? 0)) local.quantity = "Isi jumlah (lot/unit).";
    if (form.closed && !(parseNum(form.exit_price) ?? 0)) local.exit_price = "Isi harga keluar.";
    if (Object.keys(local).length) return setErrors(local);
    setBusy(true);
    const r = await call(form.id ? "PUT" : "POST", form.id ? `/api/me/journal/${form.id}` : "/api/me/journal", payload(form));
    setBusy(false);
    if (r.status === 401) return location.assign("/masuk?next=%2Fjurnal%2Fbaru");
    if (!r.ok) {
      setErrors(r.data.errors ?? {});
      return setToast(r.data.errors ? "Periksa kembali isian yang ditandai." : r.data.detail || r.data.title || "Gagal menyimpan.");
    }
    location.assign("/jurnal");
  };

  const fe = (k: string) => (errors[k] ? <span className="jf-err">{errors[k]}</span> : null);
  const f = form;

  const sym = f.symbol.trim().toUpperCase();
  const asset = bySym.get(sym);
  const entryN = parseNum(f.entry_price);
  const qtyN = parseNum(f.quantity);
  const csN = parseNum(f.contract_size) || defaultCS(f.market, sym);
  const slN = parseNum(f.stop_loss);
  const tpN = parseNum(f.take_profit);
  const dir = f.side === "short" ? -1 : 1;
  const notional = entryN && qtyN ? entryN * qtyN * csN : null;
  const risk = entryN && qtyN && slN ? (slN - entryN) * dir * qtyN * csN : null;
  const reward = entryN && qtyN && tpN ? (tpN - entryN) * dir * qtyN * csN : null;
  const rr = risk && reward && risk < 0 ? reward / Math.abs(risk) : null;

  if (loading) {
    return (
      <main className="jf jf-loading">
        <style>{FORM_CSS}</style>
        Memuat catatan…
      </main>
    );
  }

  return (
    <main className="jf">
      <style>{FORM_CSS}</style>
      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          void save();
        }}
        noValidate
      >
        {/* —— Kepala biru: judul, aset terpilih, arah posisi —— */}
        <section className="jf-hero">
          <div className="jf-glow" aria-hidden="true" />
          <div className="jf-wrap">
            <div className="jf-top">
              <Link href="/jurnal" className="jf-iconbtn" aria-label="Kembali ke jurnal">
                <Ico d="M15 5l-7 7 7 7" />
              </Link>
              <span className="jf-title">
                <strong>{f.id ? "Ubah catatan" : "Catat transaksi"}</strong>
                <span>Jurnal Trading · tersimpan ke akunmu</span>
              </span>
            </div>
            <div className="jf-asset">
              <span className="jf-badge" style={{ background: badgeBg(f.market) }}>
                {sym ? sym.slice(0, 3) : "?"}
              </span>
              <span className="jf-asset-name">
                <strong>{sym || "Pilih aset"}</strong>
                <span>{sym ? `${asset?.name ?? "Instrumen"} · ${MARKETS.find(([v]) => v === f.market)?.[1] ?? f.market}` : "Cari dari daftar market di bawah"}</span>
              </span>
              {asset?.price ? (
                <span className="jf-asset-px">
                  <small>Harga kini</small>
                  {fmtN(asset.price)}
                </span>
              ) : null}
            </div>
            <div className="jf-side" role="radiogroup" aria-label="Arah posisi">
              {(["long", "short"] as const).map((sd) => (
                <button key={sd} type="button" role="radio" aria-checked={f.side === sd} className={f.side === sd ? `on ${sd}` : ""} onClick={() => setForm({ ...f, side: sd })}>
                  {sd === "long" ? "▲ Long / Beli" : "▼ Short / Jual"}
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="jf-wrap jf-body">
          {/* —— Aset —— */}
          <section className="jf-card">
            <div className="jf-h">
              <h2>Aset</h2>
              {fe("symbol")}
            </div>
            {!picked ? (
              <>
                <input
                  className="jf-in"
                  value={assetQ}
                  onChange={(ev) => {
                    setAssetQ(ev.target.value);
                    setPicked(false);
                    setForm({ ...f, symbol: "" });
                  }}
                  placeholder="Cari simbol atau nama (AAPL, Bitcoin, Emas…)"
                  autoCapitalize="characters"
                  aria-label="Cari aset"
                />
                <div role="listbox" aria-label="Daftar market" className="jf-list">
                  {filtered.length ? (
                    filtered.map((a) => (
                      <button key={a.symbol} type="button" role="option" aria-selected={f.symbol === a.symbol} onClick={() => pickSymbol(a)} className="jf-opt">
                        <span className="jf-badge sm" style={{ background: badgeBg(a.market) }}>
                          {a.symbol.slice(0, 3)}
                        </span>
                        <span className="jf-opt-name">
                          <strong>{a.symbol}</strong>
                          <span>{a.name}</span>
                        </span>
                        <span className="jf-opt-px">{a.price ? fmtN(a.price) : MARKETS.find(([v]) => v === a.market)?.[1] ?? a.market}</span>
                      </button>
                    ))
                  ) : (
                    <p className="jf-muted">Tidak ada instrumen yang cocok.</p>
                  )}
                </div>
              </>
            ) : (
              <div className="jf-picked">
                <span className="jf-badge sm" style={{ background: badgeBg(f.market) }}>
                  {sym.slice(0, 3)}
                </span>
                <span className="jf-opt-name">
                  <strong>{sym}</strong>
                  <span>{asset?.name ?? ""}</span>
                </span>
                <button
                  type="button"
                  className="jf-chip"
                  onClick={() => {
                    setPicked(false);
                    setAssetQ("");
                    setForm({ ...f, symbol: "" });
                  }}
                >
                  Ganti
                </button>
              </div>
            )}
            <div className="jf-grid2">
              <label className="jf-label">
                Pasar
                <select className="jf-in" value={f.market} onChange={(ev) => setForm({ ...f, market: ev.target.value, contract_size: numStr(defaultCS(ev.target.value, sym)) })}>
                  {MARKETS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="jf-label">
                <span>Mata uang akun {fe("currency")}</span>
                <select className="jf-in" value={f.currency} onChange={(ev) => setForm({ ...f, currency: ev.target.value })}>
                  {[...new Set([...CURRENCIES, f.currency])].map((c) => (
                    <option key={c} value={c}>
                      {c === "USC" ? "USC (100 USC = 1 USD)" : c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>

          {/* —— Detail posisi —— */}
          <section className="jf-card">
            <div className="jf-h">
              <h2>Detail posisi</h2>
            </div>
            <div className="jf-grid">
              {(
                [
                  ["entry_price", "Harga masuk"],
                  ["quantity", qtyLabel(f.market, sym)],
                  ["contract_size", "Ukuran kontrak per lot"],
                  ["stop_loss", "Stop loss (opsional)"],
                  ["take_profit", "Take profit (opsional)"],
                  ["fees", "Biaya / komisi"],
                ] as const
              ).map(([k, l]) => (
                <label key={k} className="jf-label">
                  <span>
                    {l} {fe(k)}
                  </span>
                  <input className={`jf-in num${errors[k] ? " bad" : ""}`} inputMode="decimal" value={f[k]} onChange={(ev) => setForm({ ...f, [k]: ev.target.value })} placeholder="0" />
                </label>
              ))}
              <label className="jf-label">
                <span>Waktu masuk {fe("opened_at")}</span>
                <input className="jf-in" type="datetime-local" value={f.opened_at} onChange={(ev) => setForm({ ...f, opened_at: ev.target.value })} />
              </label>
            </div>
            {notional ? (
              <div className="jf-sum">
                <span>
                  <small>Nilai posisi</small>
                  {fmtN(notional)}
                </span>
                <span>
                  <small>Risiko ke SL</small>
                  <b className={risk === null ? "" : risk < 0 ? "down" : "up"}>{risk === null ? "–" : signed(risk)}</b>
                </span>
                <span>
                  <small>Target ke TP</small>
                  <b className={reward === null ? "" : reward >= 0 ? "up" : "down"}>{reward === null ? "–" : signed(reward)}</b>
                </span>
                <span>
                  <small>Risk : reward</small>
                  {rr === null ? "–" : `1 : ${fmtN(rr)}`}
                </span>
              </div>
            ) : null}
            <p className="jf-muted">Estimasi dalam mata uang kuotasi aset, sebelum biaya & konversi kurs.</p>
          </section>

          {/* —— Penutupan —— */}
          <section className="jf-card">
            <label className="jf-switch">
              <span>
                <strong>Posisi sudah ditutup</strong>
                <small>Isi harga & waktu keluar untuk menghitung P/L terealisasi</small>
              </span>
              <input type="checkbox" checked={f.closed} onChange={(ev) => setForm({ ...f, closed: ev.target.checked })} />
              <i aria-hidden="true" />
            </label>
            {f.closed ? (
              <div className="jf-grid2">
                <label className="jf-label">
                  <span>Harga keluar {fe("exit_price")}</span>
                  <input className={`jf-in num${errors.exit_price ? " bad" : ""}`} inputMode="decimal" value={f.exit_price} onChange={(ev) => setForm({ ...f, exit_price: ev.target.value })} placeholder="0" />
                </label>
                <label className="jf-label">
                  <span>Waktu keluar {fe("closed_at")}</span>
                  <input className="jf-in" type="datetime-local" value={f.closed_at} onChange={(ev) => setForm({ ...f, closed_at: ev.target.value })} />
                </label>
              </div>
            ) : null}
          </section>

          {/* —— Evaluasi —— */}
          <section className="jf-card">
            <div className="jf-h">
              <h2>Evaluasi</h2>
            </div>
            <span className="jf-sub">Strategi / setup</span>
            <div className="jf-chips">
              {[...new Set([...STRATEGIES, ...(f.strategy && !STRATEGIES.includes(f.strategy) ? [f.strategy] : [])])].map((st) => (
                <button key={st} type="button" className={f.strategy === st ? "on" : ""} onClick={() => setForm({ ...f, strategy: f.strategy === st ? "" : st })}>
                  {st}
                </button>
              ))}
            </div>
            <input className="jf-in" value={f.strategy} onChange={(ev) => setForm({ ...f, strategy: ev.target.value })} maxLength={80} placeholder="atau tulis strategi sendiri" aria-label="Strategi" />
            <span className="jf-sub">Emosi saat masuk</span>
            <div className="jf-chips">
              {[...new Set([...EMOTIONS, ...(f.emotion ? [f.emotion] : [])])].map((m) => (
                <button key={m} type="button" className={f.emotion === m ? "on" : ""} onClick={() => setForm({ ...f, emotion: f.emotion === m ? "" : m })}>
                  {m}
                </button>
              ))}
            </div>
            <label className="jf-label">
              <span>Tag (pisahkan koma) {fe("tags")}</span>
              <input className="jf-in" value={f.tags} onChange={(ev) => setForm({ ...f, tags: ev.target.value })} placeholder="swing, dividen" />
            </label>
            <div className="jf-stars">
              <span className="jf-sub">Nilai eksekusi</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`${n} bintang`} aria-pressed={n <= f.rating} onClick={() => setForm({ ...f, rating: f.rating === n ? 0 : n })} className={n <= f.rating ? "on" : ""}>
                  ★
                </button>
              ))}
            </div>
            <label className="jf-label">
              Catatan & evaluasi
              <textarea className="jf-in jf-ta" value={f.notes} onChange={(ev) => setForm({ ...f, notes: ev.target.value })} maxLength={4000} rows={4} placeholder="Alasan masuk, apa yang berjalan baik, apa yang perlu diperbaiki…" />
            </label>
          </section>
        </div>

        {/* —— Tombol simpan mengambang —— */}
        <div className="jf-dock">
          <Link href="/jurnal" className="jf-cancel">
            Batal
          </Link>
          <button type="submit" disabled={busy} className="jf-save">
            {busy ? "Menyimpan…" : f.id ? "Simpan perubahan" : "Simpan ke jurnal"}
          </button>
        </div>
      </form>

      {toast ? (
        <div role="status" className="jf-toast">
          {toast}
        </div>
      ) : null}
    </main>
  );
}

function Ico({ d }: { d: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const fmtN = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: Math.abs(n) >= 1000 ? 2 : Math.abs(n) >= 1 ? 4 : 8 }).format(n);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmtN(Math.abs(n))}`;
const badgeBg = (market: string) =>
  market === "crypto" ? "linear-gradient(135deg,#F59E0B,#FBBF24)" : market === "forex" ? "linear-gradient(135deg,#0F766E,#2DD4BF)" : market === "komoditas" ? "linear-gradient(135deg,#C2410C,#FB923C)" : "linear-gradient(135deg,#1E40AF,#4285F4)";

export const FORM_CSS = `
.jf{min-height:100dvh;background:#F6F8FC;font-family:Roboto,Arial,sans-serif;color:#0B0B0F;padding-bottom:120px}
.jf-loading{display:flex;align-items:center;justify-content:center;color:#5F6B7D;padding:0}
.jf-wrap{max-width:760px;margin:0 auto;padding:0 20px;box-sizing:border-box;position:relative}
.jf-hero{position:relative;overflow:hidden;color:#fff;background:radial-gradient(120% 90% at 50% 100%,#2F74EB 0%,#1D4ED8 38%,#0B1F5C 72%,#050B24 100%);border-radius:0 0 36px 36px;padding:max(16px,env(safe-area-inset-top)) 0 24px}
.jf-glow{position:absolute;left:50%;bottom:-140px;width:520px;height:300px;transform:translateX(-50%);border-radius:50%;background:radial-gradient(closest-side,rgba(99,164,250,.55),rgba(99,164,250,0));pointer-events:none}
.jf-top{display:flex;align-items:center;gap:12px;padding-top:6px}
.jf-iconbtn{width:44px;height:44px;flex:none;border-radius:999px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;color:#fff}
.jf-title{display:flex;flex-direction:column;gap:2px}
.jf-title strong{font-size:20px;font-weight:700}
.jf-title span{font-size:13px;color:#C7D8FF}
.jf-asset{display:flex;align-items:center;gap:12px;margin-top:22px;padding:14px;border-radius:22px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18)}
.jf-asset-name{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.jf-asset-name strong{font-size:22px;font-weight:700}
.jf-asset-name span{font-size:13px;color:#C7D8FF;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jf-asset-px{display:flex;flex-direction:column;align-items:flex-end;font-size:18px;font-weight:500}
.jf-asset-px small{font-size:11px;color:#C7D8FF;font-weight:400}
.jf-badge{width:46px;height:46px;flex:none;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700}
.jf-badge.sm{width:38px;height:38px;font-size:10px}
.jf-side{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;padding:5px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18)}
.jf-side button{height:44px;border:0;border-radius:999px;background:transparent;color:#DCE7FF;font:inherit;font-size:15px;font-weight:500;cursor:pointer}
.jf-side button.on.long{background:#FFFFFF;color:#15803D}
.jf-side button.on.short{background:#FFFFFF;color:#DC2626}
.jf-body{display:flex;flex-direction:column;gap:14px;margin-top:18px}
.jf-card{background:#FFFFFF;border:1px solid #E3EAF4;border-radius:24px;padding:16px;display:flex;flex-direction:column;gap:12px}
.jf-h{display:flex;align-items:center;justify-content:space-between;gap:10px}
.jf-h h2{margin:0;font-size:18px;font-weight:700}
.jf-label{display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:500;color:#374151}
.jf-label>span{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline}
.jf-in{width:100%;min-height:48px;box-sizing:border-box;padding:0 14px;border-radius:16px;border:1px solid #E3EAF4;background:#F6F8FC;font:inherit;font-size:15px;color:#0B0B0F;outline:none}
.jf-in:focus{border-color:#2F74EB;background:#FFFFFF}
.jf-in.num{font-size:17px;font-weight:500}
.jf-in.bad{border-color:#DC2626}
.jf-ta{padding:12px 14px;min-height:100px;resize:vertical}
.jf-err{color:#B42318;font-size:12px;font-weight:400}
.jf-list{max-height:280px;overflow-y:auto;border:1px solid #E3EAF4;border-radius:18px}
.jf-opt,.jf-picked{width:100%;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:10px 12px;border:0;border-bottom:1px solid #EEF2F7;background:#fff;font:inherit;color:inherit;text-align:left;cursor:pointer}
.jf-opt:hover{background:#F6F8FC}
.jf-picked{border:1px solid #BFD6FB;background:#EEF5FF;border-radius:18px;cursor:default}
.jf-opt-name{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.jf-opt-name strong{font-size:15px;font-weight:700}
.jf-opt-name span{font-size:12px;color:#5F6B7D;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.jf-opt-px{flex:none;font-size:13px;color:#5F6B7D}
.jf-chip{border:1px solid #E3EAF4;background:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer;color:#0B0B0F}
.jf-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}
.jf-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.jf-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px}
.jf-sum span{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:14px;background:#F6F8FC;font-size:15px;font-weight:500}
.jf-sum small{font-size:11px;color:#5F6B7D;font-weight:400}
.jf-sum b{font-weight:500}
.up{color:#15803D}.down{color:#DC2626}
.jf-muted{margin:0;font-size:12px;color:#9AA6B8}
.jf-switch{display:flex;align-items:center;gap:12px;cursor:pointer;position:relative}
.jf-switch>span{flex:1;display:flex;flex-direction:column;gap:2px}
.jf-switch strong{font-size:16px;font-weight:700}
.jf-switch small{font-size:12px;color:#5F6B7D}
.jf-switch input{position:absolute;opacity:0;width:1px;height:1px}
.jf-switch i{flex:none;width:52px;height:30px;border-radius:999px;background:#DCE3EE;position:relative;transition:background .2s}
.jf-switch i::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:999px;background:#fff;transition:transform .2s}
.jf-switch input:checked+i{background:#2F74EB}
.jf-switch input:checked+i::after{transform:translateX(22px)}
.jf-switch input:focus-visible+i{outline:3px solid rgba(47,116,235,.3)}
.jf-sub{font-size:13px;font-weight:500;color:#374151}
.jf-chips{display:flex;flex-wrap:wrap;gap:8px}
.jf-chips button{border:1px solid #E3EAF4;background:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:14px;cursor:pointer;color:#0B0B0F}
.jf-chips button.on{background:#2F74EB;border-color:#2F74EB;color:#fff;font-weight:500}
.jf-stars{display:flex;align-items:center;gap:4px}
.jf-stars .jf-sub{margin-right:8px}
.jf-stars button{border:0;background:transparent;font-size:26px;cursor:pointer;color:#CBD5E1;padding:2px}
.jf-stars button.on{color:#F59E0B}
.jf-dock{position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:20;width:min(480px,calc(100% - 32px));display:flex;gap:6px;padding:6px;border-radius:999px;box-sizing:border-box;background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);border:1px solid rgba(203,213,225,.7)}
.jf-cancel{flex:none;display:flex;align-items:center;justify-content:center;padding:0 20px;height:44px;border-radius:999px;color:#374151;text-decoration:none;font-size:15px}
.jf-save{flex:1;height:44px;border:0;border-radius:999px;background:linear-gradient(180deg,#4285F4,#2F74EB);color:#fff;font:inherit;font-size:16px;font-weight:500;cursor:pointer}
.jf-save:disabled{opacity:.7;cursor:progress}
.jf-toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 76px);transform:translateX(-50%);z-index:30;background:#0B0B0F;color:#fff;border-radius:999px;padding:10px 16px;font-size:14px;max-width:90vw}
`;
