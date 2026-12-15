"use client";

/**
 * Portofolio paper trading: ringkasan akun simulasi, posisi terbuka dengan P/L, riwayat order,
 * dan reset saldo virtual (maks. 100.000 USD). Semua uang di halaman ini virtual.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MarginSummary, PAPER_CSS, SimBadge, eventText, kindLabel, levLabel, parseNum, pxFmt, qtyFmt, reasonLabel, signedUsd, tone, usd, type PaperOrder, type PaperSummary } from "../market-desk/PaperPanel";

const when = (t: string) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(t));

export default function PaperPortfolio({ siteHeader = false }: { siteHeader?: boolean } = {}) {
  const [acc, setAcc] = useState<PaperSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [bal, setBal] = useState("100.000");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [rowBusy, setRowBusy] = useState("");
  const [rowErr, setRowErr] = useState("");

  // Kejadian otomatis (SL/TP/TP parsial/entry terisi atau batal) ditampilkan di atas halaman.
  const note = (j: PaperSummary) => {
    const lines = [...(j.triggered ?? []).map((o) => eventText(o)), ...(j.rejected ?? []).map((x) => `Order entry ${x.symbol} batal: ${x.note ?? "tidak bisa diisi"}`)];
    if (lines.length) setEvents((cur) => [...lines, ...cur].slice(0, 6));
  };

  const load = useCallback(async () => {
    const r = await fetch("/api/me/paper", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return setFailed(true);
    const j = (await r.json()) as PaperSummary;
    setAcc(j);
    note(j);
    setFailed(false);
  }, []);

  const act = async (key: string, url: string, method: string, body?: unknown, done?: (o?: PaperOrder) => string) => {
    setRowErr("");
    setRowBusy(key);
    const r = await fetch(url, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }).catch(() => null);
    setRowBusy("");
    const j = (await r?.json().catch(() => null)) as (PaperSummary & { order?: PaperOrder; detail?: string; errors?: Record<string, string> }) | null;
    if (!r?.ok || !j) return setRowErr(j?.errors ? Object.values(j.errors)[0]! : j?.detail ?? "Permintaan gagal. Coba lagi.");
    setAcc(j);
    note(j);
    if (done) {
      setMsg(done(j.order));
      window.setTimeout(() => setMsg(""), 3000);
    }
  };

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
    setEvents([]);
    setResetOpen(false);
    setMsg(`Akun simulasi direset ke ${usd(n)} USD virtual.`);
    window.setTimeout(() => setMsg(""), 3000);
  };

  return (
    <main className={siteHeader ? "ppf ppf-site" : "ppf"}>
      <style>{PAPER_CSS + CSS}</style>
      <header className="ppf-top">
        {!siteHeader && (
          <Link href="/" className="ppf-logo" aria-label="Beranda OceanBird">
            <span aria-hidden="true" />
          </Link>
        )}
        <h1>Portofolio simulasi</h1>
        <SimBadge small />
        <span className="ppf-sp" />
        <Link href="/market" className="ppf-back">
          Ke pasar
        </Link>
      </header>

      <p className="ppf-intro">Paper trading memakai uang virtual dalam USD dengan saldo awal maksimal 100.000, dengan pilihan leverage 1:1 sampai 1:2000, order entry (buy limit/stop), stop loss, take profit, dan TP parsial. Margin wajib = nilai posisi ÷ leverage; bila level margin di bawah 50%, posisi ditutup otomatis dan saldo tidak bisa negatif. Bukan uang sungguhan: tidak ada setoran, penarikan, atau koneksi ke broker. Order dijalankan pada harga terakhir data pasar OceanBird, dan semuanya tersimpan otomatis di akunmu.</p>

      {events.length > 0 && (
        <div className="ppf-events" role="status">
          {events.map((e, i) => (
            <p key={i}>{e} (simulasi)</p>
          ))}
          <button type="button" className="pp-link" onClick={() => setEvents([])}>
            Tutup
          </button>
        </div>
      )}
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
            <MarginSummary acc={acc} />
          </section>

          <section className="ppf-sec">
            <h2>Posisi terbuka</h2>
            {acc.positions.length ? (
              <div className="ppf-table" role="table" aria-label="Posisi terbuka">
                <div className="ppf-row head" role="row">
                  <span>Simbol</span>
                  <span>Jumlah</span>
                  <span>Rata-rata</span>
                  <span>Leverage · margin</span>
                  <span>Harga kini</span>
                  <span>SL · TP</span>
                  <span>P/L</span>
                  <span>Tutup</span>
                </div>
                {acc.positions.map((p) => (
                  <div key={p.symbol} className="ppf-row" role="row">
                    <span>
                      <Link href={`/market/${p.symbol}`} className="ppf-sym">
                        <b>{p.symbol}</b>
                      </Link>
                      <em>{p.name}</em>
                    </span>
                    <span>
                      {qtyFmt(p.quantity)}
                      <em>{usd(p.market_value)} USD</em>
                    </span>
                    <span>{pxFmt(p.avg_price)}</span>
                    <span>
                      {levLabel(p.leverage)}
                      <em>{usd(p.margin)}</em>
                    </span>
                    <span>{p.price === null ? "—" : pxFmt(p.price)}</span>
                    <span>
                      <i style={{ color: p.stop_loss !== null ? "#F23645" : undefined }}>SL {p.stop_loss !== null ? pxFmt(p.stop_loss) : "—"}</i>
                      <i style={{ color: p.take_profit !== null ? "#089981" : undefined }}>TP {p.take_profit !== null ? pxFmt(p.take_profit) : "—"}</i>
                      {p.tp_partial_price !== null && p.tp_partial_pct !== null && <em>TP parsial {usd(p.tp_partial_pct, 0)}% @ {pxFmt(p.tp_partial_price)}</em>}
                      <Link href={`/market/${p.symbol}`} className="ppf-mini">
                        Ubah
                      </Link>
                    </span>
                    <span style={{ color: tone(p.unrealized_pnl ?? 0) }}>
                      {p.unrealized_pnl === null ? "—" : signedUsd(p.unrealized_pnl)}
                      {p.unrealized_pct !== null && <em style={{ color: "inherit" }}>{(p.unrealized_pct > 0 ? "+" : "") + usd(p.unrealized_pct)}%</em>}
                    </span>
                    <span className="ppf-acts">
                      <button type="button" disabled={!!rowBusy} onClick={() => void act(`${p.symbol}50`, `/api/me/paper/positions/${encodeURIComponent(p.symbol)}/close`, "POST", { percent: 50 }, (o) => (o ? `Tutup 50% ${o.symbol}: P/L ${signedUsd(o.realized_pnl ?? 0)} USD` : "Posisi ditutup sebagian"))}>
                        {rowBusy === `${p.symbol}50` ? "…" : "50%"}
                      </button>
                      <button type="button" className="all" disabled={!!rowBusy} onClick={() => void act(`${p.symbol}100`, `/api/me/paper/positions/${encodeURIComponent(p.symbol)}/close`, "POST", { percent: 100 }, (o) => (o ? `Posisi ${o.symbol} ditutup: P/L ${signedUsd(o.realized_pnl ?? 0)} USD` : "Posisi ditutup"))}>
                        {rowBusy === `${p.symbol}100` ? "…" : "Semua"}
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="pp-muted">
                Belum ada posisi. Buka halaman salah satu aset di <Link href="/market">pasar</Link>, lalu pilih tab Paper trading di panel kanan.
              </p>
            )}
          </section>

          {rowErr && (
            <p className="pp-err" role="alert">
              {rowErr}
            </p>
          )}

          <section className="ppf-sec">
            <h2>Order entry menunggu</h2>
            {acc.pending.length ? (
              <div className="ppf-table pend" role="table" aria-label="Order entry menunggu">
                <div className="ppf-row head" role="row">
                  <span>Simbol</span>
                  <span>Jenis</span>
                  <span>Jumlah</span>
                  <span>Harga entry</span>
                  <span>SL · TP</span>
                  <span>Aksi</span>
                </div>
                {acc.pending.map((x) => (
                  <div key={x.id} className="ppf-row" role="row">
                    <span>
                      <Link href={`/market/${x.symbol}`} className="ppf-sym">
                        <b>{x.symbol}</b>
                      </Link>
                      <em>{when(x.created_at)}</em>
                    </span>
                    <span>
                      {kindLabel(x.kind)}
                      {x.leverage > 1 && <em>{levLabel(x.leverage)}</em>}
                    </span>
                    <span>{qtyFmt(x.quantity)}</span>
                    <span>{pxFmt(x.entry_price)}</span>
                    <span>
                      <i>SL {x.stop_loss !== null ? pxFmt(x.stop_loss) : "—"} · TP {x.take_profit !== null ? pxFmt(x.take_profit) : "—"}</i>
                      {x.tp_partial_price !== null && x.tp_partial_pct !== null && <em>TP parsial {usd(x.tp_partial_pct, 0)}% @ {pxFmt(x.tp_partial_price)}</em>}
                    </span>
                    <span className="ppf-acts">
                      <button type="button" disabled={!!rowBusy} onClick={() => void act(x.id, `/api/me/paper/pending/${x.id}`, "DELETE", undefined, () => `Order entry ${x.symbol} dibatalkan`)}>
                        {rowBusy === x.id ? "…" : "Batalkan"}
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="pp-muted">Tidak ada order entry yang menunggu. Pasang dari tab Paper trading di halaman aset dengan jenis order Entry.</p>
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
                    <span style={{ color: o.side === "buy" ? "#089981" : "#F23645", fontWeight: 600 }}>
                      {reasonLabel(o)}
                      {o.leverage > 1 && <em>{levLabel(o.leverage)}</em>}
                    </span>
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
.ppf-site { padding-top: 28px !important; }
.ppf { max-width: 1040px; margin: 0 auto; padding: 16px 20px 48px; color: #131722; font-family: Roboto, system-ui, sans-serif; }
.ppf a { color: inherit; }
.ppf button { font: inherit; background: none; border: 0; cursor: pointer; }
.ppf-top { display: flex; align-items: center; gap: 12px; padding-bottom: 14px; border-bottom: 1px solid #E0E3EB; }
.ppf-logo span { display: block; width: 23px; height: 30px; background: url(/logo.png) left center / auto 30px no-repeat; }
.ppf-top h1 { margin: 0; font-size: 20px; font-weight: 600; }
.ppf-sp { flex: 1; }
.ppf-back { font-size: 14px; color: #2962FF !important; text-decoration: none; }
.ppf-intro { margin: 14px 0 18px; font-size: 14px; line-height: 1.6; color: #50535E; max-width: 760px; }
.ppf-cards { display: flex; flex-direction: column; gap: 10px; }
.ppf-cards .pp-sum { grid-template-columns: repeat(6, minmax(0, 1fr)); padding: 14px; gap: 10px 14px; }
.ppf-cards .pp-sum b { font-size: 19px; }
.ppf-sec { margin-top: 26px; }
.ppf-sec h2 { margin: 0 0 10px; font-size: 17px; font-weight: 600; }
.ppf-table { border: 1px solid #E0E3EB; border-radius: 10px; overflow: hidden; }
.ppf-row { display: grid; grid-template-columns: 1.3fr 1fr 1fr 1fr 1fr 1.3fr 1fr 1.1fr; gap: 10px; align-items: center; padding: 10px 14px; border-top: 1px solid #F0F3FA; font-size: 13.5px; font-variant-numeric: tabular-nums; text-decoration: none; }
.ppf-table.orders .ppf-row { grid-template-columns: 1.5fr 1fr .8fr 1fr 1fr 1.2fr; }
.ppf-table.pend .ppf-row { grid-template-columns: 1.3fr 1fr 1fr 1fr 1.6fr .8fr; }
.ppf-row i { font-style: normal; font-size: 12.5px; }
.ppf-sym { text-decoration: none; }
.ppf-sym:hover b { color: #2962FF; }
.ppf-mini { font-size: 12px; color: #2962FF !important; text-decoration: none; }
.ppf-acts { flex-direction: row !important; gap: 6px; flex-wrap: wrap; }
.ppf-acts button { height: 28px; padding: 0 10px !important; border-radius: 6px; border: 1px solid #E0E3EB !important; font-size: 12.5px; color: #50535E; }
.ppf-acts button.all { border-color: #F23645 !important; color: #F23645; font-weight: 600; }
.ppf-acts button:disabled { opacity: .5; cursor: default; }
.ppf-events { margin: 0 0 14px; padding: 10px 14px; border-radius: 10px; background: #EEF3FF; color: #1E3A8A; font-size: 13.5px; display: flex; flex-direction: column; gap: 4px; }
.ppf-events p { margin: 0; }
.ppf-events .pp-link { align-self: flex-start; }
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
  .ppf-cards .pp-sum { grid-template-columns: 1fr 1fr; }
  .ppf-cards .pp-sum b { font-size: 16px; }
  .ppf-row, .ppf-table.orders .ppf-row, .ppf-table.pend .ppf-row { grid-template-columns: 1.3fr 1fr 1fr; }
  .ppf-table.orders .ppf-row > span:nth-child(3), .ppf-table.orders .ppf-row > span:nth-child(5) { display: none; }
  .ppf-table:not(.orders):not(.pend) .ppf-row > span:nth-child(n+2):nth-child(-n+6) { display: none; }
  .ppf-table.pend .ppf-row > span:nth-child(n+3):nth-child(-n+5) { display: none; }
}
`;
