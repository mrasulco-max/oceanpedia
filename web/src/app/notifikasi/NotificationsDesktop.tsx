"use client";

/**
 * Notifikasi versi desktop: kolom kiri berisi filter jenis (dengan jumlah), kolom kanan daftar notifikasi
 * yang dikelompokkan per hari. Klik baris menandai dibaca lalu membuka tautannya; ada tombol
 * "Tandai semua dibaca", saring "Belum dibaca", dan pembaruan otomatis tiap menit.
 * Ponsel tetap memakai papan aplikasi (app) yang sudah ada.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { UserNotification } from "@/lib/me";

type Kind = UserNotification["kind"];
const TABS: { key: "all" | Kind; label: string }[] = [
  { key: "all", label: "Semua" },
  { key: "breaking", label: "Breaking" },
  { key: "price_alert", label: "Price alert" },
  { key: "topic", label: "Topik" },
  { key: "account", label: "Akun" },
  { key: "billing", label: "Langganan" },
];
const KIND_LABEL: Record<Kind, string> = { breaking: "Breaking", price_alert: "Price alert", topic: "Topik", account: "Akun", reply: "Balasan", billing: "Langganan" };
const tabOf = (k: Kind): Kind => (k === "reply" ? "account" : k);

const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date(iso));
const clock = (iso: string) => new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).format(new Date(iso));
const longDay = (iso: string) => new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(iso));
function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}
const price = (p: number) => new Intl.NumberFormat("id-ID", { maximumFractionDigits: p < 10 ? 4 : p >= 1000 ? 0 : 2 }).format(p);

function KindIcon({ kind }: { kind: Kind }) {
  const paths: Record<Kind, string> = {
    breaking: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
    price_alert: "M3 17l6-6 4 4 8-8M15 7h6v6",
    topic: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
    account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0",
    reply: "M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z",
    billing: "M3 7h18v12H3zM3 11h18",
  };
  return (
    <span className={`nd-ic nd-ic-${tabOf(kind)}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={paths[kind] ?? paths.breaking} />
      </svg>
    </span>
  );
}

export default function NotificationsDesktop({ initial, counts: initialCounts, name }: { initial: UserNotification[]; counts: Record<string, number>; name: string }) {
  const [list, setList] = useState(initial);
  const [counts, setCounts] = useState(initialCounts);
  const [tab, setTab] = useState<"all" | Kind>("all");
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [msg, setMsg] = useState("");

  const refresh = useCallback(async () => {
    const r = await fetch("/api/me/notifications?limit=100", { cache: "no-store" }).catch(() => null);
    if (!r?.ok) return;
    const j = (await r.json()) as { data: UserNotification[]; counts: Record<string, number> };
    setList(j.data ?? []);
    setCounts(j.counts ?? {});
    setNow(Date.now());
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) void refresh();
      else setNow(Date.now());
    }, 60000);
    const vis = () => !document.hidden && void refresh();
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [refresh]);

  const unread = useMemo(() => list.filter((n) => !n.read_at).length, [list]);
  const shown = useMemo(() => list.filter((n) => (tab === "all" || tabOf(n.kind) === tab) && (!onlyUnread || !n.read_at)), [list, tab, onlyUnread]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const countOf = (k: "all" | Kind) => (k === "all" ? total || list.length : k === "account" ? (counts.account ?? 0) + (counts.reply ?? 0) : counts[k] ?? 0);
  const unreadOf = (k: "all" | Kind) => list.filter((n) => !n.read_at && (k === "all" || tabOf(n.kind) === k)).length;

  const markRead = (ids?: string[]) => {
    const at = new Date().toISOString();
    setList((l) => l.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: at } : n)));
    return fetch("/api/me/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ids ? { ids } : {}) }).catch(() => null);
  };

  const readAll = async () => {
    const r = await markRead();
    setMsg(r?.ok ? "Semua notifikasi ditandai sudah dibaca." : "Gagal menandai notifikasi. Coba lagi.");
    window.setTimeout(() => setMsg(""), 3000);
  };

  const today = dayKey(new Date(now).toISOString());
  const yest = dayKey(new Date(now - 86400000).toISOString());
  const groups: { label: string; items: UserNotification[] }[] = [];
  for (const n of shown) {
    const d = dayKey(n.created_at);
    const label = d === today ? "Hari ini" : d === yest ? "Kemarin" : longDay(n.created_at);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(n);
    else groups.push({ label, items: [n] });
  }

  return (
    <div className="nd">
      <style>{CSS}</style>
      <header className="nd-top">
        <div className="nd-wrap nd-topin">
          <Link href="/" className="nd-logo" aria-label="Beranda OceanBird">
            <span aria-hidden="true" />
            <b>OceanBird</b>
          </Link>
          <nav className="nd-nav" aria-label="Navigasi utama">
            <Link href="/">Berita</Link>
            <Link href="/market">Market</Link>
            <Link href="/watchlist">Watchlist</Link>
            <Link href="/alert">Price alert</Link>
            <Link href="/tersimpan">Tersimpan</Link>
          </nav>
          <span className="nd-sp" />
          <Link href="/akun" className="nd-me" title={name}>
            {name.slice(0, 1).toUpperCase()}
          </Link>
        </div>
      </header>

      <main className="nd-wrap nd-main">
        <aside className="nd-side" aria-label="Jenis notifikasi">
          <h1>Notifikasi</h1>
          <p className="nd-sub">{unread ? `${unread} belum dibaca` : "Semua sudah dibaca"}</p>
          <ul role="tablist" aria-orientation="vertical">
            {TABS.map((t) => (
              <li key={t.key}>
                <button type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? "on" : ""} onClick={() => setTab(t.key)}>
                  <span>{t.label}</span>
                  {unreadOf(t.key) > 0 && <i className="nd-dot" aria-label={`${unreadOf(t.key)} belum dibaca`} />}
                  <em>{countOf(t.key)}</em>
                </button>
              </li>
            ))}
          </ul>
          <div className="nd-card">
            <b>Atur notifikasi</b>
            <p>Pilih kabar yang ingin kamu terima: breaking news, price alert, dan topik yang kamu ikuti.</p>
            <Link href="/pengaturan">Pengaturan notifikasi</Link>
            <Link href="/alert">Buat price alert</Link>
          </div>
        </aside>

        <section className="nd-list" aria-label="Daftar notifikasi">
          <div className="nd-bar">
            <h2>{TABS.find((t) => t.key === tab)?.label}</h2>
            <label className="nd-toggle">
              <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} />
              <span>Hanya belum dibaca</span>
            </label>
            <span className="nd-sp" />
            <button type="button" className="nd-btn" onClick={() => void refresh()}>
              Muat ulang
            </button>
            <button type="button" className="nd-btn primary" disabled={!unread} onClick={() => void readAll()}>
              Tandai semua dibaca
            </button>
          </div>

          {!groups.length && (
            <div className="nd-empty">
              <b>{onlyUnread ? "Tidak ada notifikasi yang belum dibaca." : "Belum ada notifikasi di sini."}</b>
              <p>Ikuti topik atau buat price alert untuk mulai menerima kabar.</p>
              <Link href="/alert" className="nd-btn primary">
                Buat price alert
              </Link>
            </div>
          )}

          {groups.map((g) => (
            <div key={g.label} className="nd-group">
              <h3>{g.label}</h3>
              <ul>
                {g.items.map((n) => (
                  <li key={n.id}>
                    <a
                      href={n.link || "#"}
                      className={`nd-row${n.read_at ? "" : " unread"}`}
                      onClick={(e) => {
                        if (!n.read_at) void markRead([n.id]);
                        if (!n.link) e.preventDefault();
                      }}
                    >
                      <KindIcon kind={n.kind} />
                      <span className="nd-body">
                        <span className="nd-meta">
                          <span className={`nd-tag nd-tag-${tabOf(n.kind)}`}>{KIND_LABEL[n.kind] ?? "Info"}</span>
                          <time dateTime={n.created_at} title={`${longDay(n.created_at)}, ${clock(n.created_at)} WIB`}>
                            {ago(n.created_at, now)} · {clock(n.created_at)} WIB
                          </time>
                        </span>
                        <strong>{n.title}</strong>
                        {n.body && <span className="nd-text">{n.body}</span>}
                        {n.kind === "price_alert" && n.symbol && n.price != null && (
                          <span className="nd-px">
                            <b>{n.symbol}</b> {price(n.price)}
                            {n.change != null && <i className={n.change >= 0 ? "up" : "down"}>{`${n.change >= 0 ? "▲" : "▼"} ${Math.abs(n.change).toFixed(2).replace(".", ",")}%`}</i>}
                          </span>
                        )}
                      </span>
                      {!n.read_at && <i className="nd-unread" aria-label="Belum dibaca" />}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </main>
      {msg && (
        <div className="nd-toast" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}

const CSS = `
.nd { min-height: 100vh; background: #F6F8FC; color: #131722; font-family: Roboto, system-ui, sans-serif; }
.nd a { color: inherit; text-decoration: none; }
.nd button { font: inherit; cursor: pointer; }
.nd-wrap { max-width: 1180px; margin: 0 auto; padding: 0 24px; }
.nd-top { background: #FFFFFF; border-bottom: 1px solid #E3E8F0; position: sticky; top: 0; z-index: 5; }
.nd-topin { display: flex; align-items: center; gap: 28px; height: 64px; }
.nd-logo { display: flex; align-items: center; gap: 10px; }
.nd-logo span { display: block; width: 24px; height: 30px; background: url(/logo.png) left center / auto 30px no-repeat; }
.nd-logo b { font-size: 18px; font-weight: 700; letter-spacing: -.01em; }
.nd-nav { display: flex; gap: 22px; font-size: 14px; color: #50535E; }
.nd-nav a:hover { color: #2F74EB; }
.nd-sp { flex: 1; }
.nd-me { width: 34px; height: 34px; border-radius: 50%; background: #2F74EB; color: #FFFFFF !important; display: grid; place-items: center; font-weight: 600; font-size: 14px; }
.nd-main { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 28px; padding-top: 28px; padding-bottom: 56px; align-items: start; }
.nd-side { position: sticky; top: 92px; }
.nd-side h1 { margin: 0; font-size: 26px; font-weight: 700; }
.nd-sub { margin: 4px 0 16px; font-size: 14px; color: #5F6B7D; }
.nd-side ul { list-style: none; margin: 0; padding: 6px; background: #FFFFFF; border: 1px solid #E3E8F0; border-radius: 14px; }
.nd-side li button { width: 100%; display: flex; align-items: center; gap: 8px; padding: 10px 12px; border: 0; background: none; border-radius: 10px; font-size: 14px; color: #131722; text-align: left; }
.nd-side li button span { flex: 1; }
.nd-side li button em { font-style: normal; font-size: 12px; color: #5F6B7D; background: #F0F3FA; padding: 2px 8px; border-radius: 999px; font-variant-numeric: tabular-nums; }
.nd-side li button:hover { background: #F4F8FF; }
.nd-side li button.on { background: #E8F0FE; color: #1E4FBF; font-weight: 600; }
.nd-side li button.on em { background: #FFFFFF; color: #1E4FBF; }
.nd-dot { width: 8px; height: 8px; border-radius: 50%; background: #E5484D; }
.nd-card { margin-top: 16px; padding: 16px; background: #FFFFFF; border: 1px solid #E3E8F0; border-radius: 14px; display: flex; flex-direction: column; gap: 8px; }
.nd-card b { font-size: 15px; }
.nd-card p { margin: 0 0 4px; font-size: 13px; line-height: 1.5; color: #5F6B7D; }
.nd-card a { font-size: 13.5px; color: #2F74EB !important; font-weight: 500; }
.nd-list { background: #FFFFFF; border: 1px solid #E3E8F0; border-radius: 16px; overflow: hidden; }
.nd-bar { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid #E3E8F0; }
.nd-bar h2 { margin: 0; font-size: 18px; font-weight: 600; }
.nd-toggle { display: flex; align-items: center; gap: 6px; font-size: 13.5px; color: #50535E; cursor: pointer; margin-left: 8px; }
.nd-btn { height: 36px; padding: 0 14px; border-radius: 10px; border: 1px solid #D5DCE8; background: #FFFFFF; font-size: 13.5px; font-weight: 500; color: #131722; display: inline-flex; align-items: center; }
.nd-btn:hover { background: #F4F8FF; }
.nd-btn.primary { background: #2F74EB; border-color: #2F74EB; color: #FFFFFF !important; }
.nd-btn.primary:hover { background: #2563D9; }
.nd-btn:disabled { opacity: .5; cursor: default; }
.nd-group h3 { margin: 0; padding: 14px 20px 8px; font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #5F6B7D; background: #FAFBFE; border-bottom: 1px solid #F0F3FA; }
.nd-group ul { list-style: none; margin: 0; padding: 0; }
.nd-row { display: flex; gap: 14px; align-items: flex-start; padding: 16px 20px; border-bottom: 1px solid #F0F3FA; position: relative; }
.nd-row:hover { background: #F8FAFF; }
.nd-row.unread { background: #F4F8FF; }
.nd-row.unread:hover { background: #EDF3FF; }
.nd-ic { flex: none; width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: #E8F0FE; color: #2F74EB; }
.nd-ic-breaking { background: #FDE2E2; color: #C2262E; }
.nd-ic-price_alert { background: #DCF5E4; color: #166534; }
.nd-ic-topic { background: #EDE9FE; color: #5B21B6; }
.nd-ic-billing { background: #FEF3C7; color: #854D0E; }
.nd-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.nd-meta { display: flex; align-items: center; gap: 10px; font-size: 12px; color: #7A8699; }
.nd-tag { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #E8F0FE; color: #1E4FBF; }
.nd-tag-breaking { background: #FDE2E2; color: #991B1B; }
.nd-tag-price_alert { background: #DCF5E4; color: #166534; }
.nd-tag-topic { background: #EDE9FE; color: #5B21B6; }
.nd-tag-billing { background: #FEF3C7; color: #854D0E; }
.nd-body strong { font-size: 15px; line-height: 1.45; font-weight: 500; }
.nd-row.unread .nd-body strong { font-weight: 600; }
.nd-text { font-size: 13.5px; line-height: 1.5; color: #50535E; }
.nd-px { align-self: flex-start; display: inline-flex; gap: 8px; align-items: center; margin-top: 4px; padding: 5px 10px; border-radius: 10px; background: #F6F8FC; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.nd-px i { font-style: normal; font-weight: 600; }
.nd-px i.up { color: #166534; }
.nd-px i.down { color: #991B1B; }
.nd-unread { flex: none; width: 9px; height: 9px; border-radius: 50%; background: #2F74EB; margin-top: 8px; }
.nd-empty { padding: 56px 24px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 8px; }
.nd-empty b { font-size: 16px; }
.nd-empty p { margin: 0 0 8px; font-size: 14px; color: #5F6B7D; }
.nd-toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #131722; color: #FFFFFF; font-size: 13.5px; padding: 10px 16px; border-radius: 8px; }
@media (max-width: 960px) {
  .nd-main { grid-template-columns: 1fr; }
  .nd-side { position: static; }
  .nd-nav { display: none; }
}
`;
