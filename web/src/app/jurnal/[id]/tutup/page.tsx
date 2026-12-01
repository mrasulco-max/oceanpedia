"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState, type CSSProperties } from "react";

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

const input: CSSProperties = { width: "100%", minHeight: 46, boxSizing: "border-box", padding: "0 14px", borderRadius: 14, border: "1px solid #E3EAF4", background: "#F6F8FC", fontSize: 15, color: "#0B0B0F", fontFamily: "inherit" };
const label: CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 500, color: "#374151" };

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

  return (
    <main style={{ minHeight: "100dvh", background: "#F6F8FC", fontFamily: "Roboto, Arial, sans-serif", color: "#0B0B0F" }}>
      <header style={{ position: "sticky", top: 0, zIndex: 5, display: "flex", alignItems: "center", gap: 12, padding: "max(10px, env(safe-area-inset-top)) 16px 10px", background: "#FFFFFF", borderBottom: "1px solid #E3EAF4" }}>
        <Link href="/jurnal" aria-label="Kembali" style={{ width: 40, height: 40, flex: "none", borderRadius: 999, border: "1px solid #E3EAF4", display: "flex", alignItems: "center", justifyContent: "center", color: "#0B0B0F", textDecoration: "none", fontSize: 18 }}>
          ‹
        </Link>
        <strong style={{ fontSize: 18 }}>Tutup posisi{e ? ` ${e.symbol}` : ""}</strong>
      </header>
      <div style={{ maxWidth: 480, margin: "0 auto", padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        {!e && !err ? <p style={{ color: "#5F6B7D" }}>Memuat…</p> : null}
        {err ? <p style={{ color: "#B42318" }}>{err}</p> : null}
        {e ? (
          <>
            <span style={{ fontSize: 13, color: "#5F6B7D" }}>
              {e.side === "long" ? "Long" : "Short"} {fmt(e.quantity)} @ {fmt(e.entry_price)} {e.currency}
            </span>
            <label style={label}>
              Harga keluar
              <input inputMode="decimal" value={price} onChange={(ev) => setPrice(ev.target.value)} autoFocus style={input} />
            </label>
            <label style={label}>
              Waktu keluar
              <input type="datetime-local" value={at} onChange={(ev) => setAt(ev.target.value)} style={input} />
            </label>
            <button type="button" onClick={() => void closePos()} disabled={busy} style={{ minHeight: 52, border: 0, borderRadius: 16, background: "#2F74EB", color: "#fff", fontSize: 16, fontWeight: 500, cursor: "pointer", fontFamily: "inherit" }}>
              {busy ? "Menyimpan…" : "Tutup posisi"}
            </button>
          </>
        ) : null}
      </div>
    </main>
  );
}
