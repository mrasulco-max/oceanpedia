/**
 * Dashboard redaksi (/admin) — tata letak modern: sidebar kiri, kartu ringkasan, donat komposisi pembaca,
 * alur konten, tabel antrian review, gauge kuota data pasar, dan peta aktivitas 30 hari.
 * Ponsel: sidebar menjadi laci (tombol menu), kartu bertumpuk, kartu angka bisa digeser, tabel menjadi daftar kartu.
 * Semua angka dari API (/v1/admin/dashboard dan /v1/admin/reports bila punya izin revenue.read).
 */
import Link from "next/link";
import type { SessionUser } from "@/lib/session";
import type { DashStats, ReviewItem, ReportState } from "@/dc/newsroom-bind";
import LogoutButton from "./LogoutButton";

type Props = {
  me: SessionUser;
  stats: DashStats | null;
  review: ReviewItem[];
  quota: number;
  reports: ReportState | null;
  denied?: boolean;
};

const BLUE = "#2F74EB";
const nf = new Intl.NumberFormat("id-ID");
const num = (n: number) => nf.format(Math.round(n || 0));
const compact = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1).replace(".", ",")} M` : n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(".", ",")} jt` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(".", ",")} rb` : num(n);
const pct = (n: number, d = 1) => `${n.toFixed(d).replace(".", ",")}%`;
const initials = (s: string) =>
  s
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "OB";
function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return "baru saja";
  if (m < 60) return `${m} mnt lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}
const has = (me: SessionUser, p: string | string[]) => (Array.isArray(p) ? p : [p]).some((x) => me.permissions?.includes(x));

const I = {
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  doc: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M9 11h6M9 14.5h6M9 8h3"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  chart: '<path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c.8-3.5 3.2-5.5 6-5.5s5.2 2 6 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.6.8 2.6 2.6 3 5.2"/>',
  ad: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 15l2.5-6 2.5 6M7.8 13h3.4M15 9v6h1a2.5 2.5 0 0 0 0-5h-1"/>',
  report: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  chat: '<path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4 3v-3h0.5A2.5 2.5 0 0 1 4 14.5z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.8 9.5a2.3 2.3 0 0 1 4.4.9c0 1.6-2.2 2-2.2 3.4M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  dots: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  arrow: '<path d="M9 6l6 6-6 6"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  logo: '<path d="M3 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2"/><path d="M3 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 3 2"/><path d="M8 11c0-3.5 2.5-6 6-6 1.7 0 3 .5 4 1.5-2 .2-3.5 1.6-3.8 3.5"/>',
};
function Ic({ d, size = 20, sw = 1.8 }: { d: string; size?: number; sw?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />;
}

function Delta({ v, label }: { v: string; label: string }) {
  const neg = v.startsWith("-");
  return (
    <span className="ad-delta">
      <span className={`ad-chip ${neg ? "neg" : "pos"}`}>{v}</span>
      <span>{label}</span>
    </span>
  );
}

function StatCard({ title, value, delta, sub, href }: { title: string; value: string; delta: string; sub: string; href: string }) {
  return (
    <section className="ad-stat">
      <header className="ad-stat-h">
        <span className="ad-dot" />
        <span>{title}</span>
        <Link href={href} aria-label={`Buka ${title}`} className="ad-kebab">
          <Ic d={I.arrow} size={16} />
        </Link>
      </header>
      <div className="ad-stat-b">
        <strong>{value}</strong>
        <Delta v={delta} label={sub} />
      </div>
    </section>
  );
}

/** Donat komposisi (segmen biru bertingkat). */
function Donut({ parts, center, label }: { parts: { name: string; value: number; color: string }[]; center: string; label: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const R = 70;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="ad-donut">
      <svg viewBox="0 0 180 180" width="100%" height="100%" role="img" aria-label={label}>
        <circle cx="90" cy="90" r={R} fill="none" stroke="#EEF2F7" strokeWidth="22" />
        {parts.map((p) => {
          const len = (p.value / total) * C;
          const el = <circle key={p.name} cx="90" cy="90" r={R} fill="none" stroke={p.color} strokeWidth="22" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 90 90)" />;
          off += len;
          return el;
        })}
      </svg>
      <div className="ad-donut-c">
        <span>{label}</span>
        <strong>{center}</strong>
      </div>
    </div>
  );
}

