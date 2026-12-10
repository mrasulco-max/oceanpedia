"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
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

const BLUE = "linear-gradient(110deg,#2563EB 0%,#4285F4 35%,#63A4FA 55%,#4285F4 75%,#2563EB 100%)";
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

const input: CSSProperties = { width: "100%", minHeight: 46, boxSizing: "border-box", padding: "0 14px", borderRadius: 14, border: "1px solid #E3EAF4", background: "#F6F8FC", fontSize: 15, color: "#0B0B0F", fontFamily: "inherit" };
const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 500, color: "#374151" };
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

  const fe = (k: string) => (errors[k] ? <span style={{ color: "#B42318", fontSize: 12, fontWeight: 400 }}>{errors[k]}</span> : null);
  const f = form;

  if (loading) {
    return (
      <main style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Roboto, Arial, sans-serif", color: "#5F6B7D" }}>
        Memuat catatan…
      </main>
    );
  }

  return (
    <main style={{ minHeight: "100dvh", background: "#F6F8FC", fontFamily: "Roboto, Arial, sans-serif", color: "#0B0B0F" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", alignItems: "center", gap: 12, padding: "max(10px, env(safe-area-inset-top)) 16px 10px", background: "#FFFFFF", borderBottom: "1px solid #E3EAF4" }}>
        <Link href="/jurnal" aria-label="Kembali" style={{ width: 40, height: 40, flex: "none", borderRadius: 999, border: "1px solid #E3EAF4", display: "flex", alignItems: "center", justifyContent: "center", color: "#0B0B0F", textDecoration: "none", fontSize: 18 }}>
          ‹
        </Link>
        <strong style={{ fontSize: 18 }}>{f.id ? "Ubah catatan" : "Catat transaksi"}</strong>
      </header>

      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          void save();
        }}
        style={{ maxWidth: 720, margin: "0 auto", padding: "16px 16px 48px", display: "flex", flexDirection: "column", gap: 14 }}
      >
        <section style={{ background: "#FFFFFF", border: "1px solid #E3EAF4", borderRadius: 20, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={label}>
            Aset {fe("symbol")}
            <input
              value={assetQ}
              onChange={(ev) => {
                setAssetQ(ev.target.value);
                setPicked(false);
                setForm({ ...f, symbol: "" });
              }}
              placeholder="Cari simbol atau nama (BBCA, Bitcoin…)"
              autoCapitalize="characters"
              style={input}
            />
          </label>
          {!picked ? (
            <div role="listbox" aria-label="Daftar market" style={{ maxHeight: 260, overflowY: "auto", border: "1px solid #E3EAF4", borderRadius: 14, background: "#F9FBFE" }}>
              {filtered.length ? (
                filtered.map((a) => (
                  <button
                    key={a.symbol}
                    type="button"
                    role="option"
                    aria-selected={f.symbol === a.symbol}
                    onClick={() => pickSymbol(a)}
                    style={{ width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #E3EAF4", background: "transparent", padding: "12px 14px", cursor: "pointer", fontFamily: "inherit", display: "flex", justifyContent: "space-between", gap: 10 }}
                  >
                    <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                      <strong style={{ fontSize: 14 }}>{a.symbol}</strong>
                      <span style={{ fontSize: 12, color: "#5F6B7D", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</span>
                    </span>
                    <span style={{ flex: "none", fontSize: 12, color: "#5F6B7D" }}>{MARKETS.find(([v]) => v === a.market)?.[1] ?? a.market}</span>
                  </button>
                ))
              ) : (
                <p style={{ margin: 0, padding: 14, fontSize: 14, color: "#5F6B7D" }}>Tidak ada instrumen yang cocok.</p>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 14, background: "#EEF5FF" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <strong>{f.symbol}</strong>
                <span style={{ display: "block", fontSize: 12, color: "#5F6B7D" }}>{bySym.get(f.symbol)?.name ?? ""}</span>
              </span>
              <button type="button" onClick={() => { setPicked(false); setAssetQ(""); setForm({ ...f, symbol: "" }); }} style={pill(false)}>
                Ganti
              </button>
            </div>
          )}
        </section>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
          <label style={label}>
            Pasar
            <select value={f.market} onChange={(ev) => setForm({ ...f, market: ev.target.value, contract_size: numStr(defaultCS(ev.target.value, f.symbol.trim().toUpperCase())) })} style={input}>
              {MARKETS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label style={label}>
            Mata uang {fe("currency")}
            <select value={f.currency} onChange={(ev) => setForm({ ...f, currency: ev.target.value })} style={input}>
              {[...new Set([...CURRENCIES, f.currency])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          {(["long", "short"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setForm({ ...f, side: s })} style={{ ...pill(f.side === s), flex: 1, padding: "12px 14px", fontWeight: 500, ...(f.side === s ? { background: s === "long" ? "#DCF5E4" : "#FDE2E2", borderColor: s === "long" ? "#16A34A" : "#DC2626", color: s === "long" ? "#166534" : "#991B1B" } : {}) }}>
              {s === "long" ? "Long / Beli" : "Short / Jual"}
            </button>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
          {(
            [
              ["entry_price", "Harga masuk"],
              ["quantity", qtyLabel(f.market, f.symbol.trim().toUpperCase())],
              ["contract_size", "Ukuran kontrak per lot"],
              ["stop_loss", "Stop loss (opsional)"],
              ["take_profit", "Take profit (opsional)"],
              ["fees", "Biaya / komisi"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} style={label}>
              {l} {fe(k)}
              <input inputMode="decimal" value={f[k]} onChange={(ev) => setForm({ ...f, [k]: ev.target.value })} placeholder="0" style={input} />
            </label>
          ))}
          <label style={label}>
            Waktu masuk {fe("opened_at")}
            <input type="datetime-local" value={f.opened_at} onChange={(ev) => setForm({ ...f, opened_at: ev.target.value })} style={input} />
          </label>
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
          <input type="checkbox" checked={f.closed} onChange={(ev) => setForm({ ...f, closed: ev.target.checked })} style={{ width: 20, height: 20 }} />
          Posisi sudah ditutup
        </label>
        {f.closed ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
            <label style={label}>
              Harga keluar {fe("exit_price")}
              <input inputMode="decimal" value={f.exit_price} onChange={(ev) => setForm({ ...f, exit_price: ev.target.value })} placeholder="0" style={input} />
            </label>
            <label style={label}>
              Waktu keluar {fe("closed_at")}
              <input type="datetime-local" value={f.closed_at} onChange={(ev) => setForm({ ...f, closed_at: ev.target.value })} style={input} />
            </label>
          </div>
        ) : null}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
          <label style={label}>
            Strategi / setup
            <input list="jurnal-strategi" value={f.strategy} onChange={(ev) => setForm({ ...f, strategy: ev.target.value })} maxLength={80} placeholder="mis. Breakout" style={input} />
          </label>
          <label style={label}>
            Emosi saat masuk
            <select value={f.emotion} onChange={(ev) => setForm({ ...f, emotion: ev.target.value })} style={input}>
              <option value="">—</option>
              {[...new Set([...EMOTIONS, ...(f.emotion ? [f.emotion] : [])])].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <label style={label}>
            Tag (pisahkan koma) {fe("tags")}
            <input value={f.tags} onChange={(ev) => setForm({ ...f, tags: ev.target.value })} placeholder="swing, dividen" style={input} />
          </label>
        </div>
        <datalist id="jurnal-strategi">
          {STRATEGIES.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 500, color: "#374151", marginRight: 6 }}>Nilai eksekusi</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} bintang`} onClick={() => setForm({ ...f, rating: f.rating === n ? 0 : n })} style={{ border: 0, background: "transparent", fontSize: 24, cursor: "pointer", color: n <= f.rating ? "#F59E0B" : "#CBD5E1", padding: 2 }}>
              ★
            </button>
          ))}
        </div>
        <label style={label}>
          Catatan & evaluasi
          <textarea value={f.notes} onChange={(ev) => setForm({ ...f, notes: ev.target.value })} maxLength={4000} rows={4} placeholder="Alasan masuk, apa yang berjalan baik, apa yang perlu diperbaiki…" style={{ ...input, padding: 12, minHeight: 96, resize: "vertical" }} />
        </label>
        <button type="submit" disabled={busy} style={{ minHeight: 52, border: 0, borderRadius: 16, background: BLUE, color: "#fff", fontSize: 16, fontWeight: 500, cursor: "pointer", fontFamily: "inherit", opacity: busy ? 0.7 : 1 }}>
          {busy ? "Menyimpan…" : f.id ? "Simpan perubahan" : "Simpan ke jurnal"}
        </button>
      </form>

      {toast ? (
        <div role="status" style={{ position: "fixed", left: "50%", bottom: "max(20px, env(safe-area-inset-bottom))", transform: "translateX(-50%)", zIndex: 30, background: "#0B0B0F", color: "#fff", borderRadius: 999, padding: "10px 16px", fontSize: 14, maxWidth: "90vw" }}>
          {toast}
        </div>
      ) : null}
    </main>
  );
}
