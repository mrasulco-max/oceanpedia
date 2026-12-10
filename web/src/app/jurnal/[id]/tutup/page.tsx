"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FORM_CSS } from "../../JournalForm";

type Entry = {
  id: string;
  symbol: string;
  market: string;
  side: "long" | "short";
  currency: string;
  entry_price: number;
  quantity: number;
  contract_size: number;
  fx_rate: number | null;
  fx_source: string;
  fees: number;
  stop_loss: number | null;
  take_profit: number | null;
  opened_at: string;
  strategy: string;
  emotion: string;
  notes: string;
  tags: string[];
  rating: number | null;
};


function parseNum(s: string): number | null {
  let t = s.trim().replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const fmt = (n: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: n >= 1 ? 4 : 8 }).format(n);
const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export default function TutupPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [e, setE] = useState<Entry | null>(null);
  const [price, setPrice] = useState("");
  const [at, setAt] = useState(toLocalInput());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/me/journal", { cache: "no-store" });
      if (r.status === 401) return location.assign("/masuk?next=" + encodeURIComponent(`/jurnal/${id}/tutup`));
      const d = (await r.json()) as { data?: Entry[] };
      const row = ((d.data ?? []) as (Entry & { exit_price: number | null })[]).find((x) => x.id === id);
      if (!row || row.exit_price != null) {
        setErr("Posisi tidak ditemukan atau sudah ditutup.");
        return;
      }
      setE(row);
    })();
  }, [id]);

  const closePos = async () => {
    if (!e || busy) return;
    const px = parseNum(price);
    if (!px) return setErr("Isi harga keluar.");
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/me/journal/${e.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        symbol: e.symbol,
        market: e.market,
        side: e.side,
        currency: e.currency,
        entry_price: e.entry_price,
        quantity: e.quantity,
        contract_size: e.contract_size || 1,
        fx_rate: e.fx_source === "manual" ? e.fx_rate : null,
        fx_source: e.fx_source === "manual" ? "manual" : "",
        fees: e.fees,
        stop_loss: e.stop_loss,
        take_profit: e.take_profit,
        opened_at: e.opened_at,
        exit_price: px,
        closed_at: new Date(at).toISOString(),
        strategy: e.strategy,
        emotion: e.emotion,
        notes: e.notes,
        tags: e.tags,
        rating: e.rating,
      }),
    });
    setBusy(false);
    if (!r.ok) {
      const d = (await r.json().catch(() => ({}))) as { detail?: string };
      return setErr(d.detail || "Gagal menutup posisi.");
    }
    router.replace("/jurnal");
  };

  const px = parseNum(price);
  const dir = e?.side === "short" ? -1 : 1;
  const pl = e && px ? (px - e.entry_price) * dir * e.quantity * (e.contract_size || 1) - (e.fees || 0) : null;

  return (
    <main className="jf">
      <style>{FORM_CSS}</style>
      <section className="jf-hero">
        <div className="jf-glow" aria-hidden="true" />
        <div className="jf-wrap">
          <div className="jf-top">
            <Link href="/jurnal" className="jf-iconbtn" aria-label="Kembali ke jurnal">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </Link>
            <span className="jf-title">
              <strong>Tutup posisi</strong>
              <span>Jurnal Trading · catat harga keluar</span>
            </span>
          </div>
          {e ? (
            <div className="jf-asset">
              <span className="jf-badge" style={{ background: e.market === "crypto" ? "linear-gradient(135deg,#F59E0B,#FBBF24)" : e.market === "forex" ? "linear-gradient(135deg,#0F766E,#2DD4BF)" : e.market === "komoditas" ? "linear-gradient(135deg,#C2410C,#FB923C)" : "linear-gradient(135deg,#1E40AF,#4285F4)" }}>
                {e.symbol.slice(0, 3)}
              </span>
              <span className="jf-asset-name">
                <strong>{e.symbol}</strong>
                <span>
                  {e.side === "long" ? "Long" : "Short"} {fmt(e.quantity)} @ {fmt(e.entry_price)} · {e.currency}
                </span>
              </span>
            </div>
          ) : null}
        </div>
      </section>
      <div className="jf-wrap jf-body">
        {!e && !err ? <p className="jf-muted">Memuat…</p> : null}
        {err ? <p className="jf-err" style={{ fontSize: 14 }}>{err}</p> : null}
        {e ? (
          <section className="jf-card">
            <label className="jf-label">
              Harga keluar
              <input className="jf-in num" inputMode="decimal" value={price} onChange={(ev) => setPrice(ev.target.value)} onKeyDown={(ev) => ev.key === "Enter" && void closePos()} autoFocus placeholder="0" />
            </label>
            <label className="jf-label">
              Waktu keluar
              <input className="jf-in" type="datetime-local" value={at} onChange={(ev) => setAt(ev.target.value)} />
            </label>
            {pl !== null ? (
              <div className="jf-sum">
                <span>
                  <small>Perkiraan P/L</small>
                  <b className={pl >= 0 ? "up" : "down"}>{`${pl > 0 ? "+" : pl < 0 ? "−" : ""}${fmt(Math.abs(pl))}`}</b>
                </span>
                <span>
                  <small>Perubahan harga</small>
                  <b className={(px! - e.entry_price) * dir >= 0 ? "up" : "down"}>{`${(px! - e.entry_price) * dir >= 0 ? "+" : "−"}${new Intl.NumberFormat("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(((px! - e.entry_price) / e.entry_price) * 100))}%`}</b>
                </span>
              </div>
            ) : null}
            <p className="jf-muted">Perkiraan dalam mata uang kuotasi aset; P/L final dihitung server termasuk konversi kurs.</p>
          </section>
        ) : null}
      </div>
      {e ? (
        <div className="jf-dock">
          <Link href="/jurnal" className="jf-cancel">
            Batal
          </Link>
          <button type="button" className="jf-save" onClick={() => void closePos()} disabled={busy}>
            {busy ? "Menyimpan…" : "Tutup posisi"}
          </button>
        </div>
      ) : null}
    </main>
  );
}
