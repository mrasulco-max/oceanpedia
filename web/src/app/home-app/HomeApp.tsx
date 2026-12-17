/**
 * Beranda ponsel (mode app) — tata letak layar "12 Beranda" di OceanPedia App Prototype:
 * sapaan + Cari/Notifikasi/Profil, kanal bulat, Breaking News, Market Hari Ini, Berita Hari Ini,
 * Agenda Ekonomi, Penggerak Pasar, Lagi Trading, Info Saham, Berita Crypto, Ocean Short,
 * Analisis Pilihan, Berita Terbaru. Tanpa slot iklan dan tanpa kartu promo Plus (aturan prototype).
 * Navigasi bawah memakai navigasi aplikasi bersama (sama dengan halaman app lain).
 */
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import Uicon from "@/lib/Uicon";
import StockNews from "./StockNews";
import type { Card, HomeAppData, Tick } from "./data";

const INK = "#0B0B0F";
const MUTED = "#6B7280";
const BLUE = "#2A6AE0";
const LINE = "#ECEEF2";
const SOFT = "#F5F7FA";
const UP = "#098551";
const DOWN = "#D92D20";

const CSS = `
.ha-frame{background:#EEF2F8;min-height:100vh;min-height:100dvh}
.ha{font-family:'Roboto',system-ui,sans-serif;background:#FFFFFF;color:${INK};min-height:100vh;min-height:100dvh;max-width:440px;margin:0 auto;overflow-x:hidden}
@media (min-width:600px){.ha{box-shadow:0 0 0 1px #E3EAF4,0 24px 60px rgba(11,11,15,.12)}}
.ha-nav{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:440px;z-index:30}
.ha a{color:inherit;text-decoration:none}
.ha h2{margin:0;font-size:20px;font-weight:800;color:${INK}}
.ha-x{scrollbar-width:none;-webkit-overflow-scrolling:touch}
.ha-x::-webkit-scrollbar{display:none}
.ha-clamp2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ha-clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.ha-plus{margin-left:2px;font-size:10px;font-weight:800;color:${INK};background:#FFD43B;padding:2px 6px;border-radius:6px}
.ha-dark{background:linear-gradient(125deg,#000000 0%,#0B0B12 30%,#1A1C26 50%,#07070B 70%,#000000 100%);background-size:300% 300%;animation:haShift 14s ease-in-out infinite}
.ha-orb{position:absolute;border-radius:50%;filter:blur(48px);pointer-events:none}
.ha-orb.o1{width:220px;height:220px;left:-60px;top:-50px;background:radial-gradient(circle,rgba(70,78,110,.55),transparent 70%);animation:haF1 12s ease-in-out infinite}
.ha-orb.o2{width:260px;height:260px;right:-90px;top:10px;background:radial-gradient(circle,rgba(42,106,224,.22),transparent 70%);animation:haF2 16s ease-in-out infinite}
.ha-sheen{position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.06) 50%,transparent 65%);background-size:250% 100%;animation:haSheen 7s ease-in-out infinite;pointer-events:none}
@keyframes haShift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}
@keyframes haF1{0%,100%{transform:translate(0,0)}50%{transform:translate(60px,30px)}}
@keyframes haF2{0%,100%{transform:translate(0,0)}50%{transform:translate(-50px,40px)}}
@keyframes haSheen{0%{background-position:150% 0}60%,100%{background-position:-50% 0}}
@media (prefers-reduced-motion:reduce){.ha-dark,.ha-orb,.ha-sheen{animation:none}}
html[data-motion="reduce"] .ha-dark,html[data-motion="reduce"] .ha-orb,html[data-motion="reduce"] .ha-sheen{animation:none}
`;

const row: CSSProperties = { display: "flex", gap: 14, overflowX: "auto", padding: "0 20px" };