/** Gauge melingkar 270° dari garis-garis tipis (aktif = biru). */
function Gauge({ value }: { value: number }) {
  const n = 54;
  const on = Math.round((Math.min(100, Math.max(0, value)) / 100) * n);
  const ticks = [];
  for (let i = 0; i < n; i++) {
    const a = ((-225 + (270 * i) / (n - 1)) * Math.PI) / 180;
    const r1 = 74;
    const r2 = i % 3 === 0 ? 96 : 92;
    ticks.push(<line key={i} x1={100 + r1 * Math.cos(a)} y1={100 + r1 * Math.sin(a)} x2={100 + r2 * Math.cos(a)} y2={100 + r2 * Math.sin(a)} stroke={i < on ? (i < on * 0.5 ? "#1E56C8" : BLUE) : "#DCE3EE"} strokeWidth="3.2" strokeLinecap="round" />);
  }
  return (
    <svg viewBox="0 0 200 170" width="100%" style={{ maxWidth: 260, display: "block", margin: "0 auto" }} aria-hidden="true">
      {ticks}
    </svg>
  );
}

const NAV = (me: SessionUser, s: DashStats | null) =>
  [
    { href: "/admin", label: "Dashboard", icon: I.grid, on: true },
    { href: "/admin/konten", label: "Konten", icon: I.doc, badge: s?.review },
    { href: "/admin/tulis", label: "Tulis artikel", icon: I.pen, show: has(me, ["content.write", "content.publish"]) },
    { href: "/admin/pasar", label: "Data pasar", icon: I.chart, show: has(me, ["market.read", "market.manage"]) },
    { href: "/admin/pengguna", label: "Pengguna", icon: I.users, show: has(me, "users.read") },
    { href: "/admin/iklan", label: "Iklan", icon: I.ad, badge: s?.campaigns_review, show: has(me, ["ads.manage", "revenue.read"]) },
    { href: "/admin/laporan", label: "Laporan", icon: I.report, show: has(me, "revenue.read") },
    { href: "/admin/komentar", label: "Komentar", icon: I.chat, badge: (s?.comments_pending ?? 0) + (s?.reports_pending ?? 0), show: has(me, "comments.moderate") },
  ].filter((x) => x.show !== false);
const SUPPORT = (me: SessionUser) =>
  [
    { href: "/admin/pengaturan", label: "Pengaturan", icon: I.gear },
    { href: "/admin/role", label: "Keamanan & role", icon: I.shield, show: has(me, "rbac.manage") },
    { href: "/bantuan", label: "Pusat bantuan", icon: I.help },
  ].filter((x) => x.show !== false);

function Sidebar({ me, s }: { me: SessionUser; s: DashStats | null }) {
  return (
    <div className="ad-side-in">
      <Link href="/admin" className="ad-brand">
        <span className="ad-logo">
          <Ic d={I.logo} size={20} sw={2} />
        </span>
        <span>OceanBird</span>
      </Link>
      <form action="/admin/cari" className="ad-search">
        <Ic d={I.search} size={18} />
        <input name="q" placeholder="Cari apa saja..." aria-label="Cari di admin" />
      </form>
      <span className="ad-sec">Menu</span>
      <nav className="ad-nav" aria-label="Menu admin">
        {NAV(me, s).map((n) => (
          <Link key={n.href} href={n.href} className={`ad-item${n.on ? " on" : ""}`} aria-current={n.on ? "page" : undefined}>
            <span className="ad-ico">
              <Ic d={n.icon} size={18} />
            </span>
            <span className="ad-lab">{n.label}</span>
            {n.badge ? <span className="ad-badge">{n.badge > 99 ? "99+" : n.badge}</span> : null}
          </Link>
        ))}
      </nav>
      <span className="ad-sec">Dukungan</span>
      <nav className="ad-nav" aria-label="Dukungan">
        {SUPPORT(me).map((n) => (
          <Link key={n.href} href={n.href} className="ad-item">
            <span className="ad-ico">
              <Ic d={n.icon} size={18} />
            </span>
            <span className="ad-lab">{n.label}</span>
          </Link>
        ))}
      </nav>
      <section className="ad-promo">
        <strong>
          <Ic d={I.spark} size={16} /> OceanBird Plus
        </strong>
        <span>{s ? `${num(s.subscribers)} pelanggan aktif dari ${num(s.readers)} akun pembaca.` : "Pantau pelanggan berbayar."}</span>
        <ul>
          <li>Analisis &amp; Aurora AI</li>
          <li>Tanpa iklan</li>
          <li>Jurnal trading</li>
        </ul>
        <Link href={has(me, "revenue.read") ? "/admin/laporan" : "/admin/pengguna"} className="ad-btn">
          Lihat pelanggan
        </Link>
      </section>
      <LogoutButton />
    </div>
  );
}

