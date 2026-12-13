"use client";

/**
 * Portofolio paper trading: ringkasan akun simulasi, posisi terbuka dengan P/L, riwayat order,
 * dan reset saldo virtual (maks. 100.000 USD). Semua uang di halaman ini virtual.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PAPER_CSS, SimBadge, parseNum, pxFmt, qtyFmt, signedUsd, tone, usd, type PaperSummary } from "../market-desk/PaperPanel";

const when = (t: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(t));

export default function PaperPortfolio() {
  const [acc, setAcc] = useState<PaperSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [bal, setBal] = useState("100.000");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/me/paper", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setFailed(true);
    setAcc((await r.json()) as PaperSummary);
    setFailed(false);
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 20000);
    return () => window.clearInterval(id);
  }, [load]);

  const reset = async () => {
    setErr("");
    const n = parseNum(bal);
    if (n === null || n < 100 || n > 100000) return setErr("Saldo virtual awal antara 100 dan 100.000 USD.");
    setBusy(true);
    const r = await fetch("/api/me/paper/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ starting_balance: n }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr("Reset gagal. Coba lagi.");
    setAcc((await r.json()) as PaperSummary);
    setResetOpen(false);
    setMsg(`Akun simulasi direset ke ${usd(n)} USD virtual.`);
    window.setTimeout(() => setMsg(""), 3000);
  };

  return (
    <main className="ppf">
      <style>{PAPER_CSS + CSS}</style>
      <header className="ppf-top">
        <Link href="/" className="ppf-logo" aria-label="Beranda OceanBird">
          <span aria-hidden="true" />
        </Link>
        <h1>Portofolio simulasi</h1>
        <SimBadge small />
        <span className="ppf-sp" />
        <Link href="/market" className="ppf-back">
          Ke pasar
        </Link>
      </header>

      <p className="ppf-intro">Paper trading memakai uang virtual dalam USD dengan saldo awal maksimal 100.000. Bukan uang sungguhan: tidak ada setoran, penarikan, atau koneksi ke broker. Order dijalankan pada harga terakhir data pasar OceanBird, dan semuanya tersimpan otomatis di akunmu.</p>

      {!acc && !failed && <p className="pp-muted">Memuat akun simulasi…</p>}
      {failed && !acc && (
        <p className="pp-muted">
          Akun simulasi belum bisa dimuat.{" "}
          <button type="button" className="pp-link" onClick={() => void load()}>
            Coba lagi
          </button>
        </p>
      )}

      {acc && (
        <>
          <section className="ppf-cards" aria-label="Ringkasan akun simulasi">
            <div>
              <span>Ekuitas</span>
              <b>{usd(acc.equity)}</b>
              <small>USD virtual</small>
            </div>
            <div>
              <span>Kas virtual</span>
              <b>{usd(acc.cash)}</b>
              <small>dari saldo awal {usd(acc.starting_balance, 0)}</small>
            </div>
            <div>
              <span>P/L total</span>
              <b style={{ color: tone(acc.total_pnl) }}>{signedUsd(acc.total_pnl)}</b>
              <small style={{ color: tone(acc.total_pnl) }}>
                {acc.total_pnl_pct > 0 ? "+" : ""}
                {usd(acc.total_pnl_pct)}%
              </small>
            </div>
            <div>
              <span>P/L terealisasi</span>
              <b style={{ color: tone(acc.realized_pnl) }}>{signedUsd(acc.realized_pnl)}</b>
              <small>belum terealisasi {signedUsd(acc.unrealized_pnl)}</small>
            </div>
          </section>

          <section className="ppf-sec">
            <h2>Posisi terbuka</h2>
            {acc.positions.length ? (
              <div className="ppf-table" role="table" aria-label="Posisi terbuka">
                <div className="ppf-row head" role="row">
                  <span>Simbol</span>
                  <span>Jumlah</span>
                  <span>Rata-rata</span>
                  <span>Harga kini</span>
                  <span>Nilai</span>
                  <span>P/L</span>
                </div>
                {acc.positions.map((p) => (
                  <Link key={p.symbol} href={`/market/${p.symbol}`} className="ppf-row" role="row">
                    <span>
                      <b>{p.symbol}</b>
                      <em>{p.name}</em>
                    </span>
                    <span>{qtyFmt(p.quantity)}</span>
                    <span>{pxFmt(p.avg_price)}</span>
                    <span>{p.price === null ? "—" : pxFmt(p.price)}</span>
                    <span>{usd(p.market_value)}</span>
                    <span style={{ color: tone(p.unrealized_pnl ?? 0) }}>
                      {p.unrealized_pnl === null ? "—" : signedUsd(p.unrealized_pnl)}
                      {p.unrealized_pct !== null && <em style={{ color: "inherit" }}>{(p.unrealized_pct > 0 ? "+" : "") + usd(p.unrealized_pct)}%</em>}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="pp-muted">
                Belum ada posisi. Buka halaman salah satu aset di <Link href="/market">pasar</Link>, lalu pilih tab Paper trading di panel kanan.
              </p>
            )}
          </section>

          <section className="ppf-sec">
            <h2>Riwayat order</h2>
            {acc.orders.length ? (
              <div className="ppf-table orders" role="table" aria-label="Riwayat order">
                <div className="ppf-row head" role="row">
                  <span>Waktu</span>
                  <span>Simbol</span>
                  <span>Arah</span>
                  <span>Jumlah</span>
                  <span>Harga</span>
                  <span>Nominal / P/L</span>
                </div>
                {acc.orders.map((o) => (
                  <div key={o.id} className="ppf-row" role="row">
                    <span>{when(o.created_at)}</span>
                    <span>
                      <b>{o.symbol}</b>
                    </span>
                    <span style={{ color: o.side === "buy" ? "#089981" : "#F23645", fontWeight: 600 }}>{o.side === "buy" ? "Beli" : "Jual"}</span>
                    <span>{qtyFmt(o.quantity)}</span>
                    <span>{pxFmt(o.price)}</span>
                    <span>
                      {usd(o.notional)}
                      {o.realized_pnl !== null && <em style={{ color: tone(o.realized_pnl) }}>{signedUsd(o.realized_pnl)}</em>}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="pp-muted">Belum ada order simulasi.</p>
            )}
          </section>

          <section className="ppf-sec">
            <h2>Reset akun simulasi</h2>
            <p className="pp-p">Reset menghapus semua posisi dan riwayat order simulasi, lalu mengisi kas virtual kembali. Saldo awal paling tinggi 100.000 USD.</p>
            {resetOpen ? (
              <div className="ppf-reset">
                <label className="pp-lbl" htmlFor="ppf-bal">
                  <span>Saldo virtual awal (USD, maks. 100.000)</span>
                </label>
                <div className="pp-input">
                  <input id="ppf-bal" inputMode="decimal" value={bal} onChange={(e) => { setBal(e.target.value); setErr(""); }} />
                  <em>USD</em>
                </div>
                {err && (
                  <p className="pp-err" role="alert">
                    {err}
                  </p>
                )}
                <div className="ppf-actions">
                  <button type="button" className="pp-btn sell" disabled={busy} onClick={() => void reset()}>
                    {busy ? "Mereset…" : "Reset sekarang"}
                  </button>
                  <button type="button" className="pp-btn ghost" onClick={() => { setResetOpen(false); setErr(""); }}>
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="pp-btn ghost ppf-resetbtn" onClick={() => setResetOpen(true)}>
                Reset saldo virtual
              </button>
            )}
          </section>
        </>
      )}
      {msg && (
        <div className="ppf-toast" role="status">
          {msg}
        </div>
      )}
    </main>
  );
}

const CSS = `
.ppf { max-width: 1040px; margin: 0 auto; padding: 16px 20px 48px; color: #131722; font-family: Roboto, system-ui, sans-serif; }
.ppf a { color: inherit; }
.ppf button { font: inherit; background: none; border: 0; cursor: pointer; }
.ppf-top { display: flex; align-items: center; gap: 12px; padding-bottom: 14px; border-bottom: 1px solid #E0E3EB; }
.ppf-logo span { display: block; width: 23px; height: 30px; background: url(/logo.png) left center / auto 30px no-repeat; }
.ppf-top h1 { margin: 0; font-size: 20px; font-weight: 600; }
.ppf-sp { flex: 1; }
.ppf-back { font-size: 14px; color: #2962FF !important; text-decoration: none; }
.ppf-intro { margin: 14px 0 18px; font-size: 14px; line-height: 1.6; color: #50535E; max-width: 760px; }
.ppf-cards { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.ppf-cards div { display: flex; flex-direction: column; gap: 4px; padding: 14px; border: 1px solid #E0E3EB; border-radius: 10px; }
.ppf-cards span { font-size: 13px; color: #787B86; }
.ppf-cards b { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.ppf-cards small { font-size: 12.5px; color: #787B86; }
.ppf-sec { margin-top: 26px; }
.ppf-sec h2 { margin: 0 0 10px; font-size: 17px; font-weight: 600; }
.ppf-table { border: 1px solid #E0E3EB; border-radius: 10px; overflow: hidden; }
.ppf-row { display: grid; grid-template-columns: 1.6fr 1fr 1fr 1fr 1fr 1.1fr; gap: 10px; align-items: center; padding: 10px 14px; border-top: 1px solid #F0F3FA; font-size: 13.5px; font-variant-numeric: tabular-nums; text-decoration: none; }
.ppf-table.orders .ppf-row { grid-template-columns: 1.5fr 1fr .7fr 1fr 1fr 1.2fr; }
.ppf-row:first-child { border-top: 0; }
.ppf-row.head { background: #F8F9FD; font-size: 12px; color: #787B86; }
a.ppf-row:hover { background: #F8F9FD; }
.ppf-row span { display: flex; flex-direction: column; min-width: 0; }
.ppf-row b { font-weight: 600; }
.ppf-row em { font-style: normal; font-size: 12px; color: #787B86; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ppf-reset { max-width: 360px; display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.ppf-actions { display: flex; gap: 8px; }
.ppf-actions .pp-btn { flex: 1; }
.ppf-resetbtn { margin-top: 10px; padding: 0 16px; }
.ppf-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #131722; color: #FFFFFF; font-size: 13.5px; padding: 10px 16px; border-radius: 8px; }
@media (max-width: 760px) {
  .ppf { padding: 12px 14px 40px; }
  .ppf-top { flex-wrap: wrap; }
  .ppf-cards { grid-template-columns: 1fr 1fr; }
  .ppf-cards b { font-size: 18px; }
  .ppf-row, .ppf-table.orders .ppf-row { grid-template-columns: 1.3fr 1fr 1fr; }
  .ppf-row > span:nth-child(3), .ppf-row > span:nth-child(5) { display: none; }
}
`;