function Head({ title, sub, href, more, dark }: { title: string; sub?: string; href?: string; more?: string; dark?: boolean }) {
  return (
    <div style={{ margin: "0 20px", display: "flex", justifyContent: "space-between", alignItems: "center", position: "relative" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <h2 style={dark ? { color: "#FFFFFF" } : undefined}>{title}</h2>
        {sub && <span style={{ fontSize: 13, color: dark ? "rgba(255,255,255,.6)" : MUTED }}>{sub}</span>}
      </div>
      {href && more ? (
        <Link href={href} style={{ fontSize: 14, fontWeight: 600, color: dark ? "#8FB4FF" : BLUE, padding: "10px 0", flexShrink: 0 }}>
          {more}
        </Link>
      ) : (
        <span style={{ height: 40 }} />
      )}
    </div>
  );
}

function Brand({ when, cat }: { when: string; cat?: string }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: MUTED }}>
      <span style={{ width: 22, height: 22, borderRadius: 11, background: "#EAF1FE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <img src="/img/home/mark-blue.png" alt="" width={12} height={14} style={{ width: 12, height: 14, objectFit: "contain" }} />
      </span>
      {cat ? <span style={{ color: BLUE, fontWeight: 600 }}>{cat}</span> : <span style={{ fontWeight: 600, color: INK }}>OceanPedia</span>}
      <span aria-hidden="true">•</span>
      <span>{when}</span>
    </span>
  );
}

function Pct({ t, size = 12 }: { t: Tick; size?: number }) {
  return <span style={{ fontSize: size, fontWeight: 800, color: t.pct >= 0 ? UP : DOWN }}>{t.pctText}</span>;
}

function Cover({ src, style }: { src: string | null; style: CSSProperties }) {
  return src ? <img src={src} alt="" loading="lazy" decoding="async" style={{ objectFit: "cover", background: SOFT, ...style }} /> : <span aria-hidden="true" style={{ display: "block", background: "linear-gradient(160deg,#E9EEF6,#D5DEEA)", ...style }} />;
}

function Section({ show, children }: { show: boolean; children: ReactNode }) {
  return show ? <>{children}</> : null;
}

const mkt = (sym: string) => `/market/${encodeURIComponent(sym)}`;
const art = (c: Card) => `/berita/${c.slug}`;

export default function HomeApp({ d, navHtml }: { d: HomeAppData; navHtml: string }) {
  const [hero, ...todayRest] = d.today;
  return (
    <div className="ha-frame">
    <div className="ha">
      {/* Roboto variabel (400–900) agar ketebalan 800 judul prototype tampil sesuai desain. */}
      {/* eslint-disable-next-line @next/next/no-css-tags, @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400..900&display=swap" precedence="default" />
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <main style={{ display: "flex", flexDirection: "column", gap: 22, padding: "calc(16px + env(safe-area-inset-top)) 0 calc(112px + env(safe-area-inset-bottom))" }}>
        {/* Sapaan + tombol cepat */}
        <header style={{ padding: "0 20px", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.greeting}</h1>
            <span style={{ fontSize: 14, color: MUTED }}>Berita market harianmu</span>
          </div>
          <Link href="/cari" aria-label="Cari" style={{ width: 46, height: 46, borderRadius: 23, border: `1.5px solid ${LINE}`, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", flexShrink: 0 }}>
            <Uicon name="search" size={20} />
          </Link>
          <Link href="/notifikasi" aria-label={d.unread ? `Notifikasi, ${d.unread} baru` : "Notifikasi"} style={{ width: 46, height: 46, borderRadius: 23, border: `1.5px solid ${LINE}`, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", boxSizing: "border-box", flexShrink: 0 }}>
            <Uicon name="bell" size={20} />
            {d.unread > 0 && <span style={{ position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, background: DOWN, border: "2px solid #FFFFFF" }} />}
          </Link>
          {d.initials ? (
            <Link href="/akun" aria-label="Profil" style={{ width: 46, height: 46, borderRadius: 23, background: BLUE, color: "#FFFFFF", fontSize: 15, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              {d.initials}
            </Link>
          ) : (
            <Link href="/masuk" aria-label="Masuk" style={{ width: 46, height: 46, borderRadius: 23, background: BLUE, color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Uicon name="user" size={20} />
            </Link>
          )}
        </header>

        {/* Kanal */}
        <nav aria-label="Kanal" className="ha-x" style={row}>
          {d.channels.map((c) => (
            <Link key={c.label} href={c.href} style={{ flexShrink: 0, width: 72, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <span style={{ width: 72, height: 72, borderRadius: 36, border: "2.5px solid #4285F4", padding: 3, boxSizing: "border-box", display: "flex" }}>
                <span style={{ width: "100%", height: "100%", borderRadius: "50%", overflow: "hidden", background: c.kind === "mark" ? BLUE : c.kind === "art" ? SOFT : "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <img src={c.img} alt="" style={c.kind === "mark" ? { width: 24, height: 32, objectFit: "contain" } : c.kind === "art" ? { width: "86%", height: "86%", objectFit: "contain" } : { width: "100%", height: "100%", objectFit: "cover" }} />
                </span>
              </span>
              <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{c.label}</span>
            </Link>
          ))}
        </nav>

        {/* Breaking News */}
        <Section show={d.breaking.length > 0}>
          <Head title="Breaking News" />
          <div className="ha-x" style={row}>
            {d.breaking.map((c, i) => (
              <Link key={c.slug} href={art(c)} style={{ flexShrink: 0, width: 300, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ height: 186, borderRadius: 24, overflow: "hidden", position: "relative" }}>
                  {c.img ? <img src={c.img} alt="" {...(i === 0 ? { fetchPriority: "high" as const } : { loading: "lazy" as const })} decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", background: SOFT }} /> : <Cover src={null} style={{ width: "100%", height: "100%" }} />}
                  <span style={{ position: "absolute", top: 14, left: 14, fontSize: 11, fontWeight: 800, letterSpacing: 1, color: "#FFFFFF", background: c.breaking ? DOWN : INK, padding: "5px 9px", borderRadius: 8 }}>{c.breaking ? "BREAKING" : "TERKINI"}</span>
                  <span style={{ position: "absolute", top: 14, right: 14, fontSize: 12, fontWeight: 700, color: INK, background: "#FFFFFF", padding: "5px 10px", borderRadius: 999 }}>{c.cat}</span>
                </div>
                <span className="ha-clamp3" style={{ fontSize: 17, lineHeight: "24px", fontWeight: 800 }}>{c.title}</span>
                <Brand when={c.ago} />
              </Link>
            ))}
          </div>
        </Section>

        {/* Market Hari Ini */}
        <Section show={d.market.length > 0}>
          <Head title="Market Hari Ini" href="/market" more="Lihat semua" />
          <div className="ha-x" style={{ ...row, gap: 10 }}>
            {d.market.map((t) => (
              <Link key={t.sym} href={mkt(t.sym)} style={{ flexShrink: 0, width: 136, borderRadius: 20, background: SOFT, padding: 14, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <img src={t.icon} alt="" width={24} height={24} style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0 }} />
                  <span style={{ fontSize: 12, fontWeight: 700, color: MUTED, whiteSpace: "nowrap" }}>{t.label}</span>
                </span>
                <span style={{ fontSize: 17, fontWeight: 800, whiteSpace: "nowrap" }}>{t.price}</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: t.pct >= 0 ? UP : DOWN }}>
                  {t.pct >= 0 ? "▲" : "▼"} {t.pctText.replace(/^[+−]/, "")}
                </span>
              </Link>
            ))}
          </div>
        </Section>

        {/* Berita Hari Ini */}
        <Section show={!!hero}>
          <Head title="Berita Hari Ini" sub={d.todayLabel} />
          <div style={{ padding: "0 20px", display: "flex", flexDirection: "column", gap: 14 }}>
            {hero && (
              <Link href={art(hero)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ height: 200, borderRadius: 24, overflow: "hidden", position: "relative" }}>
                  <Cover src={hero.img} style={{ width: "100%", height: "100%" }} />
                  <span style={{ position: "absolute", left: 14, top: 14, fontSize: 11, fontWeight: 800, letterSpacing: 1, color: INK, background: "#FFFFFF", padding: "5px 9px", borderRadius: 8 }}>SOROTAN</span>
                </div>
                <span style={{ fontSize: 19, lineHeight: "26px", fontWeight: 800 }}>{hero.title}</span>
                <Brand when={hero.ago} cat={hero.cat} />
              </Link>
            )}
            {todayRest.length > 0 && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {todayRest.map((c) => (
                  <Link key={c.slug} href={art(c)} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                    <Cover src={c.thumb} style={{ width: "100%", aspectRatio: "4 / 3", borderRadius: 18 }} />
                    <span className="ha-clamp3" style={{ fontSize: 14, lineHeight: "20px", fontWeight: 700 }}>{c.title}</span>
                    <span style={{ fontSize: 12, color: MUTED }}>
                      {c.cat} · {c.ago}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </Section>

        {/* Agenda Ekonomi */}
        <Head title="Agenda Ekonomi" sub={d.agendaSub} href="/kalender" more="Kalender" />
        <div style={{ margin: "0 20px", border: `1.5px solid ${LINE}`, borderRadius: 22, padding: "2px 16px", display: "flex", flexDirection: "column" }}>
          {d.agenda.length === 0 && <span style={{ padding: "14px 0", fontSize: 14, color: MUTED }}>Belum ada jadwal rilis data dalam 7 hari ke depan.</span>}
          {d.agenda.map((e, i) => (
            <Link key={`${e.time}-${e.title}-${i}`} href={e.href} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: i === d.agenda.length - 1 ? "none" : `1px solid ${LINE}` }}>
              <span style={{ width: 52, fontSize: 14, fontWeight: 800, flexShrink: 0 }}>{e.time}</span>
              <span style={{ width: 36, height: 36, borderRadius: 18, background: e.curBg, color: "#FFFFFF", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{e.cur}</span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                <span className="ha-clamp2" style={{ fontSize: 14, fontWeight: 700 }}>{e.title}</span>
                {e.sub && <span style={{ fontSize: 12, color: MUTED }}>{e.sub}</span>}
              </span>
              <span style={{ display: "flex", gap: 3, flexShrink: 0 }} aria-label={`Dampak ${e.impact === 3 ? "tinggi" : e.impact === 2 ? "sedang" : "rendah"}`}>
                {[1, 2, 3].map((k) => (
                  <span key={k} style={{ width: 5, height: 14, borderRadius: 2, background: k <= e.impact ? (e.impact === 3 ? DOWN : e.impact === 2 ? "#F59E0B" : "#9AA1AD") : LINE }} />
                ))}
              </span>
            </Link>
          ))}
        </div>

        {/* Penggerak Pasar */}
        <Section show={d.gainers.length + d.losers.length > 0}>
          <Head title="Penggerak Pasar" href="/screener" more="Market" />
          <div style={{ margin: "0 20px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              { label: "▲ NAIK", c: UP, list: d.gainers },
              { label: "▼ TURUN", c: DOWN, list: d.losers },
            ].map((g) => (
              <div key={g.label} style={{ borderRadius: 20, background: SOFT, padding: "12px 12px 6px", display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: g.c, letterSpacing: ".5px" }}>{g.label}</span>
                {g.list.length === 0 && <span style={{ padding: "8px 0", fontSize: 12, color: MUTED }}>Belum ada</span>}
                {g.list.map((t) => (
                  <Link key={t.sym} href={mkt(t.sym)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
                    <img src={t.icon} alt="" width={32} height={32} style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <span style={{ fontSize: 13, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.label}</span>
                      <span style={{ fontSize: 11, color: MUTED, whiteSpace: "nowrap" }}>{t.price}</span>
                    </span>
                    <Pct t={t} />
                  </Link>
                ))}
              </div>
            ))}
          </div>
        </Section>

        {/* Lagi Trading: kolom berisi 3 aset, digeser ke samping */}
        <Section show={d.trading.length > 0}>
          <Head title="Lagi Trading" sub="Aset paling ramai diperdagangkan hari ini" href="/market" more="Market" />
          <div className="ha-x" style={{ display: "flex", gap: 12, overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain", scrollSnapType: "x mandatory", scrollPadding: "0 20px", padding: "0 20px" }}>
            {[0, 3, 6]
              .map((s) => d.trading.slice(s, s + 3))
              .filter((col) => col.length)
              .map((col, ci) => (
                <div key={ci} style={{ flex: "0 0 300px", scrollSnapAlign: "start", border: `1.5px solid ${LINE}`, borderRadius: 22, padding: "4px 14px", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
                  {col.map((t, i) => (
                    <Link key={t.sym} href={mkt(t.sym)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderBottom: `1px solid ${i === col.length - 1 ? "transparent" : LINE}` }}>
                      <span style={{ width: 16, fontSize: 13, fontWeight: 800, color: "#9AA1AD", flexShrink: 0 }}>{ci * 3 + i + 1}</span>
                      <img src={t.icon} alt="" width={36} height={36} style={{ width: 36, height: 36, borderRadius: 18, flexShrink: 0 }} />
                      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                        <span style={{ fontSize: 14, fontWeight: 800 }}>{t.label}</span>
                        <span style={{ fontSize: 11, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.vol}</span>
                      </span>
                      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                        <span style={{ fontSize: 14, fontWeight: 800, whiteSpace: "nowrap" }}>{t.price}</span>
                        <span style={{ fontSize: 11, fontWeight: 800, color: t.pct >= 0 ? UP : DOWN, background: t.pct >= 0 ? "#E6F4EC" : "#FDECEA", padding: "2px 6px", borderRadius: 6 }}>{t.pctText}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              ))}
            <span aria-hidden="true" style={{ flex: "0 0 8px" }} />
          </div>
        </Section>

        {/* Info Saham */}
        <Section show={d.stockAll.length + d.stockTabs.length > 0}>
          <Head title="Info Saham" sub="Kabar terbaru dari saham AS" href="/kategori/saham" more="Lihat semua" />
          <StockNews all={d.stockAll} tabs={d.stockTabs} />
        </Section>

        {/* Berita Crypto: latar hitam bergradasi selebar layar */}
        <Section show={d.crypto.news.length + d.crypto.coins.length > 0}>
          <section className="ha-dark" aria-label="Berita Crypto" style={{ position: "relative", overflow: "hidden", padding: "22px 0 12px", color: "#FFFFFF", display: "flex", flexDirection: "column", gap: 8 }}>
            <span className="ha-orb o1" />
            <span className="ha-orb o2" />
            <span className="ha-sheen" />
            <div style={{ marginBottom: 6 }}>
              <Head title="Berita Crypto" sub="Pergerakan dan kabar aset kripto" href="/kategori/crypto" more="Lihat semua" dark />
            </div>
            {d.crypto.coins.length > 0 && (
              <div className="ha-x" style={{ position: "relative", display: "flex", gap: 8, overflowX: "auto", padding: "0 20px 6px" }}>
                {d.crypto.coins.map((t) => (
                  <Link key={t.sym} href={mkt(t.sym)} style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8, padding: "8px 12px 8px 8px", borderRadius: 16, background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.10)" }}>
                    <img src={t.icon} alt="" width={28} height={28} style={{ width: 28, height: 28, borderRadius: 14 }} />
                    <span style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: "#FFFFFF" }}>{t.short}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: t.pct >= 0 ? "#4ADE80" : "#F87171" }}>{t.pctText}</span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
            <div style={{ position: "relative", display: "flex", flexDirection: "column", padding: "0 20px" }}>
              {d.crypto.news.map((c, i) => (
                <Link key={c.slug} href={art(c)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 0", borderBottom: i === d.crypto.news.length - 1 ? "none" : "1px solid rgba(255,255,255,.10)" }}>
                  {c.thumb ? (
                    <img src={c.thumb} alt="" loading="lazy" decoding="async" style={{ width: 72, height: 72, borderRadius: 14, objectFit: "cover", flexShrink: 0, background: "rgba(255,255,255,.08)" }} />
                  ) : (
                    <span aria-hidden="true" style={{ width: 72, height: 72, borderRadius: 14, flexShrink: 0, background: "rgba(255,255,255,.08)" }} />
                  )}
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                    <span className="ha-clamp3" style={{ fontSize: 14, lineHeight: "20px", fontWeight: 700, color: "#FFFFFF" }}>{c.title}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "rgba(255,255,255,.6)" }}>
                      {c.coinIcon && <img src={c.coinIcon} alt="" width={16} height={16} style={{ width: 16, height: 16, borderRadius: 8 }} />}
                      {c.coin ?? c.cat} · {c.ago}
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </Section>

        {/* Ocean Short */}
        <Section show={d.shorts.length > 0}>
          <Head title="Ocean Short" sub="Berita dalam 60 detik" href="/short" more="Tonton" />
          <div className="ha-x" style={{ ...row, gap: 10 }}>
            {d.shorts.map((s) => (
              <Link key={s.id} href={`/short?v=${encodeURIComponent(s.id)}`} aria-label={s.title} style={{ flexShrink: 0, width: 132, height: 228, borderRadius: 20, overflow: "hidden", position: "relative", color: "#FFFFFF", background: "linear-gradient(160deg,#1E293B,#0B0B0F)" }}>
                {s.poster ? (
                  <img src={s.poster} alt="" loading="lazy" decoding="async" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                ) : s.video ? (
                  <video src={s.video} muted playsInline preload="metadata" aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
                ) : null}
                <span style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,rgba(0,0,0,0) 40%,rgba(0,0,0,.75) 100%)" }} />
                {s.dur && <span style={{ position: "absolute", top: 10, right: 10, fontSize: 11, fontWeight: 700, background: "rgba(0,0,0,.5)", padding: "3px 7px", borderRadius: 8 }}>{s.dur}</span>}
                <span className="ha-clamp3" style={{ position: "absolute", left: 10, right: 10, bottom: 12, fontSize: 13, lineHeight: "18px", fontWeight: 800 }}>{s.title}</span>
              </Link>
            ))}
          </div>
        </Section>

        {/* Analisis Pilihan */}
        <Section show={d.analysis.length > 0}>
          <Head title="Analisis Pilihan" sub="Dari tim riset OceanPedia" href="/kategori/analisis" more="Lihat semua" />
          <div className="ha-x" style={{ ...row, gap: 12 }}>
            {d.analysis.map((c) => (
              <Link key={c.slug} href={art(c)} style={{ flexShrink: 0, width: 240, border: `1.5px solid ${LINE}`, borderRadius: 22, overflow: "hidden", display: "flex", flexDirection: "column" }}>
                <Cover src={c.img} style={{ width: "100%", height: 130 }} />
                <span style={{ padding: "12px 14px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: BLUE, background: "#EAF1FE", padding: "3px 8px", borderRadius: 8 }}>{c.cat}</span>
                    {c.plus && <span className="ha-plus">PLUS</span>}
                  </span>
                  <span className="ha-clamp3" style={{ fontSize: 15, lineHeight: "21px", fontWeight: 800 }}>{c.title}</span>
                </span>
              </Link>
            ))}
          </div>
        </Section>

        {/* Berita Terbaru */}
        <Section show={d.latest.length > 0}>
          <Head title="Berita Terbaru" />
          <div style={{ padding: "0 20px", display: "flex", flexDirection: "column" }}>
            {d.latest.map((c) => (
              <Link key={c.slug} href={art(c)} style={{ display: "flex", gap: 14, padding: "12px 0", alignItems: "center" }}>
                <Cover src={c.thumb} style={{ width: 104, height: 104, borderRadius: 18, flexShrink: 0 }} />
                <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
                  <span style={{ fontSize: 12 }}>
                    <Brand when={c.ago} />
                  </span>
                  <span className="ha-clamp3" style={{ fontSize: 15, lineHeight: "21px", fontWeight: 700, color: INK }}>{c.title}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: MUTED }}>
                    <span style={{ color: BLUE, fontWeight: 600, textDecoration: "underline", textUnderlineOffset: 3 }}>{c.cat}</span>
                    <span aria-hidden="true">•</span>
                    <span>{c.read}</span>
                    {c.plus && <span className="ha-plus">PLUS</span>}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </Section>
      </main>
      {/* Navigasi bawah aplikasi (bersama semua halaman app) */}
      <div className="ha-nav" dangerouslySetInnerHTML={{ __html: navHtml }} />
    </div>
    </div>
  );
}