export default function AdminDashboard({ me, stats: s, review, quota, reports, denied }: Props) {
  const first = me.full_name.split(/\s+/)[0] || "Tim";
  const today = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date());
  const used = s?.market_calls_today ?? 0;
  const qPct = quota ? (used / quota) * 100 : 0;
  const pubDelta = s ? (s.published_yesterday ? ((s.published_today - s.published_yesterday) / s.published_yesterday) * 100 : s.published_today ? 100 : 0) : 0;
  const ctr = s && s.ad_impressions ? (s.ad_clicks / s.ad_impressions) * 100 : 0;
  const plusRate = s && s.readers ? (s.subscribers / s.readers) * 100 : 0;
  const activeRate = s && s.readers ? (s.active_users_24h / s.readers) * 100 : 0;
  const free = Math.max(0, (s?.readers ?? 0) - (s?.subscribers ?? 0));
  const parts = [
    { name: "Pembaca gratis", value: free, color: "#1E56C8" },
    { name: "Pelanggan Plus", value: s?.subscribers ?? 0, color: "#5B9BFF" },
    { name: "Newsletter", value: s?.newsletter_subscribers ?? 0, color: "#C9D8F2" },
  ];
  const flow = [
    { name: "Antrian review", v: s?.review ?? 0 },
    { name: "Terjadwal", v: s?.scheduled ?? 0 },
    { name: "Terbit hari ini", v: s?.published_today ?? 0 },
  ];
  const flowTotal = flow.reduce((a, b) => a + b.v, 0) || 1;
  const latency = Math.round(s?.market_latency_avg_ms ?? 0);
  const score = s ? Math.max(0, Math.min(100, Math.round(100 - Math.max(0, (latency - 400) / 40) - s.market_errors_today * 2 - Math.max(0, (qPct / 100 - 0.85) * 100)))) : 0;
  const heat = (reports?.signups ?? []).slice(-28);
  const heatMax = Math.max(1, ...heat.map((x) => x.value));
  const health = [
    { k: "Latensi data rata-rata", v: `${num(latency)} ms`, tone: latency < 1000 ? "ok" : "warn" },
    { k: "Error penyedia hari ini", v: num(s?.market_errors_today ?? 0), tone: (s?.market_errors_today ?? 0) ? "warn" : "ok" },
    { k: "Breaking aktif", v: num(s?.breaking_active ?? 0), tone: "info" },
    { k: "Laporan komentar", v: num(s?.reports_pending ?? 0), tone: (s?.reports_pending ?? 0) ? "warn" : "ok" },
    { k: "Kampanye menunggu", v: num(s?.campaigns_review ?? 0), tone: (s?.campaigns_review ?? 0) ? "warn" : "ok" },
  ];
  const canWrite = has(me, ["content.write", "content.publish"]);

  return (
    <div className="ad">
      <style>{CSS}</style>
      {/* Laci menu ponsel */}
      <details className="ad-drawer">
        <summary aria-label="Buka menu" className="ad-iconbtn">
          <Ic d={I.menu} />
        </summary>
        <div className="ad-drawer-bg" aria-hidden="true" />
        <aside className="ad-drawer-panel">
          <Sidebar me={me} s={s} />
        </aside>
      </details>

      <aside className="ad-side">
        <Sidebar me={me} s={s} />
      </aside>

      <main className="ad-main">
        <header className="ad-top">
          <div className="ad-top-l">
            <span className="ad-crumb">
              OceanBird <Ic d={I.arrow} size={12} /> Dashboard
            </span>
            <h1>
              <span className="ad-hide-s">Selamat datang, </span>
              <span className="ad-show-s">Halo, </span>
              {first}
            </h1>
          </div>
          <div className="ad-top-r">
            <span className="ad-pill ad-hide-s">
              <Ic d={I.cal} size={16} /> {today}
            </span>
            {canWrite ? (
              <Link href="/admin/tulis" className="ad-pill ad-pill-dark">
                <Ic d={I.pen} size={16} /> <span className="ad-hide-s">Tulis</span>
              </Link>
            ) : null}
            <Link href="/admin/notifikasi" className="ad-iconbtn" aria-label="Notifikasi">
              <Ic d={I.bell} />
            </Link>
            <Link href="/admin/pengaturan" className="ad-me">
              <span className="ad-av">{initials(me.full_name)}</span>
              <span className="ad-me-t ad-hide-s">
                <strong>{me.full_name}</strong>
                <span>{me.email}</span>
              </span>
            </Link>
          </div>
        </header>

        {denied ? (
          <div className="ad-banner warn">
            <Ic d={I.shield} size={18} />
            <span>Peran Anda belum punya izin untuk halaman itu. Minta admin menambahkan izinnya di Keamanan &amp; role.</span>
          </div>
        ) : null}
        {(s?.review ?? 0) > 0 ? (
          <div className="ad-banner">
            <Ic d={I.info} size={18} />
            <span>
              Ada <b>{num(s!.review)}</b> artikel menunggu review{s!.scheduled ? ` · ${num(s!.scheduled)} terjadwal` : ""}.
            </span>
            <Link href="/admin/konten?status=review" className="ad-banner-btn">
              Review
            </Link>
          </div>
        ) : null}

        <div className="ad-grid">
          <div className="ad-colL">
            <div className="ad-stats">
              <StatCard title="Total pageview" value={compact(s?.views_total ?? 0)} delta={`+${compact(s?.active_users_24h ?? 0)}`} sub="aktif 24 jam" href="/admin/laporan" />
              <StatCard title="Pengguna aktif" value={`${pct(activeRate)}`} delta={`+${num(s?.new_users_7d ?? 0)}`} sub="baru 7 hari" href="/admin/pengguna" />
              <StatCard title="Terbit hari ini" value={num(s?.published_today ?? 0)} delta={`${pubDelta >= 0 ? "+" : ""}${pct(pubDelta, 0)}`} sub="vs kemarin" href="/admin/konten?status=published" />
            </div>

            <section className="ad-card">
              <header className="ad-card-h">
                <h2>
                  Komposisi pembaca <Ic d={I.info} size={15} />
                </h2>
                <span className="ad-pill ad-pill-sm">Donat</span>
              </header>
              <div className="ad-split">
                <div className="ad-split-l">
                  <Donut parts={parts} center={compact(s?.readers ?? 0)} label="Total akun" />
                  <div className="ad-legend">
                    {parts.map((p) => (
                      <span key={p.name}>
                        <i style={{ background: p.color }} />
                        {p.name}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="ad-split-r">
                  <h3>Alur konten redaksi</h3>
                  {flow.map((f) => (
                    <div key={f.name} className="ad-bar">
                      <span className="ad-bar-k">{f.name}</span>
                      <span className="ad-bar-t">
                        <span style={{ width: `${Math.max(4, (f.v / flowTotal) * 100)}%` }} />
                      </span>
                      <span className="ad-bar-v">{num(f.v)}</span>
                    </div>
                  ))}
                  <div className="ad-foot">
                    <span className="ad-chip info">{pct(plusRate)}</span>
                    <span>konversi Plus</span>
                    <span className="ad-sepdot" />
                    <span>CTR iklan</span>
                    <span className="ad-chip pos">{pct(ctr, 2)}</span>
                  </div>
                </div>
              </div>
            </section>

            <section className="ad-card">
              <header className="ad-card-h">
                <h2>
                  Antrian review <Ic d={I.info} size={15} />
                </h2>
                <div className="ad-card-a">
                  <Link href="/admin" className="ad-pill ad-pill-sm">
                    Muat ulang
                  </Link>
                  <Link href="/admin/konten?status=review" className="ad-pill ad-pill-sm">
                    Semua
                  </Link>
                </div>
              </header>
              {review.length ? (
                <>
                  <table className="ad-table">
                    <thead>
                      <tr>
                        <th>Judul</th>
                        <th>Penulis</th>
                        <th>Kategori</th>
                        <th>Masuk</th>
                        <th>Prioritas</th>
                        <th aria-label="Aksi" />
                      </tr>
                    </thead>
                    <tbody>
                      {review.slice(0, 8).map((a) => (
                        <tr key={a.id}>
                          <td className="ad-t-title">
                            <Link href={`/admin/tulis?id=${a.id}`}>{a.title}</Link>
                          </td>
                          <td>
                            <span className="ad-who">
                              <span className="ad-av sm">{initials(a.author_name)}</span>
                              {a.author_name}
                            </span>
                          </td>
                          <td>{a.category_name}</td>
                          <td className="ad-nw">{ago(a.updated_at)}</td>
                          <td>
                            <span className={`ad-status ${a.is_breaking ? "hot" : "ok"}`}>{a.is_breaking ? "Breaking" : "Normal"}</span>
                          </td>
                          <td>
                            <Link href={`/admin/konten?status=review&id=${a.id}`} className="ad-iconbtn sm" aria-label={`Buka ${a.title}`}>
                              <Ic d={I.dots} size={16} />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="ad-list">
                    {review.slice(0, 8).map((a) => (
                      <li key={a.id}>
                        <Link href={`/admin/tulis?id=${a.id}`} className="ad-li">
                          <span className="ad-av sm">{initials(a.author_name)}</span>
                          <span className="ad-li-t">
                            <strong>{a.title}</strong>
                            <span>
                              {a.author_name} · {a.category_name} · {ago(a.updated_at)}
                            </span>
                          </span>
                          <span className={`ad-status ${a.is_breaking ? "hot" : "ok"}`}>{a.is_breaking ? "Breaking" : "Normal"}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="ad-empty">Tidak ada artikel menunggu review.</p>
              )}
            </section>
          </div>

          <div className="ad-colR">
            <section className="ad-card">
              <header className="ad-card-h">
                <h2>
                  Kuota data pasar <Ic d={I.info} size={15} />
                </h2>
                <Link href="/admin/pasar" className="ad-iconbtn sm" aria-label="Buka data pasar">
                  <Ic d={I.dots} size={16} />
                </Link>
              </header>
              <div className="ad-gauge">
                <Gauge value={qPct} />
                <div className="ad-gauge-c">
                  <strong>{Math.round(qPct)}%</strong>
                  <span>Terpakai</span>
                  <Link href="/admin/pasar" className="ad-btn-o">
                    Detail
                  </Link>
                </div>
              </div>
              <div className="ad-legend center">
                <span>
                  <i style={{ background: "#1E56C8" }} />
                  {num(used)} panggilan
                </span>
                <span>
                  <i style={{ background: BLUE }} />
                  Skor {score}
                </span>
                <span>
                  <i style={{ background: "#DCE3EE" }} />
                  Batas {num(quota)}
                </span>
              </div>
            </section>

            <section className="ad-card">
              <header className="ad-card-h">
                <h2>
                  {heat.length ? "Pendaftar 28 hari" : "Kesehatan layanan"} <Ic d={I.info} size={15} />
                </h2>
                <Link href={reports ? "/admin/laporan" : "/admin/pasar"} className="ad-iconbtn sm" aria-label="Buka detail">
                  <Ic d={I.dots} size={16} />
                </Link>
              </header>
              {heat.length ? (
                <div className="ad-heat" role="img" aria-label="Peta panas pendaftar harian">
                  {heat.map((x) => (
                    <span key={x.day} title={`${x.day}: ${x.value}`} style={{ background: x.value ? `rgba(47,116,235,${0.18 + (x.value / heatMax) * 0.82})` : "#EEF2F7" }} />
                  ))}
                </div>
              ) : null}
              <div className="ad-kv">
                <div className="ad-kv-h">
                  <span>Indikator</span>
                  <span>Nilai</span>
                </div>
                {health.map((h) => (
                  <div key={h.k} className="ad-kv-r">
                    <span>{h.k}</span>
                    <span className={`ad-status ${h.tone}`}>{h.v}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

const CSS = `
.ad{--b:#2F74EB;--ink:#0B0B0F;--mut:#5F6B7D;--line:#E6ECF4;--soft:#F5F8FC;display:flex;gap:16px;min-height:100vh;background:#F1F4F8;padding:16px;box-sizing:border-box;color:var(--ink);font-size:14px}
.ad *{box-sizing:border-box}
.ad a{color:inherit;text-decoration:none}
.ad h1,.ad h2,.ad h3{margin:0}
.ad-side{flex:none;width:248px;position:sticky;top:16px;align-self:flex-start;height:calc(100vh - 32px);background:#fff;border:1px solid var(--line);border-radius:20px;overflow:auto}
.ad-side-in{display:flex;flex-direction:column;gap:6px;padding:18px 14px;min-height:100%}
.ad-brand{display:flex;align-items:center;gap:10px;font-size:20px;font-weight:700;padding:2px 6px 10px}
.ad-logo{width:34px;height:34px;border-radius:10px;background:var(--b);color:#fff;display:flex;align-items:center;justify-content:center}
.ad-search{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:12px;padding:0 12px;height:42px;color:var(--mut);margin-bottom:10px}
.ad-search input{border:0;outline:0;flex:1;min-width:0;font-size:14px;background:transparent;color:var(--ink)}
.ad-sec{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);padding:10px 8px 4px}
.ad-nav{display:flex;flex-direction:column;gap:2px}
.ad-item{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:12px;color:#2A3140;font-weight:500}
.ad-item:hover{background:var(--soft)}
.ad-item.on{background:#E8F0FF;color:var(--b)}
.ad-ico{width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:var(--soft);color:#3B4250;flex:none}
.ad-item.on .ad-ico{background:var(--b);color:#fff}
.ad-lab{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-badge{min-width:22px;height:20px;padding:0 6px;border-radius:999px;background:#EEF2F7;color:#3B4250;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}
.ad-promo{margin-top:auto;border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:8px;background:linear-gradient(180deg,#F3F7FF,#fff)}
.ad-promo strong{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--b)}
.ad-promo>span{font-size:12px;color:var(--mut);line-height:1.45}
.ad-promo ul{margin:0;padding-left:16px;font-size:12px;color:var(--mut);display:flex;flex-direction:column;gap:2px}
.ad-btn{display:flex;align-items:center;justify-content:center;height:38px;border-radius:10px;background:var(--b);color:#fff!important;font-weight:500;font-size:13px}
.ad-logout{display:flex;align-items:center;gap:10px;padding:10px 8px;border:0;background:transparent;color:#2A3140;font:inherit;font-weight:500;cursor:pointer;border-radius:12px;margin-top:6px;width:100%}
.ad-logout:hover{background:var(--soft)}
.ad-main{flex:1;min-width:0;background:#fff;border:1px solid var(--line);border-radius:20px;padding:18px 20px 24px;display:flex;flex-direction:column;gap:14px}
.ad-top{display:flex;align-items:center;justify-content:space-between;gap:12px}
.ad-top-l{display:flex;flex-direction:column;gap:4px;min-width:0}
.ad-crumb{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--mut)}
.ad-top h1{font-size:24px;font-weight:700;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-top-r{display:flex;align-items:center;gap:8px;flex:none}
.ad-pill{display:inline-flex;align-items:center;gap:6px;height:38px;padding:0 14px;border:1px solid var(--line);border-radius:10px;background:#fff;font-weight:500;font-size:13px;white-space:nowrap}
.ad-pill-sm{height:32px;padding:0 12px;font-size:12px}
.ad-pill-dark{background:var(--ink);border-color:var(--ink);color:#fff!important}
.ad-iconbtn{width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;list-style:none;color:var(--ink);flex:none}
.ad-iconbtn::-webkit-details-marker{display:none}
.ad-iconbtn.sm{width:32px;height:32px;border-radius:9px}
.ad-me{display:flex;align-items:center;gap:10px;padding-left:6px}
.ad-av{width:38px;height:38px;border-radius:999px;background:linear-gradient(135deg,#4285F4,#1E56C8);color:#fff;font-weight:700;font-size:13px;display:flex;align-items:center;justify-content:center;flex:none}
.ad-av.sm{width:28px;height:28px;font-size:11px}
.ad-me-t{display:flex;flex-direction:column;line-height:1.25}
.ad-me-t strong{font-size:13px;font-weight:700}
.ad-me-t span{font-size:12px;color:var(--mut)}
.ad-banner{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:linear-gradient(90deg,#EAF1FF,#F5F8FF);border:1px solid #D7E4FB;color:#1E3A8A;font-size:13px}
.ad-banner>span{flex:1;min-width:0}
.ad-banner.warn{background:#FFF8E6;border-color:#F5DFA6;color:#7A4E00}
.ad-banner-btn{height:32px;padding:0 14px;border-radius:9px;background:#fff;border:1px solid #D7E4FB;display:flex;align-items:center;font-weight:500;color:var(--ink)!important}
.ad-grid{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:14px;align-items:start}
.ad-colL,.ad-colR{display:flex;flex-direction:column;gap:14px;min-width:0}
.ad-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ad-stat{background:var(--soft);border:1px solid var(--line);border-radius:16px;padding:12px;display:flex;flex-direction:column;gap:10px}
.ad-stat-h{display:flex;align-items:center;gap:8px;font-weight:500;font-size:13px}
.ad-stat-h>span:nth-child(2){flex:1}
.ad-dot{width:8px;height:8px;border-radius:999px;background:var(--b);flex:none}
.ad-kebab{width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--mut)}
.ad-stat-b{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px}
.ad-stat-b strong{font-size:24px;font-weight:700;letter-spacing:-.01em}
.ad-delta{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--mut)}
.ad-chip{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:999px;font-size:11px;font-weight:700}
.ad-chip.pos{background:#E7F8EE;color:#128A4A}
.ad-chip.neg{background:#FDECEC;color:#D33A3A}
.ad-chip.info{background:#E8F0FF;color:#2F74EB}
.ad-nw{white-space:nowrap}
.ad-show-s{display:none}
.ad-card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:16px;display:flex;flex-direction:column;gap:14px;min-width:0}
.ad-card-h{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ad-card-h h2{font-size:15px;font-weight:700;display:flex;align-items:center;gap:6px}
.ad-card-h h2 svg{color:var(--mut)}
.ad-card-a{display:flex;gap:8px}
.ad-split{display:grid;grid-template-columns:240px minmax(0,1fr);gap:24px;align-items:center}
.ad-split-l{display:flex;flex-direction:column;gap:12px;align-items:center}
.ad-donut{position:relative;width:200px;height:200px}
.ad-donut-c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}
.ad-donut-c span{font-size:11px;color:var(--mut)}
.ad-donut-c strong{font-size:26px;font-weight:700}
.ad-legend{display:flex;flex-wrap:wrap;gap:8px 14px;font-size:12px;color:#3B4250}
.ad-legend.center{justify-content:center}
.ad-legend span{display:inline-flex;align-items:center;gap:6px}
.ad-legend i{width:10px;height:10px;border-radius:3px;display:inline-block}
.ad-split-r{display:flex;flex-direction:column;gap:14px;min-width:0}
.ad-split-r h3{font-size:15px;font-weight:700}
.ad-bar{display:grid;grid-template-columns:110px minmax(0,1fr) 44px;align-items:center;gap:10px;font-size:13px}
.ad-bar-k{font-weight:500}
.ad-bar-t{height:14px;border-radius:4px;background:#EEF2F7;overflow:hidden;display:block}
.ad-bar-t span{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#1E56C8,#2F74EB)}
.ad-bar-v{text-align:right;color:var(--mut);font-size:12px}
.ad-foot{display:flex;align-items:center;flex-wrap:wrap;gap:8px;font-size:12px;color:var(--mut)}
.ad-sepdot{width:4px;height:4px;border-radius:999px;background:#C5CEDB}
.ad-table{width:100%;border-collapse:collapse;font-size:13px}
.ad-table th{text-align:left;font-weight:500;color:var(--mut);background:var(--soft);padding:10px;font-size:12px}
.ad-table th:first-child{border-radius:10px 0 0 10px}.ad-table th:last-child{border-radius:0 10px 10px 0}
.ad-table td{padding:10px;border-bottom:1px solid var(--line);vertical-align:middle}
.ad-table tr:last-child td{border-bottom:0}
.ad-t-title{max-width:280px}
.ad-t-title a{font-weight:500;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ad-who{display:flex;align-items:center;gap:8px;white-space:nowrap}
.ad-status{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap}
.ad-status.ok{background:#E7F8EE;color:#128A4A}
.ad-status.hot,.ad-status.warn{background:#FFF4DB;color:#A86A00}
.ad-status.info{background:#E8F0FF;color:var(--b)}
.ad-list{display:none;list-style:none;margin:0;padding:0}
.ad-li{display:flex;align-items:center;gap:10px;padding:12px 0;border-top:1px solid var(--line)}
.ad-list li:first-child .ad-li{border-top:0}
.ad-li-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ad-li-t strong{font-weight:500;font-size:14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ad-li-t span{font-size:12px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ad-empty{margin:0;padding:18px;text-align:center;color:var(--mut);background:var(--soft);border-radius:12px}
.ad-gauge{position:relative}
.ad-gauge-c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;padding-top:4px}
.ad-gauge-c strong{font-size:34px;font-weight:700;letter-spacing:-.02em}
.ad-gauge-c span{font-size:13px;color:var(--mut)}
.ad-btn-o{margin-top:8px;height:30px;padding:0 16px;border-radius:9px;border:1px solid var(--b);color:var(--b)!important;display:flex;align-items:center;font-weight:500;font-size:13px}
.ad-heat{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;padding:12px;border-radius:12px;background:var(--soft)}
.ad-heat span{aspect-ratio:1;border-radius:5px}
.ad-kv{display:flex;flex-direction:column}
.ad-kv-h,.ad-kv-r{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 10px;font-size:13px}
.ad-kv-h{background:var(--soft);border-radius:10px;color:var(--mut);font-size:12px}
.ad-kv-r{border-bottom:1px solid var(--line)}
.ad-kv-r:last-child{border-bottom:0}
.ad-drawer{display:none}
@media (max-width:1180px){.ad-grid{grid-template-columns:minmax(0,1fr)}.ad-colR{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:900px){
  .ad{padding:0;background:#F5F8FC;display:block}
  .ad-side{display:none}
  .ad-main{border:0;border-radius:0;background:#F5F8FC;padding:14px 14px calc(24px + env(safe-area-inset-bottom));gap:12px}
  .ad-drawer{display:block;position:absolute;top:14px;left:14px;z-index:50}
  .ad-drawer-bg{position:fixed;inset:0;background:rgba(11,11,15,.4)}
  .ad-drawer-panel{position:fixed;top:0;left:0;bottom:0;width:min(300px,86vw);background:#fff;overflow:auto;border-radius:0 20px 20px 0}
  .ad-drawer:not([open]) .ad-drawer-bg,.ad-drawer:not([open]) .ad-drawer-panel{display:none}
  .ad-drawer[open]>summary{position:fixed;left:min(300px,86vw);margin-left:10px;z-index:2}
  .ad-top{padding-left:48px;min-height:38px}
  .ad-top h1{font-size:19px}
  .ad-crumb{display:none}
  .ad-hide-s{display:none!important}
  .ad-show-s{display:inline}
  .ad-gauge svg{max-width:220px!important}
  .ad-heat{gap:4px;padding:10px}
  .ad-heat span{border-radius:4px}
  .ad-pill-dark{width:38px;padding:0;justify-content:center}
  .ad-stats{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 14px;margin:0 -14px;padding:0 14px 2px;scrollbar-width:none;gap:10px}
  .ad-stats::-webkit-scrollbar{display:none}
  .ad-stat{flex:0 0 78%;scroll-snap-align:start;background:#fff}
  .ad-card{border-radius:18px}
  .ad-split{grid-template-columns:1fr;gap:18px}
  .ad-donut{width:180px;height:180px}
  .ad-table{display:none}
  .ad-list{display:block}
  .ad-colR{display:flex}
  .ad-card-a .ad-pill:first-child{display:none}
}
@media (max-width:380px){.ad-bar{grid-template-columns:92px minmax(0,1fr) 36px}}
`;
