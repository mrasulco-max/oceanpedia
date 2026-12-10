/**
 * Dashboard redaksi (/admin) — tata letak modern: sidebar kiri, kartu ringkasan, donat komposisi pembaca,
 * alur konten, tabel antrian review, gauge kuota data pasar, dan peta aktivitas 30 hari.
 * Ponsel: sidebar menjadi laci (tombol menu), kartu bertumpuk, kartu angka bisa digeser, tabel menjadi daftar kartu.
 * Semua angka dari API (/v1/admin/dashboard dan /v1/admin/reports bila punya izin revenue.read).
 */
import Link from "next/link";
import type { SessionUser } from "@/lib/session";
import type { DashStats, ReviewItem, ReportState } from "@/dc/newsroom-bind";
import AdminShell, { I, Ic, ago, compact, initials, num, pct } from "./AdminShell";

type Props = {
  me: SessionUser;
  stats: DashStats | null;
  review: ReviewItem[];
  quota: number;
  reports: ReportState | null;
  denied?: boolean;
};

const BLUE = "#2F74EB";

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
    // Animasi berulang lembut: gelombang cahaya menyusuri garis aktif, garis kosong berkilau pelan.
    ticks.push(<line key={i} className={i < on ? "ad-g-on" : "ad-g-off"} style={{ animationDelay: `${(i * 0.045).toFixed(3)}s` }} x1={100 + r1 * Math.cos(a)} y1={100 + r1 * Math.sin(a)} x2={100 + r2 * Math.cos(a)} y2={100 + r2 * Math.sin(a)} stroke={i < on ? (i < on * 0.5 ? "#1E56C8" : BLUE) : "#DCE3EE"} strokeWidth="3.2" strokeLinecap="round" />);
  }
  return (
    <svg viewBox="0 0 200 170" width="100%" style={{ maxWidth: 260, display: "block", margin: "0 auto" }} aria-hidden="true">
      {ticks}
    </svg>
  );
}

export default function AdminDashboard({ me, stats: s, review, quota, reports, denied }: Props) {
  const first = me.full_name.split(/\s+/)[0] || "Tim";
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

  return (
    <AdminShell
      me={me}
      stats={s}
      path="/admin"
      crumb="Dashboard"
      heading={
        <>
          <span className="ad-hide-s">Selamat datang, </span>
          <span className="ad-show-s">Halo, </span>
          {first}
        </>
      }
    >
      <style>{ANIM}</style>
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
                  {heat.map((x, i) => (
                    <span
                      key={x.day}
                      title={`${x.day}: ${x.value}`}
                      className={x.value ? "ad-h-on" : "ad-h-off"}
                      style={{ background: x.value ? `rgba(47,116,235,${0.18 + (x.value / heatMax) * 0.82})` : "#EEF2F7", animationDelay: `${(((i % 7) + Math.floor(i / 7)) * 0.16).toFixed(2)}s` }}
                    />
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
    </AdminShell>
  );
}

/** Animasi dashboard: halus, berulang, berhenti bila pengguna memilih kurangi gerakan. */
const ANIM = `
.ad-g-on{animation:ad-glow 3.6s ease-in-out infinite}
.ad-g-off{animation:ad-dim 3.6s ease-in-out infinite}
@keyframes ad-glow{0%,100%{opacity:.55}35%{opacity:1;stroke:#5B9BFF}60%{opacity:.8}}
@keyframes ad-dim{0%,100%{opacity:.55}45%{opacity:1}}
.ad-gauge-c strong{animation:ad-breath 3.6s ease-in-out infinite}
@keyframes ad-breath{0%,100%{opacity:.85;transform:scale(.985)}50%{opacity:1;transform:scale(1)}}
.ad-heat span{transform-origin:center}
.ad-h-on{animation:ad-cell 4s ease-in-out infinite}
.ad-h-off{animation:ad-cell-off 4s ease-in-out infinite}
@keyframes ad-cell{0%,100%{transform:scale(.9);filter:brightness(1)}45%{transform:scale(1);filter:brightness(1.12)}}
@keyframes ad-cell-off{0%,100%{background-color:#EEF2F7}45%{background-color:#E2EAF6}}
@media (prefers-reduced-motion:reduce){.ad-g-on,.ad-g-off,.ad-gauge-c strong,.ad-h-on,.ad-h-off{animation:none}}
html[data-motion="reduce"] .ad-g-on,html[data-motion="reduce"] .ad-g-off,html[data-motion="reduce"] .ad-gauge-c strong,html[data-motion="reduce"] .ad-h-on,html[data-motion="reduce"] .ad-h-off{animation:none}
`;
