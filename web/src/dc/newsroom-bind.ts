import "server-only";
import { esc as esc0 } from "./bind";
import { ago, blocks, closeOf, compact, emptyRow, fmtDate, num, pill, recolorAvatar, rx, statCard, threaded } from "./kit";
import { initials } from "./bind";
import { shortMedia, type ShortMedia } from "@/lib/short-media";
import { maintenanceActive, untilLabel, type MaintenanceState } from "@/lib/maintenance";
import { adsenseClient, adsenseConfig } from "@/lib/adsense";

/**
 * Binder panel redaksi lanjutan: Dashboard, Riwayat versi, Breaking & live, Newsletter,
 * Notifikasi staf, Laporan, Pencarian admin.
 */

const esc = (s: string) => esc0(s).replace(/\$/g, "&#36;");
const rp = (n: number) => `Rp${Math.round(n).toLocaleString("id-ID")}`;
function safeCard(h: string, title: string, value: string, pillHtml: string, caption: string, opt: { arrow?: "up" | "down" | null; rename?: string } = {}): string {
  try {
    return statCard(h, title, value, pillHtml, caption, opt);
  } catch {
    return h;
  }
}

export interface DashStats {
  review: number;
  scheduled: number;
  breaking_active: number;
  published_today: number;
  published_yesterday: number;
  views_total: number;
  active_users_24h: number;
  new_users_7d: number;
  readers: number;
  subscribers: number;
  reports_pending: number;
  comments_pending: number;
  ad_impressions: number;
  ad_clicks: number;
  campaigns_review: number;
  market_calls_today: number;
  market_latency_avg_ms: number;
  market_errors_today: number;
  revenue_month: number;
  newsletter_subscribers: number;
}
export interface ReviewItem {
  id: string;
  title: string;
  author_name: string;
  category_name: string;
  is_breaking: boolean;
  symbols: string[];
  cover_url: string | null;
  status: string;
  updated_at: string;
}

function tabCount(h: string, label: string, n: number): string {
  return h.replace(rx(`(>)\\d+(</span><span style="font-size: 16px; font-weight: \\d+">${label}<)`), `$1${n}$2`);
}

// ======================================================================= dashboard
export function bindDashboard(html: string, d: { stats: DashStats; review: ReviewItem[]; quota: number; me: string }): string {
  let h = html;
  const s = d.stats;
  h = tabCount(h, "Antrian review", s.review);
  h = tabCount(h, "Terjadwal", s.scheduled);
  h = tabCount(h, "Breaking aktif", s.breaking_active);
  h = h.replace(/>Halo, Andi</, `>Halo, ${esc(d.me.split(/\s+/)[0] || "Tim")}<`);
  // Antrian review: baris nyata.
  const rows = blocks(h, '<div style="display: grid; grid-template-columns: 2.2fr 1.5fr .9fr .8fr .8fr 36px; gap: 12px; align-items: center;');
  if (rows.length) {
    const tpl = rows[1]?.html ?? rows[0]!.html;
    const built = d.review.length
      ? d.review
          .map((a, i) =>
            tpl
              .replace("border-top: 1px solid #E3EBF7; font-size: 14px", `border-top: 1px solid #E3EBF7; font-size: 14px${i === 0 ? "; background: #F4F8FF" : ""}`)
              .replace(/(<strong style="font-weight: 500; line-height: 1.35">)[^<]*(<\/strong><span style="font-size: 12px; color: #5F6B7D">)[^<]*(<\/span>)/, `$1<a href="/admin/tulis?id=${a.id}" style="color: inherit">${esc(a.title)}</a>$2Masuk ${esc(ago(a.updated_at))}$3`)
              .replace(/(<span style="flex: none; width: 32px; height: 32px; border-radius: 999px; )background: #[0-9A-F]{6}; color: #[0-9A-F]{6}([^"]*">)[^<]*(<\/span>)/, (_m, x: string, y: string, z: string) => recolorAvatar(`${x}background: #000000; color: #000000${y}${esc(initials(a.author_name))}${z}`, a.author_name))
              .replace(/(<strong style="font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">)[^<]*(<\/strong><span style="font-size: 12px; color: #5F6B7D">)[^<]*(<\/span>)/, `$1${esc(a.author_name)}$2Redaksi$3`)
              .replace(/(<span style="min-width: 0">)<span style="display: inline-flex[^"]*">[^<]*<\/span>(<\/span><span style="min-width: 0">)<span style="display: inline-flex[^"]*">[^<]*<\/span>(<\/span><span style="min-width: 0">)<span style="display: inline-flex[^"]*">[^<]*<\/span>/, `$1${pill(a.category_name, "blue")}$2${pill(a.is_breaking ? "Tinggi" : "Normal", a.is_breaking ? "orange" : "gray")}$3${pill("Review", "orange")}`)
              .replace(/<button aria-label="(?:Tutup|Buka) detail"[^>]*>/, `<a href="/admin/konten?status=review&amp;id=${a.id}" aria-label="Buka ${esc(a.title)}" style="width: 34px; height: 34px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; color: #0B0B0F; display: flex; align-items: center; justify-content: center">`)
              .replace(/<\/button>(<\/span><\/div>)$/, "</a>$1"),
          )
          .join("")
      : emptyRow("Tidak ada artikel menunggu review.");
    h = h.slice(0, rows[0]!.start) + built + h.slice(rows[rows.length - 1]!.end);
  }
  // Panel detail: artikel pertama di antrian.
  const a = d.review[0];
  if (a) {
    h = h.replace(/(<h2 style="margin: 0; font-size: 18px; font-weight: 700">Detail artikel<\/h2><span style="font-size: 13px; color: #5F6B7D">)[^<]*(<\/span>)/, `$1${esc(a.title.slice(0, 60))}$2`);
    const kv = (k: string, v: string) => {
      h = h.replace(rx(`(<span style="color: #5F6B7D">${k}</span><span style="text-align: right; font-weight: 500">)(?:<span[^>]*>)?[^<]*(?:</span>)?(</span>)`), `$1${esc(v)}$2`);
    };
    kv("Penulis", a.author_name);
    kv("Kategori", a.category_name);
    kv("Ticker terkait", a.symbols.join(", ") || "—");
    kv("Sumber data", a.symbols.length ? "Twelve Data" : "—");
    kv("Foto", a.cover_url ? "Ada" : "Belum ada foto sampul");
    kv("Notifikasi", a.is_breaking ? "Breaking · push saat terbit" : "Pengikut topik saat terbit");
    h = h.replace(/<a href="\/admin\/konten"([^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Minta revisi<\/a>)/, `<a href="/admin/konten?status=review&amp;id=${a.id}"$1`).replace(/<a href="\/admin\/tulis"( class=ob-anim[^>]*>(?:(?!<\/a>)[\s\S])*Review sekarang<\/a>)/, `<a href="/admin/tulis?id=${a.id}"$1`);
  } else {
    h = h.replace(/(<h2 style="margin: 0; font-size: 18px; font-weight: 700">Detail artikel<\/h2><span style="font-size: 13px; color: #5F6B7D">)[^<]*(<\/span>)/, "$1Antrian kosong$2");
  }
  // Kuota data pasar.
  const used = s.market_calls_today;
  h = h.replace(/(<strong style="font-size: 26px; font-weight: 500">)642(<\/strong><span[^>]*>)dari 800 kredit terpakai/, `$1${num(used)}$2dari ${num(d.quota)} kredit terpakai`);
  h = h.replace(/>Gunakan cache Redis untuk aset yang jarang dibuka\. Batas aman 85%\./, `>Cache bersama di database melayani harga berulang. Mode hemat aktif otomatis di atas 85% (${Math.round((used / d.quota) * 100)}% hari ini).`);
  // Skor kesehatan: 100 − penalti latensi & error.
  const score = Math.max(0, Math.min(100, Math.round(100 - Math.max(0, (s.market_latency_avg_ms - 400) / 40) - s.market_errors_today * 2 - Math.max(0, (used / d.quota - 0.85) * 100))));
  h = h.replace(/(letter-spacing: -.02em">)92(<span)/, `$1${score}$2`).replace(/>▲ \+2 poin</, `>${score >= 90 ? "Sehat" : score >= 70 ? "Perlu perhatian" : "Bermasalah"}<`);
  // Kartu angka.
  h = safeCard(h, "Pageview hari ini", compact(s.views_total), pill("Total", "blue"), "Akumulasi pembacaan artikel sejak terbit.", { rename: "Total pageview" });
  h = safeCard(h, "Pengguna aktif", compact(s.active_users_24h), pill(`${num(s.new_users_7d)} baru/7 hari`, "lime"), `${num(s.readers)} akun · ${num(s.subscribers)} pelanggan Plus.`, { rename: "Aktif 24 jam" });
  h = safeCard(h, "Artikel terbit", num(s.published_today), pill(`Kemarin ${num(s.published_yesterday)}`, "gray"), `${num(s.review)} di antrian review · ${num(s.scheduled)} terjadwal.`, { arrow: s.published_today >= s.published_yesterday ? "up" : "down", rename: "Terbit hari ini" });
  h = safeCard(h, "Latensi harga p95", `${Math.round(s.market_latency_avg_ms)} ms`, pill(s.market_latency_avg_ms < 1000 ? "Normal" : "Lambat", s.market_latency_avg_ms < 1000 ? "green" : "orange"), `${num(s.market_calls_today)} panggilan penyedia hari ini · ${num(s.market_errors_today)} error.`, { rename: "Latensi data rata-rata" });
  const ctr = s.ad_impressions ? (s.ad_clicks / s.ad_impressions) * 100 : 0;
  h = safeCard(h, "CTR iklan", `${ctr.toFixed(1).replace(".", ",")}%`, pill(`${compact(s.ad_impressions)} tayang`, "blue"), `${num(s.ad_clicks)} klik · ${num(s.campaigns_review)} kampanye menunggu verifikasi.`);
  h = safeCard(h, "Laporan komentar", num(s.reports_pending), pill(s.reports_pending ? "Perlu cek" : "Aman", s.reports_pending ? "orange" : "green"), `${num(s.comments_pending)} komentar menunggu persetujuan.`);
  return h;
}

// ======================================================================= riwayat versi
export interface VersionItem {
  id: string;
  version: number;
  title: string;
  excerpt: string;
  body: string;
  status: string;
  symbols: string[];
  note: string;
  editor_name: string;
  created_at: string;
}
const WIBt = (iso: string) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(".", ":");

/** Diff kata sederhana (LCS) → HTML dengan tambahan hijau & hapusan merah. */
export function wordDiff(a: string, b: string): { html: string; add: number; del: number } {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  if (A.length * B.length > 400000) return { html: `<span>${esc(b)}</span>`, add: 0, del: 0 };
  const n = A.length, m = B.length;
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i]![j] = A[i] === B[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  let i = 0, j = 0, add = 0, del = 0;
  const out: string[] = [];
  while (i < n && j < m) {
    if (A[i] === B[j]) out.push(esc(A[i++]!)), j++;
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      if (A[i]!.trim()) del++;
      out.push(`<del style="background: #FDE2E2; color: #991B1B; text-decoration: line-through">${esc(A[i++]!)}</del>`);
    } else {
      if (B[j]!.trim()) add++;
      out.push(`<ins style="background: #DCF5E4; color: #166534; text-decoration: none">${esc(B[j++]!)}</ins>`);
    }
  }
  while (i < n) {
    if (A[i]!.trim()) del++;
    out.push(`<del style="background: #FDE2E2; color: #991B1B; text-decoration: line-through">${esc(A[i++]!)}</del>`);
  }
  while (j < m) {
    if (B[j]!.trim()) add++;
    out.push(`<ins style="background: #DCF5E4; color: #166534; text-decoration: none">${esc(B[j++]!)}</ins>`);
  }
  return { html: out.join(""), add, del };
}

export function bindVersions(html: string, d: { article: { id: string; title: string; status: string }; list: VersionItem[]; cmp: string | null }): string {
  let h = html;
  const L = d.list;
  const cur = L[0];
  const prev = (d.cmp && L.find((v) => v.id === d.cmp)) || L[1] || cur;
  h = h.replace(/>Rekap sesi 1: IHSG naik 0,6% ditopang saham bank · 12 versi</, `>${esc(d.article.title)} · ${L.length} versi<`);
  h = h.split('href="/admin/tulis"').join(`href="/admin/tulis?id=${d.article.id}"`);
  // Daftar versi.
  const rows = blocks(h, '<a href="/admin/versi" style="display: flex; gap: 12px; padding: 12px; border-radius: 18px;', "a");
  if (rows.length && cur) {
    const tpl = rows.find((r) => !r.html.includes("Saat ini") && !r.html.includes("Dibandingkan"))?.html ?? rows[0]!.html;
    const built = L.slice(0, 40)
      .map((v) => {
        const isCur = v.id === cur.id;
        const isCmp = !!prev && v.id === prev.id && !isCur;
        let r = tpl
          .replace('href="/admin/versi"', `href="/admin/versi?id=${d.article.id}&amp;cmp=${v.id}"`)
          .replace(/(color: #2F74EB">)v\d+(<)/, `$1v${v.version}$2`)
          .replace(/(<span style="font-size: 12px; color: #5F6B7D">)\d+ Okt · \d\d:\d\d(<)/, `$1${esc(WIBt(v.created_at))}$2`)
          .replace(/(<strong style="font-size: 14px; font-weight: 500">)[^<]*(<)/, `$1${esc(v.note || "Simpan")}$2`)
          .replace(/(font-size: 7px; font-weight: 700">)[^<]*(<\/span><span style="font-size: 12px; color: #5F6B7D">)[^<]*(<)/, `$1${esc(initials(v.editor_name))}$2${esc(v.editor_name)}$3`);
        if (isCur || isCmp) {
          r = r.replace("border: 1px solid transparent", isCur ? "border: 1px solid transparent; background: #F4F8FF" : "border: 1px solid #BFD6FB")
            .replace(/<\/a>$/, `${pill(isCur ? "Saat ini" : "Dibandingkan", isCur ? "green" : "blue", 11)}</a>`);
        }
        return r;
      })
      .join("");
    h = h.slice(0, rows[0]!.start) + built + h.slice(rows[rows.length - 1]!.end);
  }
  h = removeStateDemos(h);
  if (cur && prev) {
    h = h.replace(/(>v)11(<\/[^>]+>\s*<[^>]+>→<)/, `$1${prev.version}$2`).replace(/>v12 · saat ini</, `>v${cur.version} · saat ini<`);
    const t = wordDiff(prev.title, cur.title);
    const e = wordDiff(prev.excerpt, cur.excerpt);
    const b = wordDiff(prev.body.slice(0, 6000), cur.body.slice(0, 6000));
    h = h.replace(/>\+ 3 tambahan</, `>+ ${t.add + e.add + b.add} tambahan<`).replace(/>− 2 hapusan</, `>− ${t.del + e.del + b.del} hapusan<`);
    const meta = prev.symbols.join(",") !== cur.symbols.join(",") || prev.status !== cur.status ? 1 : 0;
    h = h.replace(/>1 perubahan metadata</, `>${meta} perubahan metadata<`);
    // Ganti isi panel perbandingan (JUDUL … METADATA) dengan diff nyata.
    const start = h.indexOf(">JUDUL<");
    const mStart = h.indexOf(">METADATA<");
    if (start > 0 && mStart > start) {
      const s0 = h.lastIndexOf("<", start);
      const m0 = h.lastIndexOf("<", mStart);
      const sec = (label: string, body: string) => `<div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 0; border-top: 1px solid #E3EBF7"><span style="font-size: 12px; font-weight: 700; letter-spacing: .06em; color: #5F6B7D">${label}</span><div style="font-size: 14px; line-height: 1.6; white-space: pre-wrap">${body}</div></div>`;
      h = h.slice(0, s0) + sec("JUDUL", t.html) + sec("DEK", e.html) + sec("ISI", b.html) + h.slice(m0);
    }
    h = h.replace(/(Ticker terkait: )(?:<span[^>]*>[^<]*<\/span>)+/, (_m, a0: string) => `${a0}${cur.symbols.map((x) => pill(x, prev.symbols.includes(x) ? "gray" : "lime")).join("")}${prev.symbols.filter((x) => !cur.symbols.includes(x)).map((x) => pill(`− ${x}`, "red")).join("")}${cur.symbols.length || prev.symbols.length ? "" : "—"}`);
    h = h.replace(/>Pratinjau v\d+</, `>Pratinjau v${cur.version}<`);
    h = h.replace(/>Salin teks v11</, `>Salin teks v${prev.version}<`).replace(/>Pulihkan v11</g, `>Pulihkan v${prev.version}<`).replace(/>Pulihkan versi v11\?</, `>Pulihkan versi v${prev.version}?<`);
    h = h.replace(/Isi artikel kembali ke v11\. Versi v12 tetap tersimpan/, `Isi artikel kembali ke v${prev.version}. Versi v${cur.version} tetap tersimpan`);
    h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Pulihkan v\d+<)/, `$1 data-ver="restore" data-article="${d.article.id}" data-version="${prev.id}" data-n="${prev.version}"$2`);
    h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Salin teks v\d+<)/, `$1 data-ver="copy" data-version="${prev.id}"$2`);
  }
  if (!L.length) h = h.replace(/>Perbandingan</, ">Belum ada versi tersimpan<");
  return h;
}

// ======================================================================= breaking & live
export interface BreakingRow {
  id: string;
  slug: string;
  title: string;
  category: string;
  views: number;
  published_at: string | null;
  breaking_until: string | null;
  active: boolean;
  author: string;
}
export interface LivePostRow {
  id: string;
  body: string;
  kind: string;
  symbol: string | null;
  pinned: boolean;
  author: string;
  created_at: string;
}
export interface LiveState {
  breaking: BreakingRow[];
  live: { id: string; title: string; summary: string; symbol: string | null; status: string; closes_at: string | null; created_at: string; posts: LivePostRow[] } | null;
  can_breaking: boolean;
}
const hm = (iso: string) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso)).replace(".", ":");

export function bindLiveAdmin(html: string, st: LiveState): string {
  let h = removeStateDemos(html);
  const act = st.breaking.find((b) => b.active);
  if (act) {
    h = h.split("BI tahan suku bunga di 6,00%, IHSG berbalik menguat").join(esc(act.title));
    h = h.replace(/>Tampil di web &amp; aplikasi sejak 10:02 WIB<|>Tampil di web & aplikasi sejak 10:02 WIB</, `>Tampil di web &amp; aplikasi sejak ${act.published_at ? hm(act.published_at) : "—"} WIB<`);
    const left = act.breaking_until ? Math.max(0, new Date(act.breaking_until).getTime() - Date.now()) : 0;
    h = h.replace(/>3j 45m</, `>${act.breaking_until ? `${Math.floor(left / 3600000)}j ${Math.floor((left % 3600000) / 60000)}m` : "Manual"}<`);
    h = h.replace(/>24,1 rb</, `>${compact(act.views)}<`).replace(/>44%</, ">—<");
    h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Perpanjang 2 jam<)/, `$1 data-live="extend" data-id="${act.id}"$2`);
    h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Akhiri breaking<)/, `$1 data-live="end-breaking" data-id="${act.id}"$2`);
    h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Edit judul bar<)/, `$1 data-live="edit-breaking" data-id="${act.id}"$2`);
  } else {
    h = h.replace(/>Breaking aktif</, ">Tidak ada breaking aktif<").replace(/>TAYANG</, ">—<");
    h = h.replace(/>Tampil di web &amp; aplikasi sejak 10:02 WIB<|>Tampil di web & aplikasi sejak 10:02 WIB</, ">Tandai artikel sebagai BREAKING dari editor untuk menampilkan bar merah.<");
  }
  // Live blog.
  const L = st.live;
  if (L) {
    h = h.replace(/>Live blog: Perdagangan IHSG hari ini</, `>Live blog: ${esc(L.title)}<`);
    h = h.replace(/>Dibuka 08:45 · ditutup otomatis 16:15 WIB</, `>Dibuka ${hm(L.created_at)}${L.closes_at ? ` · ditutup otomatis ${hm(L.closes_at)} WIB` : ""}${L.status === "ended" ? " · selesai" : ""}<`);
    h = h.replace(/> LIVE · 2,1 rb menonton</, `> ${L.status === "live" ? "LIVE" : "SELESAI"} · ${L.posts.length} pembaruan<`);
    if (L.status === "live") h = h.replace(/(>Live blog: [^<]*<\/[a-z0-9]+>)/, `$1<button type="button" data-live="end" data-id="${L.id}" style="margin-left: 8px; border: 1px solid #F5C2C2; background: #FFFFFF; color: #991B1B; border-radius: 999px; padding: 4px 12px; font-size: 12px">Tutup live blog</button>`);
  }
  const rows = blocks(h, '<div style="display: flex; gap: 14px; padding: 16px 0; border-top: 1px solid #E3EBF7">');
  if (rows.length) {
    const tpl = rows.find((r) => r.html.includes("Pasar dibuka"))?.html ?? rows[rows.length - 1]!.html;
    const built = L && L.posts.length
      ? L.posts
          .map((p) =>
            tpl
              .replace(/>\d\d:\d\d</, `>${hm(p.created_at)}<`)
              .replace(/(font-size: 9px; font-weight: 700">)[^<]*(<\/span><span style="font-size: 13px; color: #5F6B7D">)[^<]*(<\/span>)/, `$1${esc(initials(p.author))}$2${esc(p.author)}$3${p.pinned ? pill("Disematkan", "blue", 11) : ""}${p.kind === "breaking" ? pill("BREAKING", "red", 11) : ""}`)
              .replace(/<span style="margin-left: auto; display: flex; gap: 6px">[\s\S]*?<\/span>(<\/span>\s*<span style="font-size: 15px; line-height: 1.55">)[^<]*(<\/span>)/, `<span style="margin-left: auto; display: flex; gap: 6px"><button type="button" data-live="pin" data-id="${p.id}" data-on="${p.pinned ? 0 : 1}" style="border: 1px solid #E3EBF7; background: #FFFFFF; border-radius: 999px; padding: 3px 10px; font-size: 12px">${p.pinned ? "Lepas" : "Sematkan"}</button><button type="button" data-live="del" data-id="${p.id}" style="border: 1px solid #F5C2C2; background: #FFFFFF; color: #991B1B; border-radius: 999px; padding: 3px 10px; font-size: 12px">Hapus</button></span>$1${esc(p.body)}$2`),
          )
          .join("")
      : emptyRow(L ? "Belum ada pembaruan. Tulis pembaruan pertama di atas." : "Belum ada live blog. Tekan “Mulai live blog” untuk membuka liputan langsung.");
    h = h.slice(0, rows[0]!.start) + built + h.slice(rows[rows.length - 1]!.end);
  }
  h = h.replace('<button role="switch" aria-checked="false" aria-label="Sematkan"', '<button type="button" role="switch" aria-checked="false" aria-label="Sematkan" data-live-pin');
  h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Mulai live blog<)/, `$1 data-live="start"$2`);
  h = h.replace(/(<(?:button|a)[^>]*)(>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Kirim pembaruan<)/, `$1 data-live="post" data-id="${L?.id ?? ""}"$2`);
  h = h.replace(/<textarea([^>]*)>[^<]*<\/textarea>/, `<textarea$1 data-live="body" placeholder="Tulis pembaruan…"></textarea>`);
  // Riwayat breaking.
  const hist = blocks(h, '<div style="display: grid; grid-template-columns:').filter((r) => r.html.includes(" · Rina") || r.html.includes(" · Andi"));
  if (hist.length) {
    const tpl = hist[hist.length - 1]!.html;
    const built = st.breaking.length
      ? st.breaking
          .map((b) =>
            tpl
              .replace(/>(The Fed beri sinyal pangkas bunga|OJK bekukan izin aplikasi investasi X|BI tahan suku bunga di 6,00%)</, `><a href="/admin/tulis?id=${b.id}" style="color: inherit">${esc(b.title)}</a><`)
              .replace(/>\d+ Okt \d\d:\d\d · \w+</, `>${b.published_at ? esc(fmtDate(b.published_at, true)) : "—"} · ${esc(b.author)}<`)
              .replace(/>\d+,\d rb</, `>${compact(b.views)}<`)
              .replace(/<span style="display: inline-flex[^"]*">(Tayang|Selesai)<\/span>/, pill(b.active ? "Tayang" : "Selesai", b.active ? "red" : "gray")),
          )
          .join("")
      : emptyRow("Belum ada breaking dalam 30 hari terakhir.");
    h = h.slice(0, hist[0]!.start) + built + h.slice(hist[hist.length - 1]!.end);
  }
  return h;
}

// ======================================================================= newsletter (admin)
export interface NLState {
  stats: { active: number; new_7d: number; unsubscribed: number; members: number };
  subscribers: { id: string; email: string; lists: string[]; status: string; source: string; member: boolean; created_at: string }[];
  issues: { id: string; list: string; subject: string; status: string; recipients: number; failed: number; created_at: string; sent_at: string | null }[];
  mail_ready: boolean;
}
export function newsletterPanel(st: NLState, recent: { id: string; title: string }[]): string {
  const card = (t: string, v: string, s: string) => `<section style="flex: 1 1 160px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 20px; padding: 16px; display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; color: #5F6B7D">${esc(t)}</span><strong style="font-size: 26px; font-weight: 500">${esc(v)}</strong><span style="font-size: 12px; color: #5F6B7D">${esc(s)}</span></section>`;
  const issues = st.issues.length
    ? st.issues.map((i) => `<div style="display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid #E3EBF7"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><strong style="font-weight: 500">${esc(i.subject)}</strong><span style="font-size: 12px; color: #5F6B7D">${esc(i.list)} · ${esc(fmtDate(i.sent_at ?? i.created_at, true))}${i.status === "sent" ? ` · ${num(i.recipients)} terkirim${i.failed ? `, ${num(i.failed)} gagal` : ""}` : ""}</span></span>${i.status === "sent" ? pill("Terkirim", "green") : `<button type="button" data-nl="send" data-id="${i.id}" style="border: 0; border-radius: 999px; padding: 8px 14px; background: #2F74EB; color: #FFFFFF; font-size: 13px">Kirim</button>`}</div>`).join("")
    : emptyRow("Belum ada edisi.");
  const subs = st.subscribers.length
    ? st.subscribers.map((s) => `<div style="display: grid; grid-template-columns: 1.6fr 1fr .8fr .8fr; gap: 12px; padding: 10px 0; border-top: 1px solid #E3EBF7; font-size: 13px"><span style="overflow: hidden; text-overflow: ellipsis">${esc(s.email)}</span><span>${esc(s.lists.join(", "))}</span><span>${s.member ? "Akun" : "Tamu"} · ${esc(s.source)}</span><span>${pill(s.status === "active" ? "Aktif" : "Berhenti", s.status === "active" ? "green" : "gray")}</span></div>`).join("")
    : emptyRow("Belum ada pelanggan newsletter.");
  const opts = recent.map((a) => `<label style="display: flex; gap: 8px; align-items: flex-start; font-size: 13px; padding: 4px 0"><input type="checkbox" data-nl="article" value="${a.id}" style="margin-top: 3px"><span>${esc(a.title)}</span></label>`).join("");
  return `<div data-nl-panel style="display: flex; flex-direction: column; gap: 18px; padding: 4px 0 24px">
<div style="display: flex; flex-wrap: wrap; gap: 12px">${card("Pelanggan aktif", num(st.stats.active), `+${num(st.stats.new_7d)} dalam 7 hari`)}${card("Punya akun", num(st.stats.members), "Pelanggan yang juga pengguna")}${card("Berhenti", num(st.stats.unsubscribed), "Total berhenti berlangganan")}${card("Edisi terkirim", num(st.issues.filter((i) => i.status === "sent").length), st.mail_ready ? "Email transaksional aktif" : "Email belum dikonfigurasi")}</div>
<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px; display: flex; flex-direction: column; gap: 12px"><h2 style="margin: 0; font-size: 18px; font-weight: 700">Edisi baru</h2>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">Daftar<select data-nl="list" style="min-height: 44px; border-radius: 14px; border: 1px solid #E3EBF7; padding: 0 12px; font-size: 14px"><option value="daily">Harian</option><option value="crypto">Crypto Mingguan</option><option value="macro">Makro &amp; Kebijakan</option><option value="breaking">Breaking</option><option value="plus">Pelanggan Plus</option></select></label>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">Subjek<input data-nl="subject" maxlength="200" placeholder="Ringkasan pasar pagi ini" style="min-height: 44px; border-radius: 14px; border: 1px solid #E3EBF7; padding: 0 12px; font-size: 14px"></label>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">Pengantar<textarea data-nl="intro" rows="3" style="border-radius: 14px; border: 1px solid #E3EBF7; padding: 10px 12px; font-size: 14px; font-family: inherit"></textarea></label>
<div style="display: flex; flex-direction: column; gap: 2px"><span style="font-size: 13px; color: #5F6B7D">Artikel (maks. 12)</span>${opts || '<span style="font-size: 13px; color: #9AA6B8">Belum ada artikel terbit.</span>'}</div>
<div style="display: flex; gap: 10px; flex-wrap: wrap"><button type="button" data-nl="save" style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; font-size: 14px">Simpan draf</button><button type="button" data-nl="save-send" class="ob-anim" style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 0; background: linear-gradient(110deg, #2563EB 0%, #4285F4 35%, #63A4FA 55%, #4285F4 75%, #2563EB 100%); color: #FFFFFF; font-size: 14px">Kirim sekarang</button></div></section>
<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px"><h2 style="margin: 0 0 6px; font-size: 18px; font-weight: 700">Edisi</h2>${issues}</section>
<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px"><h2 style="margin: 0 0 6px; font-size: 18px; font-weight: 700">Pelanggan terbaru</h2>${subs}</section></div>`;
}

// ======================================================================= laporan
export interface ReportState {
  revenue: { day: string; value: number }[];
  signups: { day: string; value: number }[];
  published: { day: string; value: number }[];
  by_plan: { name: string; value: number }[];
  top_articles: { name: string; value: number; extra?: string }[];
  top_campaigns: { name: string; value: number; extra?: string }[];
  totals: { revenue: number; invoices_paid: number; invoices_open: number; subscribers: number; signups: number; published: number; views: number; ad_impressions: number; ad_clicks: number };
}
function seriesStats(series: { day: string; value: number }[], fmt: (n: number) => string): { total: string; peak: string; avg: string } {
  const total = series.reduce((s, x) => s + x.value, 0);
  const peak = series.reduce((best, x) => (x.value > best.value ? x : best), series[0] ?? { day: "—", value: 0 });
  const avg = series.length ? total / series.length : 0;
  return {
    total: fmt(total),
    peak: peak.value ? `${fmt(peak.value)} · ${peak.day.slice(5)}` : "—",
    avg: fmt(Math.round(avg * 10) / 10),
  };
}
export function reportsPanel(r: ReportState): string {
  const t = r.totals;
  const card = (k: string, v: string, s: string) => `<section style="flex: 1 1 180px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 20px; padding: 16px; display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; color: #5F6B7D">${esc(k)}</span><strong style="font-size: 24px; font-weight: 500">${esc(v)}</strong><span style="font-size: 12px; color: #5F6B7D">${esc(s)}</span></section>`;
  const chart = (title: string, sub: string, body: string) => `<section style="flex: 1 1 320px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px; display: flex; flex-direction: column; gap: 10px"><span style="display: flex; flex-direction: column; gap: 2px"><h2 style="margin: 0; font-size: 17px; font-weight: 700">${esc(title)}</h2><span style="font-size: 12px; color: #5F6B7D">${esc(sub)}</span></span>${body}</section>`;
  const metricCards = (title: string, sub: string, series: { day: string; value: number }[], fmt: (n: number) => string) => {
    const s = seriesStats(series, fmt);
    return chart(
      title,
      sub,
      `<div style="display: flex; flex-wrap: wrap; gap: 10px">${card("Total 30 hari", s.total, "Akumulasi")}${card("Puncak harian", s.peak, "Nilai tertinggi")}${card("Rata-rata/hari", s.avg, "30 hari terakhir")}</div>`,
    );
  };
  const list = (rows: { name: string; value: number; extra?: string }[], fmt: (x: { name: string; value: number; extra?: string }) => string, empty: string) =>
    rows.length ? rows.map((x) => `<div style="display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-top: 1px solid #E3EBF7; font-size: 14px"><span style="min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">${esc(x.name)}</span><strong style="font-weight: 500; flex: none">${esc(fmt(x))}</strong></div>`).join("") : emptyRow(empty);
  const ctr = t.ad_impressions ? ((t.ad_clicks / t.ad_impressions) * 100).toFixed(2).replace(".", ",") : "0";
  return `<div data-report style="display: flex; flex-direction: column; gap: 18px; padding: 4px 0 24px">
<div style="display: flex; flex-wrap: wrap; gap: 12px">${card("Pendapatan 30 hari", rp(t.revenue), `${num(t.invoices_open)} invoice menunggu bayar`)}${card("Pelanggan Plus aktif", num(t.subscribers), r.by_plan.map((p) => `${p.name} ${p.value}`).join(" · ") || "Belum ada")}${card("Pendaftar 30 hari", num(t.signups), "Akun baru")}${card("Artikel terbit 30 hari", num(t.published), `${compact(t.views)} total pageview`)}${card("Iklan", `${compact(t.ad_impressions)} tayang`, `${num(t.ad_clicks)} klik · CTR ${ctr}%`)}</div>
<div style="display: flex; flex-wrap: wrap; gap: 14px">${metricCards("Pendapatan harian", "Invoice lunas (termasuk PPN), WIB", r.revenue, rp)}${metricCards("Pendaftar harian", "Akun baru per hari", r.signups, num)}${metricCards("Artikel terbit", "Per hari", r.published, num)}</div>
<div style="display: flex; flex-wrap: wrap; gap: 14px">${chart("Artikel terpopuler", "Pageview sejak terbit", list(r.top_articles, (x) => compact(x.value), "Belum ada data."))}${chart("Kampanye iklan", "Tayangan · klik", list(r.top_campaigns, (x) => `${compact(x.value)} · ${x.extra ?? 0} klik`, "Belum ada kampanye."))}${chart("Paket Plus", "Langganan aktif", list(r.by_plan, (x) => num(x.value), "Belum ada pelanggan."))}</div></div>`;
}

// ======================================================================= cari & notifikasi staf
export interface AdminHit {
  kind: "article" | "user" | "symbol";
  id: string;
  title: string;
  sub: string;
  href: string;
}
export function searchPanel(q: string, hits: AdminHit[]): string {
  const group = (kind: AdminHit["kind"], label: string) => {
    const l = hits.filter((x) => x.kind === kind);
    if (!l.length) return "";
    return `<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 18px"><h2 style="margin: 0 0 6px; font-size: 16px; font-weight: 700">${label} <span style="font-weight: 400; color: #5F6B7D">${l.length}</span></h2>${l.map((x) => `<a href="${esc(x.href)}" style="display: flex; flex-direction: column; gap: 2px; padding: 10px 0; border-top: 1px solid #E3EBF7; color: inherit"><strong style="font-weight: 500">${esc(x.title)}</strong><span style="font-size: 12px; color: #5F6B7D">${esc(x.sub)}</span></a>`).join("")}</section>`;
  };
  const body = hits.length ? group("article", "Artikel") + group("user", "Pengguna") + group("symbol", "Simbol") : emptyRow(q ? `Tidak ada hasil untuk “${q}”.` : "Ketik kata kunci untuk mencari artikel, pengguna, atau simbol.");
  return `<div data-search-panel style="display: flex; flex-direction: column; gap: 14px; padding: 4px 0 24px"><form action="/admin/cari/hasil" method="get" style="display: flex; gap: 10px"><input name="q" value="${esc(q)}" placeholder="Cari artikel, pengguna, simbol…" autofocus style="flex: 1; min-height: 48px; border-radius: 999px; border: 1px solid #E3EBF7; padding: 0 18px; font-size: 15px"><button type="submit" style="min-height: 48px; padding: 0 22px; border-radius: 999px; border: 0; background: #2F74EB; color: #FFFFFF; font-size: 14px">Cari</button></form>${body}</div>`;
}

export interface FeedItem {
  kind: string;
  title: string;
  body: string;
  action?: string;
  href?: string;
  urgent: boolean;
  at: string;
}
const KIND_LABEL: Record<string, [string, Parameters<typeof pill>[1]]> = { content: ["Konten", "blue"], market: ["Data pasar", "orange"], ads: ["Iklan", "yellow"], comments: ["Komentar", "red"], users: ["Pengguna", "lime"], system: ["Sistem", "gray"] };
export function feedPanel(items: FeedItem[], kind: string): string {
  const list = items.filter((x) => kind === "all" || x.kind === kind);
  const tabs = [["all", "Semua"], ["content", "Konten"], ["market", "Data pasar"], ["ads", "Iklan"], ["comments", "Komentar"], ["users", "Pengguna"], ["system", "Sistem"]]
    .map(([k, l]) => `<a href="/admin/notifikasi?tipe=${k}" style="flex: none; min-height: 38px; display: flex; align-items: center; padding: 0 14px; border-radius: 999px; border: 1px solid ${k === kind ? "#4285F4" : "#E3EBF7"}; background: ${k === kind ? "#EEF5FF" : "#FFFFFF"}; color: ${k === kind ? "#2F74EB" : "#0B0B0F"}; font-size: 13px">${esc(l!)} ${num(items.filter((x) => k === "all" || x.kind === k).length)}</a>`)
    .join("");
  const rows = list.length
    ? list.map((x) => {
        const [lab, tone] = KIND_LABEL[x.kind] ?? ["Sistem", "gray"];
        return `<div style="display: flex; gap: 12px; padding: 14px 0; border-top: 1px solid #E3EBF7${x.urgent ? "; background: #FFFBF5" : ""}"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px"><span style="display: flex; gap: 8px; align-items: center">${pill(lab, tone)}<span style="font-size: 12px; color: #9AA6B8">${esc(ago(x.at))}</span></span><strong style="font-weight: 500">${esc(x.title)}</strong>${x.body ? `<span style="font-size: 13px; color: #5F6B7D">${esc(x.body)}</span>` : ""}</span>${x.href ? `<a href="${esc(x.href)}" style="flex: none; align-self: center; min-height: 38px; display: flex; align-items: center; padding: 0 14px; border-radius: 999px; border: 1px solid #E3EBF7; font-size: 13px">${esc(x.action ?? "Buka")}</a>` : ""}</div>`;
      }).join("")
    : emptyRow("Semua beres. Tidak ada notifikasi untuk tipe ini.");
  return `<div data-feed style="display: flex; flex-direction: column; gap: 14px; padding: 4px 0 24px"><div class="scroll-x" style="display: flex; gap: 8px; overflow-x: auto">${tabs}</div><section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px">${rows}</section></div>`;
}

/**
 * Ganti isi utama halaman admin (di bawah baris judul) dengan panel data nyata.
 * Header, navigasi samping, dan baris judul desain tetap dipakai.
 */
export function replaceBody(html: string, panel: string, opt: { subtitle?: string; actions?: string } = {}): string {
  const h1 = html.indexOf("<h1");
  if (h1 < 0) return html;
  const rowStart = html.lastIndexOf('<div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">', h1);
  const wrapStart = html.lastIndexOf("max-width: 1400px", rowStart);
  if (rowStart < 0 || wrapStart < 0) return html;
  const wrapOpen = html.lastIndexOf("<", wrapStart);
  const tag = /^<([a-z]+)/.exec(html.slice(wrapOpen))?.[1] ?? "div";
  const rowEnd = closeOf(html, rowStart);
  const wrapEnd = closeOf(html, wrapOpen, tag);
  let row = html.slice(rowStart, rowEnd);
  if (opt.subtitle !== undefined) row = row.replace(/(<\/h1><span style="font-size: 15px; color: #5F6B7D">)[^<]*(<\/span>)/, `$1${esc(opt.subtitle)}$2`);
  if (opt.actions !== undefined) row = row.replace(/(<span style="margin-left: auto; display: flex; flex-wrap: wrap; gap: 10px">)[\s\S]*(<\/span><\/div>)$/, `$1${opt.actions}$2`);
  return html.slice(0, rowStart) + row + panel + html.slice(wrapEnd - `</${tag}>`.length);
}

// ======================================================================= pengaturan
export interface SettingsState {
  env: string;
  site_url: string;
  api_url: string;
  tax_rate: number;
  integrations: { key: string; name: string; ok: boolean; detail: string; notify_url?: string }[];
}
export interface MigrationState {
  configured: boolean;
  separate_connection?: boolean;
  schema?: string;
  applied_count?: number;
  latest?: string;
  pending?: string[];
  error?: string;
  last_run?: { at: string; trigger: string; applied: string[]; error?: string } | null;
}
/** Kartu migrasi database: versi terakhir, migrasi tertunda, galat terakhir, tombol jalankan. */
export function migrationCard(m: MigrationState | null): string {
  if (!m) return "";
  const pending = m.pending ?? [];
  const lastErr = m.last_run?.error || m.error || "";
  const ok = m.configured && !lastErr && pending.length === 0;
  const status = !m.configured ? pill("Belum dikonfigurasi", "orange") : lastErr ? pill("Gagal", "red") : pending.length ? pill(`${pending.length} tertunda`, "orange") : pill("Terbaru", "green");
  const kv = (k: string, v: string) => `<div style="display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid #E3EBF7; font-size: 14px"><span style="color: #5F6B7D">${esc(k)}</span><strong style="font-weight: 500; text-align: right; word-break: break-all">${esc(v)}</strong></div>`;
  const list = pending.length ? `<ul style="margin: 8px 0 0; padding-left: 18px; font-family: 'Roboto Mono', monospace; font-size: 13px; line-height: 1.7">${pending.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>` : "";
  const hint = lastErr && /izin DDL|must be owner|permission denied|42501/.test(lastErr)
    ? `<p style="margin: 10px 0 0; font-size: 13px; color: #5F6B7D">Role API tidak boleh mengubah skema. Tambahkan <code>MIGRATION_DATABASE_URL</code> (koneksi role pemilik, mis. <code>postgres</code> lewat pooler) di Environment Variables proyek <code>oceanpedia-api</code> di Vercel, redeploy, lalu klik Jalankan migrasi.</p>`
    : "";
  const run = m.last_run ? `${new Date(m.last_run.at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB · ${m.last_run.trigger === "admin" ? "manual" : "otomatis"}${m.last_run.applied.length ? ` · ${m.last_run.applied.length} diterapkan` : ""}` : "Belum pernah sejak instance ini dimulai";
  return `<section data-migrations style="flex: 1 1 100%; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 16px">
<div style="display: flex; align-items: center; gap: 12px; margin: 14px 0 4px"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Migrasi database</h2>${status}</div>
<p style="margin: 0 0 6px; font-size: 13px; color: #5F6B7D">Migrasi berjalan otomatis saat API Vercel dimulai. Bila ada yang tertunda atau gagal, jalankan dari sini tanpa laptop.</p>
${kv("Versi terakhir", m.latest ?? "—")}${kv("Sudah diterapkan", String(m.applied_count ?? 0))}${kv("Koneksi migrasi", m.separate_connection ? `MIGRATION_DATABASE_URL · schema ${m.schema || "bawaan"}` : "Sama dengan DATABASE_URL")}${kv("Jalan terakhir", run)}
${list}${lastErr ? `<p style="margin: 10px 0 0; padding: 12px 14px; border-radius: 14px; background: #FEF2F2; color: #B91C1C; font-size: 13px; word-break: break-word">${esc(lastErr)}</p>` : ""}${hint}
${m.configured ? `<div style="display: flex; gap: 10px; margin-top: 14px"><button type="button" data-mig="run" style="min-height: 44px; padding: 0 20px; border-radius: 999px; border: 0; background: ${ok ? "#E3EBF7" : "#2F74EB"}; color: ${ok ? "#0B0B0F" : "#FFFFFF"}; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer">${ok ? "Periksa ulang" : "Jalankan migrasi"}</button></div>` : ""}
</section>`;
}

export interface AuthorProfileState {
  author: { id: string; slug: string; name: string; title: string; bio?: string; avatar_url: string | null; verified: boolean };
  articles: { slug: string; title: string; published_at: string }[] | null;
  url: string;
}
/** Kartu "Profil penulis": data publik di /penulis/{slug}, disimpan ke tabel authors. */
export function authorProfileCard(p: AuthorProfileState | null): string {
  if (!p) return "";
  const a = p.author;
  const field = (label: string, input: string, hint = "") =>
    `<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">${esc(label)}${input}${hint ? `<span style="font-size: 12px; font-weight: 400; color: #5F6B7D">${hint}</span>` : ""}</label>`;
  const inp = (k: string, v: string, ph: string, max: number) =>
    `<input data-ap="${k}" value="${esc(v)}" maxlength="${max}" placeholder="${esc(ph)}" style="height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid #E3EBF7; font: inherit; font-size: 14px; font-weight: 400">`;
  const n = (p.articles ?? []).length;
  const avatar = a.avatar_url
    ? `<img src="${esc(a.avatar_url)}" alt="" style="width: 64px; height: 64px; border-radius: 999px; object-fit: cover">`
    : `<span style="width: 64px; height: 64px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700">${esc(a.name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase())}</span>`;
  return `<section data-author-profile style="flex: 1 1 100%; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 18px">
<div style="display: flex; align-items: center; gap: 12px; margin: 14px 0 4px"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Profil penulis</h2>${a.verified ? pill("Terverifikasi", "green") : pill("Kontributor", "gray")}</div>
<p style="margin: 0 0 14px; font-size: 13px; color: #5F6B7D">Tampil untuk pembaca di <a href="${esc(p.url)}" target="_blank" rel="noopener" style="color: #2F74EB">${esc(p.url.replace(/^https?:\/\//, ""))}</a> dan di setiap artikelmu · ${n >= 20 ? "20+" : n} artikel terbit.</p>
<div style="display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap">${avatar}
<div style="flex: 1 1 320px; display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px">
${field("Nama tampilan", inp("name", a.name, "Nama lengkap", 80))}
${field("Jabatan / keahlian", inp("title", a.title, "mis. Analis Saham", 80))}
${field("URL foto (https)", inp("avatar_url", a.avatar_url ?? "", "https://…", 500), "Unggah di Media, lalu tempel URL-nya. Kosongkan untuk inisial.")}
<label style="grid-column: 1 / -1; display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">Bio<textarea data-ap="bio" maxlength="600" rows="4" placeholder="Pengalaman, fokus liputan, jadwal tulisan rutin…" style="padding: 12px 14px; border-radius: 12px; border: 1px solid #E3EBF7; font: inherit; font-size: 14px; font-weight: 400; resize: vertical">${esc(a.bio ?? "")}</textarea><span style="font-size: 12px; font-weight: 400; color: #5F6B7D">Maks. 600 karakter.</span></label>
</div></div>
<div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap"><button type="button" data-ap="save" style="min-height: 44px; padding: 0 20px; border-radius: 999px; border: 0; background: #2F74EB; color: #FFFFFF; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer">Simpan profil</button><a href="/penulis/${encodeURIComponent(a.slug)}" target="_blank" rel="noopener" style="min-height: 44px; display: inline-flex; align-items: center; padding: 0 18px; border-radius: 999px; border: 1px solid #E3EBF7; color: #0B0B0F; font-size: 14px">Lihat profil publik</a></div>
</section>`;
}

/** Kartu "Mode pemeliharaan": sakelar di database, berlaku tanpa deploy (middleware web membacanya). */
export function maintenanceCard(m: (MaintenanceState & { active: boolean }) | null): string {
  if (!m) return "";
  const now = Date.now();
  const active = maintenanceActive(m, now);
  const when = untilLabel(m.until, now);
  const status = active ? pill(when ? `Aktif s.d. ${when}` : "Aktif", "orange") : m.enabled && m.until ? pill("Sudah berakhir", "gray") : pill("Mati", "green");
  // datetime-local diisi dalam WITA (UTC+8), terlepas dari zona waktu peramban.
  const wita = (iso: string) => new Date(Date.parse(iso) + 8 * 3600_000).toISOString().slice(0, 16);
  const val = m.until && Number.isFinite(Date.parse(m.until)) ? wita(m.until) : "";
  const inp = "height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid #E3EBF7; font: inherit; font-size: 14px; font-weight: 400";
  const btn = (k: string, label: string, primary: boolean) =>
    `<button type="button" data-mt="${k}" style="min-height: 44px; padding: 0 20px; border-radius: 999px; border: ${primary ? "0" : "1px solid #E3EBF7"}; background: ${primary ? "#2F74EB" : "#FFFFFF"}; color: ${primary ? "#FFFFFF" : "#0B0B0F"}; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer">${label}</button>`;
  return `<section data-maintenance style="flex: 1 1 100%; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 18px">
<div style="display: flex; align-items: center; gap: 12px; margin: 14px 0 4px"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Mode pemeliharaan</h2>${status}</div>
<p style="margin: 0 0 14px; font-size: 13px; color: #5F6B7D">Saat aktif, pengunjung halaman publik (desktop &amp; ponsel) melihat halaman pemeliharaan (HTTP 503). Panel admin dan API tetap jalan. Mati sendiri pada waktu selesai; perubahan berlaku dalam ±15 detik tanpa deploy.</p>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px">
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">Selesai pada (WITA)<input type="datetime-local" data-mt-until value="${esc(val)}" style="${inp}"><span style="font-size: 12px; font-weight: 400; color: #5F6B7D">Kosongkan bila belum tahu (aktif sampai dimatikan).</span></label>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">Pesan tambahan (opsional)<input data-mt-msg value="${esc(m.message)}" maxlength="280" placeholder="mis. Kami meningkatkan server data pasar." style="${inp}"></label>
</div>
<div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap">${btn("on", active ? "Simpan &amp; tetap aktif" : "Aktifkan", true)}${active ? btn("off", "Matikan sekarang", false) : ""}<a href="/" target="_blank" rel="noopener" style="min-height: 44px; display: inline-flex; align-items: center; padding: 0 18px; border-radius: 999px; border: 1px solid #E3EBF7; color: #0B0B0F; font-size: 14px">Lihat situs</a></div>
</section>`;
}

/** Kartu "Iklan Google (AdSense)": sakelar di database + status variabel lingkungan web. */
export function googleAdsCard(g: { enabled: boolean } | null): string {
  if (!g) return "";
  const client = adsenseClient();
  const cfg = adsenseConfig();
  const status = !client ? pill("Belum diatur", "gray") : !g.enabled ? pill("Dimatikan", "orange") : cfg ? pill("Aktif", "green") : pill("Menunggu ID unit", "yellow");
  const row = (k: string, v: string) => `<div style="display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-top: 1px solid #E3EBF7; font-size: 14px"><span style="color: #5F6B7D">${k}</span><strong style="font-weight: 500; text-align: right; word-break: break-all">${esc(v)}</strong></div>`;
  const btn = (on: boolean, label: string, primary: boolean) =>
    `<button type="button" data-gads="${on ? "on" : "off"}" style="min-height: 44px; padding: 0 20px; border-radius: 999px; border: ${primary ? "0" : "1px solid #E3EBF7"}; background: ${primary ? "#2F74EB" : "#FFFFFF"}; color: ${primary ? "#FFFFFF" : "#0B0B0F"}; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer">${label}</button>`;
  return `<section data-google-ads style="flex: 1 1 100%; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 18px">
<div style="display: flex; align-items: center; gap: 12px; margin: 14px 0 4px"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Iklan Google (AdSense)</h2>${status}</div>
<p style="margin: 0 0 10px; font-size: 13px; color: #5F6B7D">Iklan Google mengisi slot iklan yang tidak berisi kampanye langsung, di web dan tampilan ponsel. Tidak tampil untuk pelanggan Plus, panel admin, halaman akun, pembayaran, legal, developer, dan Aurora AI. ID penerbit &amp; ID unit diisi di variabel lingkungan Vercel (NEXT_PUBLIC_ADSENSE_CLIENT, NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY, opsional NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE) lalu redeploy. Sakelar di sini berlaku dalam ±1 menit tanpa deploy.</p>
${row("ID penerbit", client || "belum diisi")}${row("Unit display", cfg?.slot || "belum diisi")}${row("Unit tengah berita", cfg ? (cfg.slotArticle === cfg.slot ? "sama dengan display" : cfg.slotArticle) : "belum diisi")}${row("ads.txt", client ? "/ads.txt aktif" : "menunggu ID penerbit")}
<div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap">${g.enabled ? btn(false, "Matikan iklan Google", false) : btn(true, "Nyalakan iklan Google", true)}</div>
</section>`;
}

// ======================================================================= berita otomatis Aurora AI
export interface NewsBotState {
  settings: { enabled: boolean; per_hour: number; categories: string[]; publish: "auto" | "review" };
  stats: { last_hour: number; last_24h: number; rejected_24h: number; by_category_24h: Record<string, number>; tokens_in_24h: number; tokens_out_24h: number };
  items: { id: string; source_url: string; source_name: string; source_title: string; category: string; status: string; reason: string; article_slug: string | null; title: string | null; tokens_in: number; tokens_out: number; created_at: string }[];
  runs: { id: number; started_at: string; duration_ms: number; trigger: string; outcome: string; category: string; detail: string }[];
  sources: { name: string; category: string; feed: string; mixed: boolean }[];
  categories: string[];
  category_names: Record<string, string>;
  ai_ready: boolean;
  scheduler: { key_set: boolean; every_minutes: number };
}

const BOT_STATUS: Record<string, [string, "green" | "blue" | "orange" | "gray" | "red" | "yellow"]> = {
  published: ["Terbit", "green"],
  review: ["Menunggu tinjauan", "blue"],
  rejected: ["Ditolak cek fakta", "red"],
  duplicate: ["Duplikat", "gray"],
  skipped: ["Dilewati", "gray"],
  no_candidates: ["Tidak ada bahan", "yellow"],
  error: ["Galat", "orange"],
  busy: ["Sibuk", "gray"],
};

/** Kartu "Berita otomatis Aurora AI": sakelar, laju per jam, kategori, jalankan sekarang, log bahan & jalan. */
export function newsBotCard(n: NewsBotState | null): string {
  if (!n) return "";
  const s = n.settings;
  const status = !n.ai_ready ? pill("Kunci AI belum ada", "orange") : !n.scheduler.key_set ? pill("Penjadwal belum aktif", "orange") : s.enabled ? pill(`Aktif · ${s.per_hour} berita/jam`, "green") : pill("Mati", "gray");
  const btn = (k: string, label: string, primary: boolean) =>
    `<button type="button" data-nb="${k}" style="min-height: 44px; padding: 0 20px; border-radius: 999px; border: ${primary ? "0" : "1px solid #E3EBF7"}; background: ${primary ? "#2F74EB" : "#FFFFFF"}; color: ${primary ? "#FFFFFF" : "#0B0B0F"}; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer">${label}</button>`;
  const inp = "height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid #E3EBF7; font: inherit; font-size: 14px; font-weight: 400; background: #FFFFFF";
  const name = (c: string) => n.category_names[c] ?? c;
  const cats = n.categories
    .map((c) => `<label style="display: inline-flex; align-items: center; gap: 8px; padding: 8px 12px; border: 1px solid #E3EBF7; border-radius: 999px; font-size: 13px; cursor: pointer"><input type="checkbox" data-nb-cat value="${esc(c)}"${s.categories.includes(c) ? " checked" : ""}> ${esc(name(c))} <span style="color: #5F6B7D">${n.stats.by_category_24h[c] ?? 0}</span></label>`)
    .join("");
  const per = [1, 2, 3, 4, 6, 8, 12].map((v) => `<option value="${v}"${v === s.per_hour ? " selected" : ""}>${v} berita per jam</option>`).join("");
  const stat = (k: string, v: string) => `<div style="flex: 1 1 120px; padding: 12px 14px; border: 1px solid #E3EBF7; border-radius: 16px"><div style="font-size: 12px; color: #5F6B7D">${esc(k)}</div><div style="font-size: 20px; font-weight: 700; margin-top: 2px">${esc(v)}</div></div>`;
  const items = n.items.slice(0, 15).map((i) => {
    const [label, tone] = BOT_STATUS[i.status] ?? [i.status, "gray" as const];
    const head = i.article_slug ? `<a href="/berita/${encodeURIComponent(i.article_slug)}" target="_blank" rel="noopener" style="color: #0B0B0F; font-weight: 500">${esc(i.title ?? i.source_title)}</a>` : `<span style="font-weight: 500">${esc(i.source_title)}</span>`;
    return `<div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #E3EBF7"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px">${head}<span style="font-size: 12px; color: #5F6B7D">${esc(name(i.category))} · <a href="${esc(i.source_url)}" target="_blank" rel="noopener nofollow" style="color: #2F74EB">${esc(i.source_name)}</a> · ${esc(ago(i.created_at))}${i.reason ? ` · ${esc(i.reason.slice(0, 160))}` : ""}</span></span>${pill(label, tone)}</div>`;
  }).join("") || emptyRow("Belum ada bahan berita yang diproses.");
  const runs = n.runs.slice(0, 8).map((r) => {
    const [label, tone] = BOT_STATUS[r.outcome] ?? [r.outcome, "gray" as const];
    return `<div style="display: flex; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid #E3EBF7; font-size: 13px"><span style="flex: 1; min-width: 0; color: #3D4250; word-break: break-word">${esc(fmtDate(r.started_at, true))} · ${r.trigger === "admin" ? "manual" : "jadwal"} · ${esc((r.detail || r.category).slice(0, 200))}</span>${pill(label, tone)}</div>`;
  }).join("");
  const sources = [...new Set(n.sources.map((x) => x.name))].join(", ");
  const usd = (n.stats.tokens_in_24h * 0.3 + n.stats.tokens_out_24h * 2.5) / 1e6;
  return `<section data-newsbot style="flex: 1 1 100%; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 18px">
<div style="display: flex; align-items: center; gap: 12px; margin: 14px 0 4px"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Berita otomatis</h2>${status}</div>
<p style="margin: 0 0 14px; font-size: 13px; color: #5F6B7D">Robot berita menulis ulang berita dari sumber tepercaya (${esc(sources)}), memeriksa setiap angka dan klaim terhadap sumbernya, lalu menerbitkannya atas nama penulis <a href="/penulis/oceanpedia-internasional" target="_blank" rel="noopener" style="color: #2F74EB">Oceanpedia Internasional</a> dengan tautan sumber. Artikel yang gagal cek fakta tidak terbit. Penjadwal memeriksa tiap ${n.scheduler.every_minutes} menit dan memilih kategori yang berbeda dalam satu jam.</p>
<div style="display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 16px">${stat("Terbit 1 jam terakhir", String(n.stats.last_hour))}${stat("Terbit 24 jam", String(n.stats.last_24h))}${stat("Ditolak cek fakta 24 jam", String(n.stats.rejected_24h))}${stat("Perkiraan biaya AI 24 jam", `±US$${usd.toFixed(2)}`)}</div>
<div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px">
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">Laju terbit<select data-nb-per style="${inp}">${per}</select><span style="font-size: 12px; font-weight: 400; color: #5F6B7D">Target minimal; tiap berita dalam satu jam diambil dari kategori berbeda.</span></label>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500">Cara terbit<select data-nb-publish style="${inp}"><option value="auto"${s.publish === "auto" ? " selected" : ""}>Langsung terbit setelah lolos cek fakta</option><option value="review"${s.publish === "review" ? " selected" : ""}>Masuk antrean tinjau editor dulu</option></select><span style="font-size: 12px; font-weight: 400; color: #5F6B7D">Artikel AI ditandai label AI di daftar konten.</span></label>
</div>
<div style="display: flex; flex-direction: column; gap: 8px; margin-top: 14px"><span style="font-size: 13px; font-weight: 500">Kategori (angka = terbit 24 jam)</span><div style="display: flex; flex-wrap: wrap; gap: 8px">${cats}</div></div>
<div style="display: flex; gap: 10px; margin-top: 16px; flex-wrap: wrap">${btn("save", s.enabled ? "Simpan" : "Simpan &amp; aktifkan", true)}${s.enabled ? btn("off", "Matikan", false) : ""}${btn("run", "Tulis 1 berita sekarang", false)}${btn("feeds", "Cek sumber", false)}</div>
<div data-nb-out style="margin-top: 10px; font-size: 13px; color: #3D4250"></div>
<h3 style="margin: 18px 0 2px; font-size: 15px; font-weight: 700">Bahan berita terbaru</h3>${items}
${runs ? `<h3 style="margin: 18px 0 2px; font-size: 15px; font-weight: 700">Log penjadwal</h3>${runs}` : ""}
</section>`;
}

export function settingsPanel(st: SettingsState, mig: MigrationState | null = null, author: AuthorProfileState | null = null, maint: (MaintenanceState & { active: boolean }) | null = null, bot: NewsBotState | null = null, gads: { enabled: boolean } | null = null): string {
  const rows = st.integrations
    .map((x) => `<div style="display: flex; gap: 12px; align-items: center; padding: 14px 0; border-top: 1px solid #E3EBF7"><span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><strong style="font-weight: 500">${esc(x.name)}</strong><span style="font-size: 12px; color: #5F6B7D; word-break: break-all">${esc(x.detail || "—")}${x.notify_url ? ` · URL notifikasi: ${esc(x.notify_url)}` : ""}</span></span>${pill(x.ok ? "Terhubung" : "Belum dikonfigurasi", x.ok ? "green" : "orange")}</div>`)
    .join("");
  const kv = (k: string, v: string) => `<div style="display: flex; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid #E3EBF7; font-size: 14px"><span style="color: #5F6B7D">${esc(k)}</span><strong style="font-weight: 500; text-align: right; word-break: break-all">${esc(v)}</strong></div>`;
  return `<div data-settings style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start; padding: 4px 0 24px">
${maintenanceCard(maint)}${googleAdsCard(gads)}${newsBotCard(bot)}${authorProfileCard(author)}
<section style="flex: 2 1 420px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 10px"><h2 style="margin: 14px 0 4px; font-size: 18px; font-weight: 700">Integrasi</h2><p style="margin: 0 0 6px; font-size: 13px; color: #5F6B7D">Kunci API disimpan sebagai variabel lingkungan server (terenkripsi) dan tidak pernah ditampilkan di panel atau dikirim ke peramban.</p>${rows}</section>
<section style="flex: 1 1 280px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 10px"><h2 style="margin: 14px 0 4px; font-size: 18px; font-weight: 700">Platform</h2>${kv("Lingkungan", st.env)}${kv("Situs", st.site_url)}${kv("API", st.api_url)}${kv("PPN", `${Math.round(st.tax_rate * 100)}%`)}
<div style="display: flex; flex-direction: column; gap: 8px; padding: 14px 0"><a href="/admin/role" style="font-size: 14px; color: #2F74EB">Role &amp; izin staf →</a><a href="/admin/komentar" style="font-size: 14px; color: #2F74EB">Aturan moderasi komentar →</a><a href="/admin/pasar" style="font-size: 14px; color: #2F74EB">Peringatan data pasar →</a><a href="/admin/iklan" style="font-size: 14px; color: #2F74EB">Slot iklan →</a></div></section>${migrationCard(mig)}</div>`;
}

/** Hapus kartu contoh "STATE · …" (keadaan desain), karena konfirmasi kini nyata di tombol. */
export function removeStateDemos(html: string): string {
  let h = html;
  for (let guard = 0; guard < 10; guard++) {
    const i = h.indexOf(">STATE · ");
    if (i < 0) break;
    let start = h.lastIndexOf('<div style="display: flex; flex-wrap: wrap; gap: 20px">', i);
    const sec = h.lastIndexOf("<section", i);
    if (start < 0 || closeOf(h, start) < i) start = sec;
    if (start < 0) break;
    const tag = h.startsWith("<section", start) ? "section" : "div";
    h = h.slice(0, start) + h.slice(closeOf(h, start, tag));
  }
  return h;
}

// ======================================================================= halaman publik: Live, Short, Newsletter
export interface PublicLive {
  id: string;
  title: string;
  summary: string;
  status: string;
  created_at: string;
  posts: LivePostRow[];
}
export function bindLivePublic(html: string, L: PublicLive | null, app: boolean): string {
  let h = html;
  const T = "RDG Bank Indonesia Oktober 2026: BI Tahan Suku Bunga di 6,00%";
  if (!L) {
    h = h.split(T).join("Belum ada liputan langsung");
    h = h.replace(/>Diperbarui 1 menit lalu · 2,4 rb membaca</, ">Liputan langsung dibuka saat pasar bergerak cepat<");
  } else {
    h = h.split(T).join(esc(L.title));
    const last = L.posts.reduce((a, p) => (p.created_at > a ? p.created_at : a), L.created_at);
    h = h.replace(/>Diperbarui 1 menit lalu · 2,4 rb membaca</, `>Diperbarui ${esc(ago(last))} · ${L.posts.length} pembaruan<`);
    if (L.status !== "live") h = h.replace(/>LIVE</, ">SELESAI<");
  }
  // Linimasa: wadah pembaruan diganti seluruhnya.
  const first = h.indexOf(`<div style="position: relative; display: flex; flex-direction: column; gap: ${app ? 8 : 10}px; padding-bottom:`);
  if (first > 0) {
    const box = h.lastIndexOf("<div", first - 1);
    const end = closeOf(h, box);
    const open = h.slice(box, h.indexOf(">", box) + 1);
    const fs = app ? 15 : 17, ts = app ? 13 : 14, dot = app ? 12 : 14;
    const items = L && L.posts.length
      ? L.posts
          .map((p, i) => `<div style="position: relative; display: flex; flex-direction: column; gap: ${app ? 8 : 10}px; padding-bottom: ${i === L.posts.length - 1 ? 0 : app ? 22 : 28}px"><span style="position: absolute; left: -33px; top: ${app ? 4 : 5}px; width: ${dot}px; height: ${dot}px; border-radius: 999px; background: ${p.pinned || p.kind === "breaking" ? "#EF4444" : "#FFFFFF"}; border: 2.5px solid ${p.pinned || p.kind === "breaking" ? "#EF4444" : "#4285F4"}; box-sizing: border-box"></span><span style="display: flex; align-items: center; gap: 10px"><span style="font-family: 'Roboto Mono', monospace; font-size: ${ts}px; font-weight: 500; color: #2F74EB">${hm(p.created_at)}</span>${p.pinned ? pill("Disematkan", "red", 11) : ""}${p.kind === "breaking" ? pill("BREAKING", "red", 11) : ""}<span style="font-size: 12px; color: #9AA6B8">${esc(p.author)}</span></span>${p.kind === "quote" ? `<blockquote style="margin: 0; padding: 14px 18px; border-left: 4px solid #4285F4; border-radius: 0 16px 16px 0; background: #EEF5FF; font-size: ${fs}px; line-height: 1.5">${esc(p.body)}</blockquote>` : `<p style="margin: 0; font-size: ${fs}px; line-height: 1.65; white-space: pre-wrap">${esc(p.body)}</p>`}</div>`)
          .join("")
      : `<p style="margin: 0; font-size: 15px; color: #5F6B7D">${L ? "Pembaruan pertama segera hadir." : "Belum ada liputan langsung saat ini. Ikuti breaking news di beranda."}</p>`;
    h = h.slice(0, box) + open + items + "</div>" + h.slice(end);
  }
  return h;
}

export interface ShortRow {
  id: string;
  title: string;
  caption: string;
  video_url: string | null;
  cover_url: string | null;
  symbol: string | null;
  category: string | null;
  status?: string;
  views: number;
  duration_s: number;
  created_at: string;
  likes: number;
  comments: number;
  saves: number;
  shares: number;
  liked: boolean;
  saved: boolean;
}
export interface ShortComment {
  id: string;
  short_id: string;
  short_title?: string;
  user_name: string;
  user_email?: string;
  body: string;
  status: string;
  flag_reason?: string | null;
  mine: boolean;
  created_at: string;
  parent_id?: string;
}
export interface ShortCtx {
  loggedIn: boolean;
  me: string; // nama pengguna (untuk avatar kolom komentar)
  comments: ShortComment[];
  siteUrl: string;
}
const dur = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const SVGX = "(?:<svg(?:(?!<\\/svg>)[\\s\\S])*<\\/svg>)?";

/** Baris komentar short (dirender server; enhancer "shorts" menangani kirim/hapus). */
function shortCommentRows(list: ShortComment[], dark: boolean): string {
  if (!list.length) return `<p data-sh-empty style="margin: 0; font-size: 14px; color: #5F6B7D">Belum ada komentar. Jadilah yang pertama.</p>`;
  return threaded(list)
    .map(
      ({ c, reply }) =>
        `<div data-sh-comment="${esc(c.id)}"${reply ? " data-reply" : ""} style="display: flex; gap: 10px; align-items: flex-start${reply ? "; padding-left: 42px" : ""}"><span style="flex: none; width: 32px; height: 32px; border-radius: 999px; background: ${dark ? "#E5ECFF" : "#E5ECFF"}; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700">${esc(initials(c.user_name))}</span><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px"><span style="display: flex; gap: 6px; align-items: baseline; font-size: 13px"><strong style="font-weight: 500">${esc(c.user_name)}</strong><span style="color: #5F6B7D">· ${esc(ago(c.created_at))}</span>${c.mine ? `<button type="button" data-sh="comment-del" data-cid="${esc(c.id)}" style="margin-left: auto; border: 0; background: transparent; color: #B42318; font-size: 12px; cursor: pointer">Hapus</button>` : ""}</span><p style="margin: 0; font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-break: break-word">${esc(c.body)}</p><button type="button" data-sh="reply" data-id="${esc(c.parent_id || c.id)}" data-name="${esc(c.user_name)}" style="align-self: flex-start; border: 0; background: transparent; padding: 0; color: #2F74EB; font-size: 12px; font-weight: 500; cursor: pointer">Balas</button></div></div>`
    )
    .join("");
}

export function bindShorts(html: string, list: ShortRow[], sel: string, app: boolean, sc: ShortCtx = { loggedIn: false, me: "", comments: [], siteUrl: "" }): string {
  let h = html;
  const cur = list.find((x) => x.id === sel) ?? list[0];
  const T = "3 saham bank paling diburu asing pekan ini";
  const url = cur ? `${sc.siteUrl}/short?v=${cur.id}` : `${sc.siteUrl}/short`;
  const login = `/masuk?next=${encodeURIComponent(cur ? `/short?v=${cur.id}` : "/short")}`;
  if (!cur) {
    h = h.split(`>${T}<`).join(">Belum ada video<");
    h = h.replace(/>(Asing beli bersih[^<]*)</g, ">Video singkat seputar pasar akan tampil di sini.<");
    h = h.replace(/>0:23 \/ 0:58</, ">—<");
  } else {
    h = h.split(`>${T}<`).join(`>${esc(cur.title)}<`);
    h = h.replace(/>(Asing beli bersih[^<]*)</g, () => `>${shortCaption(cur.id, cur.caption || cur.title)}<`);
    h = h.replace(/>28 Okt 2026 · 12,4 rb ditonton</, `>${esc(fmtDate(cur.created_at))} · ${compact(cur.views)} ditonton<`);
    h = h.replace(/>0:23 \/ 0:58</, `>${dur(cur.duration_s)}<`);
    h = h.replace(/>Saham(<\/span><span style="font-size: 13px; color: #5F6B7D">)/, `>${esc(cur.category || "Ocean Short")}$1`);
    const md = shortMedia(cur.video_url, cur.cover_url);
    if (!app) {
      const player = shortPlayer(cur.id, md, false);
      if (player) h = h.replace(/<span style="position: absolute; left: 50%; top: 45%; transform: translate\(-50%, -50%\);[^"]*">▶<\/span>/, player);
      h = h.replace(/<img src="\/img\/news-1\.jpg"([^>]*border-radius: 28px[^>]*)>/, (_m, rest: string) => shortThumb(cur, rest));
    } else {
      // Aplikasi: video layar penuh menggantikan gambar contoh; tombol putar & progres nyata.
      // Lapisan media dibuat konteks tumpukan sendiri agar z-index pemutar tidak menutupi header,
      // tombol aksi (suka/komentar/bagikan/simpan), dan keterangan di atas video.
      h = h.replace('<div style="position: absolute; inset: 0; background: #0B0B0F">', '<div style="position: absolute; inset: 0; z-index: 0; isolation: isolate; background: #0B0B0F">');
      const player = shortPlayer(cur.id, md, true);
      h = h.replace(/<img src="\/img\/news-1\.jpg" alt="" style="position: absolute; inset: 0;[^"]*">/, player || (md.poster ? `<img src="${esc(md.poster)}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block">` : ""));
      // Gradasi tidak menghalangi sentuhan ke pemutar.
      h = h.replace('<span aria-hidden="true" style="position: absolute; inset: 0; background: linear-gradient(180deg,', '<span aria-hidden="true" style="pointer-events: none; position: absolute; inset: 0; background: linear-gradient(180deg,');
      const playBtn = /<div style="position: absolute; left: 50%; top: 46%; transform: translate\(-50%, -50%\); width: 76px;[^"]*" aria-hidden="true">(<svg[\s\S]*?<\/svg>)<\/div>/;
      const prog = /<span role="progressbar" aria-label="Posisi video" aria-valuenow="40"([^>]*)><span style="display: block; width: 40%;/;
      if (md.kind === "file") {
        h = h.replace(playBtn, (_m, svg: string) => `<button type="button" data-sh-play aria-label="Putar video" style="position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); width: 72px; height: 72px; border-radius: 999px; border: 0; background: rgba(11,11,15,.38); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; cursor: pointer; z-index: 2; transition: opacity .2s">${svg}</button>`);
        h = h.replace(prog, '<span role="progressbar" data-sh-prog aria-label="Posisi video" aria-valuenow="0"$1><span data-sh-bar style="display: block; width: 0%;');
      } else {
        // Pemutar platform / tanpa video: tombol putar & progres contoh disembunyikan.
        h = h.replace(playBtn, "");
        h = h.replace(/<div style="position: absolute; left: 20px; right: 20px; bottom: 30px; display: flex; align-items: center; gap: 10px; color: #FFFFFF; font-size: 11px">[\s\S]*?<\/span><\/span><span[^>]*>[^<]*<\/span><\/div>/, "");
      }
    }
  }
  const id = cur?.id ?? "";
  const n = (k: "likes" | "comments", v: number) => `<span data-sh-n="${k}">${compact(v)}</span>`;
  // Geser atas/bawah ala Reels: video sebelumnya & berikutnya dalam urutan daftar.
  const ix = cur ? list.findIndex((x) => x.id === cur.id) : -1;
  const prevId = ix > 0 ? list[ix - 1]!.id : "";
  const nextId = ix >= 0 && ix < list.length - 1 ? list[ix + 1]!.id : "";
  const nextVid = nextId ? shortMedia(list[ix + 1]!.video_url, null) : null;
  const meta = `<span data-sh-meta hidden data-prev="${esc(prevId)}" data-next="${esc(nextId)}" data-app="${app ? 1 : 0}" data-desk="${app ? 0 : 1}"${nextVid?.kind === "file" ? ` data-next-src="${esc(nextVid.src)}"` : ""} data-id="${esc(id)}" data-url="${esc(url)}" data-title="${esc(cur?.title ?? "Ocean Short")}" data-logged="${sc.loggedIn ? 1 : 0}" data-login="${esc(login)}" data-liked="${cur?.liked ? 1 : 0}" data-saved="${cur?.saved ? 1 : 0}" data-likes="${cur?.likes ?? 0}" data-comments="${cur?.comments ?? 0}"></span>`;
  h = h.replace(/>Maya Lestari</g, ">Redaksi OceanBird<").replace(/>ML</, ">OB<").replace(/>Analis Saham</, ">Ocean Short<");
  const rest = list.filter((x) => x.id !== cur?.id);
  if (!app) {
    // Desktop: tata letak feed video vertikal menggantikan seluruh isi <main> desain lama.
    const ms = h.indexOf('<main style="min-width: 0">');
    const me = ms >= 0 ? h.indexOf("</main>", ms) : -1;
    if (ms >= 0 && me > ms) return meta + h.slice(0, ms) + shortsDesktopMain(cur, ix >= 0 ? [...list.slice(ix + 1), ...list.slice(0, ix)] : rest, sc, login, prevId, nextId, n) + h.slice(me + 7);
  }
  if (!app) {
    // Aksi: suka, komentar, bagikan, simpan.
    h = h.replace(rx(`<a href="#"( style="[^"]*">${SVGX})Suka 1,2 rb</a>`), (_m, a: string) => `<a href="#" data-sh="like" aria-pressed="${cur?.liked ? "true" : "false"}"${a}Suka ${n("likes", cur?.likes ?? 0)}</a>`);
    h = h.replace(rx(`<a href="#"( style="[^"]*">${SVGX})86</a>`), (_m, a: string) => `<a href="#komentar" data-sh="goto-comments"${a}${n("comments", cur?.comments ?? 0)}</a>`);
    h = h.replace(rx(`<a href="#"( style="[^"]*">${SVGX})Bagikan</a>`), (_m, a: string) => `<a href="#" data-sh="share"${a}Bagikan</a>`);
    h = h.replace(rx(`<a href="#"( style="[^"]*">${SVGX})Simpan</a>(</div>)`), (_m, a: string, close: string) => {
      const form = sc.loggedIn
        ? `<form data-sh="comment-form" style="display: flex; gap: 8px"><input data-sh="comment" maxlength="1000" placeholder="Tulis komentar…" autocomplete="off" style="flex: 1; min-width: 0; min-height: 44px; border-radius: 999px; border: 1px solid #E3EAF4; padding: 0 16px; font-size: 14px; font-family: inherit"><button type="submit" data-sh="comment-send" style="flex: none; min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: #2F74EB; color: #FFFFFF; font-size: 14px; font-weight: 500; cursor: pointer">Kirim</button></form>`
        : `<a href="${esc(login)}" style="display: inline-flex; align-self: flex-start; min-height: 44px; align-items: center; padding: 0 18px; border-radius: 999px; border: 1px solid #E3EAF4; color: #2F74EB; font-size: 14px; font-weight: 500">Masuk untuk berkomentar</a>`;
      return `<a href="#" data-sh="save" aria-pressed="${cur?.saved ? "true" : "false"}"${a}<span data-sh-t="save">${cur?.saved ? "Tersimpan" : "Simpan"}</span></a>${close}${cur ? `<section id="komentar" style="display: flex; flex-direction: column; gap: 14px; padding-top: 6px"><h3 style="margin: 0; font-size: 18px; font-weight: 700">Komentar <span style="color: #5F6B7D; font-weight: 400">${n("comments", cur.comments)}</span></h3>${form}<div data-sh-list style="display: flex; flex-direction: column; gap: 16px">${shortCommentRows(sc.comments, false)}</div></section>` : ""}`;
    });
    // Penulis contoh → tanpa tombol ikuti; chip harga contoh → simbol short ini.
    h = h.replace(rx(`<a href="#" class="ob-anim"[^>]*>${SVGX}Ikuti</a>`), "");
    h = h.replace(/<div style="[^"]*"><a href="\/market\/BBCA"[\s\S]*?<\/a><a href="\/market\/BBCA"[\s\S]*?<\/a><\/div>/, cur?.symbol ? `<div style="display: flex; gap: 8px"><a href="/market/${encodeURIComponent(cur.symbol)}" style="padding: 8px 14px; border-radius: 999px; border: 1px solid #E3EAF4; font-size: 14px; font-weight: 500">${esc(cur.symbol)} · lihat harga</a></div>` : "");
    const nx = blocks(h, '<a href="#" style="display: flex; gap: 12px; align-items: center">', "a");
    if (nx.length) {
      const tpl = nx[0]!.html;
      const built = rest.slice(0, 3).map((s) => tpl.replace('href="#"', `href="/short?v=${s.id}"`).replace(/(<strong[^>]*>)[^<]*(<\/strong>)/, `$1${esc(s.title)}$2`).replace(/(<span style="font-size: 12px; color: #5F6B7D">)[^<]*(<)/, `$1${dur(s.duration_s)} · ${compact(s.views)}$2`).replace(/<img src="\/img\/news-\d\.jpg"([^>]*)>/, (_m, rest: string) => shortThumb(s, rest))).join("");
      h = h.slice(0, nx[0]!.start) + (built || '<span style="font-size: 13px; color: #5F6B7D">Belum ada video lain.</span>') + h.slice(nx[nx.length - 1]!.end);
    }
    const more = blocks(h, '<a href="#" style="position: relative; height: 340px;', "a");
    if (more.length) {
      const tpl = more[0]!.html;
      const built = rest.slice(3, 11).map((s) => tpl.replace('href="#"', `href="/short?v=${s.id}"`).replace(/>▶ \d:\d\d</, `>▶ ${dur(s.duration_s)}<`).replace(/(<strong[^>]*>)[^<]*(<\/strong>)/, `$1${esc(s.title)}$2`).replace(/<img src="\/img\/news-\d\.jpg"([^>]*)>/, (_m, rest: string) => shortThumb(s, rest))).join("");
      h = h.slice(0, more[0]!.start) + built + h.slice(more[more.length - 1]!.end);
      if (!built) h = h.replace(/<h2([^>]*)>Lainnya<\/h2>/, "<h2$1></h2>");
    }
  } else {
    // Aksi aplikasi ala TikTok / Reels / YouTube Shorts: ikon solid di kanan, angka di bawahnya.
    // Suka & simpan ditangani enhancer "shorts"; komentar & bagikan membuka lembar desain.
    const railStart = h.indexOf('<div style="position: absolute; right: 14px; bottom: 150px;');
    const railEnd = h.indexOf('<div style="position: absolute; left: 20px; right: 84px; bottom: 56px;', railStart);
    if (railStart >= 0 && railEnd > railStart) h = h.slice(0, railStart) + shortRail(cur, n) + "\n" + h.slice(railEnd);
    // Judul & keterangan: teks berbayang agar terbaca di video terang.
    h = h.replace(
      '<div style="position: absolute; left: 20px; right: 84px; bottom: 56px; display: flex; flex-direction: column; gap: 10px; color: #FFFFFF">',
      '<div data-sh-info style="position: absolute; left: 16px; right: 84px; bottom: 56px; z-index: 2; display: flex; flex-direction: column; gap: 8px; color: #FFFFFF; text-shadow: 0 1px 3px rgba(0,0,0,.55)">',
    );
    // Lembar bagikan: kanal nyata + tautan short ini.
    ([["f1", "wa"], ["f2", "tg"], ["f3", "x"], ["f4", "copy"]] as const).forEach(([f, ch]) => (h = h.replace(`<button onClick="{{ ${f} }}"`, `<button onClick="{{ ${f} }}" data-sh-share="${ch}"`)));
    h = h.replace(/>oceanpedia\.id\/berita\/ihsg-menguat-perbankan</, `>${esc(url.replace(/^https?:\/\//, ""))}<`);
    // Lembar komentar: komentar nyata, kirim lewat API.
    h = h.replace(/aria-label="Komentar 86"/, 'aria-label="Komentar"');
    h = h.replace(/(<h2[^>]*>Komentar <span[^>]*>)86(<\/span>)/, (_m, a: string, b: string) => `${a}${n("comments", cur?.comments ?? 0)}${b}`);
    h = h.replace(/(<div class="ob-scroll" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 18px; padding: 4px 0">)[\s\S]*?(<\/div><div[^>]*>\s*<span[^>]*>)NA(<\/span>)/, (_m, a: string, b: string, c: string) => `${a.replace("<div ", "<div data-sh-list ")}${shortCommentRows(sc.comments, true)}${b}${esc(sc.me ? initials(sc.me) : "?")}${c}`);
    h = h.replace(/<input type="text" placeholder="Tulis komentar…"/, `<input type="text" data-sh="comment" maxlength="1000"${sc.loggedIn ? "" : ` data-login="${esc(login)}" readonly`} placeholder="${sc.loggedIn ? "Tulis komentar…" : "Masuk untuk berkomentar"}"`);
    h = h.replace(/<button aria-label="Kirim komentar" onClick="\{\{ f5 \}\}"/, '<button aria-label="Kirim komentar" data-sh="comment-send" onClick="{{ f5 }}"');
    h = h.replace(
      /<a href="\/penulis\/maya-lestari"[^>]*>[\s\S]*?<\/a>/,
      '<span style="display: flex; align-items: center; gap: 8px"><span style="flex: none; width: 34px; height: 34px; border-radius: 999px; background: #FFFFFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; text-shadow: none; box-shadow: 0 1px 4px rgba(0,0,0,.35)">OB</span><strong style="font-size: 15px; font-weight: 600">@oceanbird</strong></span>',
    );
    h = h.replace(/<span style="display: flex; gap: 8px"><a href="\/market\/BBCA"[\s\S]*?<\/span>/, cur?.symbol ? `<span style="display: flex; gap: 8px"><a href="/market/${encodeURIComponent(cur.symbol)}" style="padding: 5px 10px; border-radius: 999px; background: rgba(255,255,255,.2); font-size: 12px; font-weight: 500">${esc(cur.symbol)}</a></span>` : "");
  }
  // Short diterbitkan redaksi: tautan penulis contoh → profil Redaksi OceanBird.
  h = h.split('href="/penulis/maya-lestari"').join('href="/penulis/redaksi"');
  // Data contoh desain: tab kategori (tidak berfungsi) & foto contoh tanpa video.
  h = h.replace(/<div style="margin: 20px 0"><div role="tablist" class="ob-scroll"[^>]*>[\s\S]*?<\/div><\/div>/, "");
  h = h.replace(/<img src="\/img\/news-\d\.jpg"([^>]*)>/g, (_m, rest: string) => `<span aria-hidden="true" style="${/style="([^"]*)"/.exec(rest)?.[1] ?? ""}; background: linear-gradient(160deg, #1E293B, #0B0B0F)"></span>`);
  return meta + h;
}

const RAIL_ICON = {
  like: '<path d="M12 20.6s-7.6-4.6-9.4-9.3C1.4 8 3.6 4.4 7.2 4.4c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.6 0 5.8 3.6 4.6 6.9-1.8 4.7-9.4 9.3-9.4 9.3z"/>',
  comment: '<path d="M12 3.4c-5.1 0-9.2 3.5-9.2 7.8 0 2.4 1.3 4.6 3.4 6l-.7 3.2c-.1.6.5 1 1 .7l3.7-2.1c.6.1 1.2.2 1.8.2 5.1 0 9.2-3.5 9.2-7.8S17.1 3.4 12 3.4z"/><circle cx="8" cy="11.2" r="1.25" fill="#0B0B0F" fill-opacity=".55"/><circle cx="12" cy="11.2" r="1.25" fill="#0B0B0F" fill-opacity=".55"/><circle cx="16" cy="11.2" r="1.25" fill="#0B0B0F" fill-opacity=".55"/>',
  share: '<path d="M13.4 4.5c0-.7.8-1 1.3-.6l7 6.4c.4.4.4.9 0 1.3l-7 6.4c-.5.4-1.3.1-1.3-.6v-3.3c-4.9 0-8.1 1.5-10.4 4.9.6-5.4 3.6-9.7 10.4-10.4z"/>',
  save: '<path d="M6.6 3.4h10.8c.9 0 1.6.7 1.6 1.6v15.2c0 .7-.8 1.1-1.3.7L12 16.7l-5.7 4.2c-.5.4-1.3 0-1.3-.7V5c0-.9.7-1.6 1.6-1.6z"/>',
};

/** Kolom aksi Short aplikasi: ikon solid berbayang di lingkaran gelap transparan agar terlihat di video terang. */
function shortRail(cur: ShortRow | undefined, n: (k: "likes" | "comments", v: number) => string): string {
  const btn = (attrs: string, icon: string, label: string) =>
    `<button type="button" ${attrs} style="display: flex; flex-direction: column; align-items: center; gap: 5px; border: 0; padding: 0; background: transparent; color: #FFFFFF; font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1; text-shadow: 0 1px 3px rgba(0,0,0,.6); cursor: pointer; -webkit-tap-highlight-color: transparent"><span data-ic style="width: 48px; height: 48px; border-radius: 999px; background: rgba(11,11,15,.32); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; transition: color .2s, transform .15s"><svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="filter: drop-shadow(0 1px 2px rgba(0,0,0,.45))">${icon}</svg></span>${label}</button>`;
  return `<div data-sh-rail style="position: absolute; right: 10px; bottom: 140px; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 16px">${[
    btn(`data-sh="like" aria-label="Suka" aria-pressed="${cur?.liked ? "true" : "false"}"`, RAIL_ICON.like, n("likes", cur?.likes ?? 0)),
    btn('aria-haspopup="dialog" onClick="{{ open_comment }}" aria-label="Komentar"', RAIL_ICON.comment, n("comments", cur?.comments ?? 0)),
    btn('onClick="{{ open_share }}" aria-label="Bagikan"', RAIL_ICON.share, "Bagikan"),
    btn(`data-sh="save" aria-label="Simpan" aria-pressed="${cur?.saved ? "true" : "false"}"`, RAIL_ICON.save, `<span data-sh-t="save">${cur?.saved ? "Tersimpan" : "Simpan"}</span>`),
  ].join("")}</div>`;
}

// ======================================================================= Beranda: Ocean Short
/**
 * Bagian Ocean Short di beranda (web & aplikasi) memakai video nyata dari dashboard redaksi:
 * kartu video & lingkaran "story" membuka halaman detail /short?v=… (pemutar layar penuh, geser atas/bawah).
 * Tanpa video yang tayang, bagian ini disembunyikan (tidak ada data contoh).
 */
export function bindHomeShorts(html: string, list: ShortRow[], app: boolean): string {
  let h = html;
  const label = (s: ShortRow) => {
    const t = (s.symbol || s.category || s.title || "Short").trim();
    const a = Array.from(t);
    return a.length > 10 ? `${a.slice(0, 9).join("")}…` : t;
  };
  const card = (tpl: string, s: ShortRow) =>
    tpl
      .replace('href="/short"', `href="/short?v=${esc(s.id)}"`)
      .replace(/<img src="[^"]*"([^>]*)>/, (_m, rest: string) => shortThumb(s, rest))
      .replace(/(<\/svg>)\d+:\d\d(<\/span>)/, `$1${dur(s.duration_s || 0)}$2`)
      .replace(/>▶ \d+:\d\d</, `>▶ ${dur(s.duration_s || 0)}<`)
      .replace(/(<span data-vd>)\d+:\d\d(<\/span>)/, `$1${dur(s.duration_s || 0)}$2`)
      .replace(/(<strong[^>]*>)[^<]*(<\/strong>)/, `$1${esc(s.title)}$2`);

  // Kartu video (aplikasi: geser horizontal; web: baris 5 kartu tinggi ala "tonton" dengan tombol putar + durasi).
  const cardStart = app ? '<a href="/short" style="position: relative; flex: none; width: 140px; height: 230px;' : '<a href="/short" class="vc" style="position: relative; display: block; height: 300px;';
  const cards = blocks(h, cardStart, "a");
  if (cards.length) {
    const head = h.lastIndexOf('<div style="display: flex; align-items: center; justify-content: space-between;', h.lastIndexOf(app ? ">Short</h2>" : "Ocean Short</h2>", cards[0]!.start));
    if (!list.length) {
      // Sembunyikan judul + daftar kartu.
      let end = cards[cards.length - 1]!.end;
      if (h.startsWith("</div>", end)) end += 6;
      if (head >= 0) h = h.slice(0, head) + h.slice(end);
    } else {
      const n = app ? Math.min(list.length, 10) : Math.min(list.length, 5);
      const built = list.slice(0, n).map((s) => card(cards[0]!.html, s)).join("");
      h = h.slice(0, cards[0]!.start) + built + h.slice(cards[cards.length - 1]!.end);
    }
  }
  if (app) {
    // Lingkaran story yang mengarah ke Short → video nyata (label: simbol/kategori/judul).
    const st = blocks(h, '<a href="/short" style="flex: none; width: 70px;', "a");
    if (st.length) {
      const built = list.slice(0, Math.max(st.length, 6)).map((s) =>
        st[0]!.html
          .replace('href="/short"', `href="/short?v=${esc(s.id)}" aria-label="${esc(s.title)}"`)
          .replace(/<img src="[^"]*"([^>]*)>/, (_m, rest: string) => shortThumb(s, rest))
          .replace(/(white-space: nowrap">)[^<]*(<\/span><\/a>)$/, `$1${esc(label(s))}$2`),
      ).join("");
      // Story terpisah satu sama lain (bukan berurutan) → ganti satu per satu, sisanya dihapus.
      let out = "", from = 0;
      st.forEach((b, i) => {
        out += h.slice(from, b.start) + (i === 0 ? built : "");
        from = b.end;
      });
      h = out + h.slice(from);
    }
  }
  return h;
}

// ======================================================================= admin: Ocean Short
export function shortsAdminPanel(list: ShortRow[], comments: ShortComment[], filter: string, canApprove = false): string {
  const sum = (k: "views" | "likes" | "comments" | "saves" | "shares") => list.reduce((a, s) => a + (s[k] ?? 0), 0);
  const card = (t: string, v: string, sub: string) => `<section style="flex: 1 1 150px; background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 20px; padding: 16px; display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; color: #5F6B7D">${esc(t)}</span><strong style="font-size: 24px; font-weight: 500">${esc(v)}</strong><span style="font-size: 12px; color: #5F6B7D">${esc(sub)}</span></section>`;
  const inp = (k: string, label: string, ph = "", extra = "") => `<label style="flex: 1 1 220px; display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">${label}<input data-shf="${k}" placeholder="${esc(ph)}" ${extra} style="min-height: 44px; border-radius: 14px; border: 1px solid #E3EBF7; padding: 0 12px; font-size: 14px; color: #0B0B0F"></label>`;
  const btn = (act: string, id: string, label: string, tone: "blue" | "gray" | "red" = "gray") =>
    `<button type="button" data-sha="${act}" data-id="${esc(id)}" style="border: 1px solid ${tone === "red" ? "#F5C2C2" : tone === "blue" ? "#2F74EB" : "#E3EBF7"}; background: ${tone === "blue" ? "#2F74EB" : "#FFFFFF"}; color: ${tone === "red" ? "#991B1B" : tone === "blue" ? "#FFFFFF" : "#0B0B0F"}; border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer">${label}</button>`;
  const ST: Record<string, [string, "green" | "gray" | "orange" | "yellow"]> = { published: ["Tayang", "green"], draft: ["Draf", "orange"], review: ["Menunggu review", "yellow"], archived: ["Arsip", "gray"] };
  const waiting = list.filter((s) => s.status === "review");
  const rows = list.length
    ? list
        .map((s) => {
          const [lab, tone] = ST[s.status ?? "published"] ?? ["—", "gray"];
          const acts: string[] = [];
          if (canApprove) {
            if (s.status === "review") acts.push(btn("publish", s.id, "Setujui", "blue"), btn("draft", s.id, "Tolak"));
            else if (s.status !== "published") acts.push(btn("publish", s.id, "Tayangkan", "blue"));
            if (s.status === "published") acts.push(btn("draft", s.id, "Jadikan draf"));
          } else {
            if (s.status === "draft" || s.status === "archived") acts.push(btn("submit", s.id, "Ajukan"));
            if (s.status === "review" || s.status === "published") acts.push(btn("draft", s.id, "Jadikan draf"));
          }
          if (s.status !== "archived") acts.push(btn("archive", s.id, "Arsipkan", "red"));
          acts.push(btn("edit", s.id, "Edit"));
          acts.push(btn("delete", s.id, "Hapus", "red"));
          const actsHtml = acts.join("");
          const payload = esc(
            JSON.stringify({
              id: s.id,
              title: s.title,
              caption: s.caption ?? "",
              video_url: s.video_url ?? "",
              cover_url: s.cover_url ?? "",
              symbol: s.symbol ?? "",
              duration_s: s.duration_s ?? 0,
            }),
          );
          return `<div data-sh-row="${esc(s.id)}" data-sh-json="${payload}" style="display: flex; gap: 12px; align-items: center; padding: 12px 0; border-top: 1px solid #E3EBF7; flex-wrap: wrap"><span style="flex: none; width: 54px; height: 72px; border-radius: 10px; background: #0B0B0F ${s.cover_url ? `url('${esc(s.cover_url)}') center/cover` : ""}; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-size: 16px">${s.cover_url ? "" : "▶"}</span><span style="flex: 1 1 240px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><a href="/short?v=${esc(s.id)}" target="_blank" rel="noopener" style="font-weight: 500; color: #0B0B0F">${esc(s.title)}</a><span style="font-size: 12px; color: #5F6B7D">${esc(fmtDate(s.created_at, true))}${s.symbol ? ` · ${esc(s.symbol)}` : ""} · ${dur(s.duration_s)}${s.video_url ? "" : " · tanpa video"}</span><span style="font-size: 12px; color: #5F6B7D">${compact(s.views)} tayang · ${compact(s.likes)} suka · ${compact(s.comments)} komentar · ${compact(s.saves)} disimpan · ${compact(s.shares)} dibagikan</span></span>${pill(lab, tone)}<span style="display: flex; gap: 6px; flex-wrap: wrap">${actsHtml}</span></div>`;
        })
        .join("")
    : emptyRow("Belum ada Ocean Short. Buat yang pertama di atas.");
  const CS: Record<string, [string, "green" | "gray" | "orange" | "red"]> = { visible: ["Tampil", "green"], pending: ["Menunggu", "orange"], hidden: ["Disembunyikan", "gray"], flagged: ["Dilaporkan", "red"] };
  const tabs = [["", "Semua"], ["pending", "Menunggu"], ["visible", "Tampil"], ["hidden", "Disembunyikan"]]
    .map(([k, l]) => `<a href="/admin/short${k ? `?komentar=${k}` : ""}" style="padding: 6px 12px; border-radius: 999px; font-size: 13px; ${filter === k ? "background: #0B0B0F; color: #FFFFFF" : "border: 1px solid #E3EBF7; color: #0B0B0F"}">${l}</a>`)
    .join("");
  const crow = comments.length
    ? comments
        .map((c) => {
          const [lab, tone] = CS[c.status] ?? ["—", "gray"];
          return `<div style="display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid #E3EBF7; flex-wrap: wrap"><span style="flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><span style="font-size: 12px; color: #5F6B7D"><strong style="color: #0B0B0F; font-weight: 500">${esc(c.user_name)}</strong> · ${esc(c.user_email ?? "")} · ${esc(fmtDate(c.created_at, true))}</span><span style="font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-break: break-word">${esc(c.body)}</span><a href="/short?v=${esc(c.short_id)}" target="_blank" rel="noopener" style="font-size: 12px; color: #2F74EB">${esc(c.short_title ?? "Short")}</a>${c.flag_reason ? `<span style="font-size: 12px; color: #854D0E">Alasan: ${esc(c.flag_reason)}</span>` : ""}</span>${pill(lab, tone)}<span style="display: flex; gap: 6px">${c.status !== "visible" ? btn("c-visible", c.id, "Tampilkan", "blue") : ""}${c.status !== "hidden" ? btn("c-hidden", c.id, "Sembunyikan", "red") : ""}</span></div>`;
        })
        .join("")
    : emptyRow("Tidak ada komentar di filter ini.");
  const releaseStatus = canApprove ? "published" : "review";
  const releaseLabel = canApprove ? "Tayangkan" : "Ajukan ke admin";
  return `<div data-sh-admin style="display: flex; flex-direction: column; gap: 18px; padding: 4px 0 24px">
<div style="display: flex; flex-wrap: wrap; gap: 12px">${card("Video", num(list.length), `${list.filter((s) => s.status === "published").length} tayang`)}${card("Menunggu review", num(waiting.length), canApprove ? "Perlu persetujuan admin" : "Diajukan editor")}${card("Tayangan", compact(sum("views")), "Total semua video")}${card("Suka", compact(sum("likes")), `${compact(sum("saves"))} disimpan`)}${card("Komentar", compact(sum("comments")), `${comments.filter((c) => c.status === "pending").length} menunggu moderasi`)}</div>
<section data-sh-form style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px; display: flex; flex-direction: column; gap: 12px"><h2 data-sh-form-title style="margin: 0; font-size: 18px; font-weight: 700">Posting short video</h2>
<input type="hidden" data-shf="id" value="">
<div style="display: flex; flex-wrap: wrap; gap: 12px">${inp("title", "Judul", "IHSG dalam 60 detik", 'maxlength="140"')}${inp("symbol", "Simbol (opsional)", "BBCA")}${inp("duration", "Durasi (detik)", "58", 'inputmode="numeric"')}</div>
<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">Keterangan<textarea data-shf="caption" rows="2" maxlength="500" style="border-radius: 14px; border: 1px solid #E3EBF7; padding: 10px 12px; font-size: 14px; font-family: inherit"></textarea></label>
<div style="display: flex; flex-wrap: wrap; gap: 12px">${inp("video", "Video: unggah berkas, URL file (MP4/MOV/WebM…), atau tautan YouTube/TikTok/Instagram/Vimeo/Facebook/Drive", "https://youtube.com/shorts/… atau unggah")}<label data-shv-pick style="flex: 0 0 auto; align-self: flex-end; min-height: 44px; display: inline-flex; align-items: center; padding: 0 16px; border-radius: 999px; border: 1px solid #2F74EB; color: #2F74EB; font-size: 14px; cursor: pointer">Unggah video<input type="file" data-shf="video-file" accept="video/*,.mp4,.m4v,.mov,.webm,.ogv,.3gp,.3g2,.mkv,.avi,.mpeg,.mpg" hidden></label>${inp("cover", "URL sampul", "https://… atau unggah")}<label style="flex: 0 0 auto; align-self: flex-end; min-height: 44px; display: inline-flex; align-items: center; padding: 0 16px; border-radius: 999px; border: 1px solid #E3EBF7; font-size: 14px; cursor: pointer">Unggah sampul<input type="file" data-shf="cover-file" accept="image/png,image/jpeg,image/webp" hidden></label></div>
<div data-shv-progress hidden style="display: flex; flex-direction: column; gap: 6px"><span data-shv-label style="font-size: 13px; color: #5F6B7D">Mengunggah video…</span><span style="height: 6px; border-radius: 999px; background: #E3EBF7; overflow: hidden"><span data-shv-bar style="display: block; height: 100%; width: 0%; background: #2F74EB; transition: width .2s"></span></span></div>
<div style="display: flex; gap: 10px; flex-wrap: wrap"><button type="button" data-sha="create" data-status="draft" style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; font-size: 14px">Simpan draf</button><button type="button" data-sha="create" data-status="${releaseStatus}" class="ob-anim" style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 0; background: linear-gradient(110deg, #2563EB 0%, #4285F4 35%, #63A4FA 55%, #4285F4 75%, #2563EB 100%); color: #FFFFFF; font-size: 14px">${releaseLabel}</button><button type="button" data-sha="save-edit" hidden style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 0; background: #2F74EB; color: #FFFFFF; font-size: 14px">Simpan perubahan</button><button type="button" data-sha="cancel-edit" hidden style="min-height: 46px; padding: 0 20px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; font-size: 14px">Batal edit</button></div></section>
<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px"><h2 style="margin: 0 0 6px; font-size: 18px; font-weight: 700">Semua Short</h2>${rows}</section>
<section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 20px; display: flex; flex-direction: column; gap: 8px"><span style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center"><h2 style="margin: 0; font-size: 18px; font-weight: 700; flex: 1">Komentar Short</h2>${tabs}</span>${crow}</section></div>`;
}

/** Gambar kecil Short di daftar: sampul, thumbnail platform, atau bingkai pertama video unggahan. */
function shortThumb(s: { video_url: string | null; cover_url: string | null }, rest: string): string {
  const md = shortMedia(s.video_url, s.cover_url);
  if (md.poster) return `<img src="${esc(md.poster)}"${rest}>`;
  if (md.kind === "file") return `<video src="${esc(md.src.includes("#") ? md.src : `${md.src}#t=0.1`)}" muted playsinline preload="metadata" aria-hidden="true"${rest.replace(/\s?alt="[^"]*"/, "")}></video>`;
  // Tanpa sampul: blok gelap polos (bukan foto contoh).
  const st = /style="([^"]*)"/.exec(rest)?.[1] ?? "position: absolute; inset: 0; width: 100%; height: 100%";
  return `<span aria-hidden="true" style="${st}; background: linear-gradient(160deg, #1E293B, #0B0B0F)"></span>`;
}

/** Pemutar Short: <video> untuk berkas langsung, iframe pemutar resmi untuk YouTube/TikTok/Instagram/Vimeo dll. */
function shortPlayer(id: string, md: ShortMedia, app: boolean): string {
  const box = "position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #0B0B0F; z-index: 1";
  if (md.kind === "file") {
    // "#t=0.1" agar bingkai pertama tampil sebagai sampul bila tidak ada gambar sampul.
    const src = md.poster || md.src.includes("#") ? md.src : `${md.src}#t=0.1`;
    return `<video data-short="${esc(id)}" src="${esc(src)}"${md.poster ? ` poster="${esc(md.poster)}"` : ""}${app ? " loop" : " controls"} playsinline webkit-playsinline preload="metadata" style="${box}; object-fit: ${app ? "cover" : "contain"}"></video>`;
  }
  if (md.kind === "embed")
    return `<iframe data-short="${esc(id)}" data-sh-embed="${esc(md.provider)}" src="${esc(md.src)}" title="Video ${esc(md.provider)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin" style="${box}${app ? "; top: 64px; height: calc(100% - 64px - 150px)" : ""}"></iframe>`;
  return "";
}

/** Batas keterangan Ocean Short sebelum dilipat (gaya TikTok: "… selengkapnya"). */
export const CAPTION_LIMIT = 150;
/**
 * Keterangan Short: ≤150 karakter tampil utuh; lebih dari itu dipotong di batas kata
 * dengan tombol "selengkapnya" / "sembunyikan" (dibuka-tutup di peramban oleh enhancer shorts).
 */
export function shortCaption(id: string, text: string): string {
  const chars = Array.from(text.trim());
  if (chars.length <= CAPTION_LIMIT) return esc(text.trim());
  let cut = chars.slice(0, CAPTION_LIMIT).join("");
  const sp = cut.lastIndexOf(" ");
  if (sp > CAPTION_LIMIT * 0.6) cut = cut.slice(0, sp);
  const btn = "border: 0; background: none; padding: 0; margin: 0; font: inherit; font-weight: 600; color: inherit; cursor: pointer; text-decoration: none";
  return `<span data-sh-cap="${esc(id)}" style="white-space: pre-wrap; word-break: break-word"><span data-sh-cap-s>${esc(cut.replace(/[\s.,;:!?-]+$/, ""))}… </span><span data-sh-cap-f hidden>${esc(text.trim())} </span><button type="button" data-sh="cap" aria-expanded="false" style="${btn}">selengkapnya</button></span>`;
}

export function bindNewsletterPublic(html: string, d: { email: string; status: string | null }): string {
  let h = html;
  h = h.replace(/<input type="email" placeholder="email@kamu\.com"/, `<input type="email" data-nlp="email" autocomplete="email" value="${esc(d.email)}" placeholder="email@kamu.com"`);
  h = h.replace(/<a href="#"( class="ob-anim"[^>]*>)Langganan gratis<\/a>/, '<a href="#" data-nlp="subscribe"$1Langganan gratis</a>');
  h = h.replace(/>180 rb pembaca · bebas spam · berhenti kapan saja</, `>${d.status === "ok" ? "Kamu sudah berhenti berlangganan. Sampai jumpa lagi!" : d.status === "invalid" ? "Tautan berhenti berlangganan tidak valid atau sudah dipakai." : "Gratis · bebas spam · berhenti kapan saja lewat tautan di setiap email"}<`);
  const map: [string, string][] = [["Pagi Pasar", "daily"], ["Crypto Mingguan", "crypto"], ["Makro &amp; Kebijakan", "macro"], ["Makro & Kebijakan", "macro"], ["Plus Research", "plus"]];
  for (const [label, key] of map) h = h.replace(rx(`<button role="switch" aria-checked="(true|false)" aria-label="${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`), (_m, on: string) => `<button type="button" role="switch" aria-checked="${on}" data-nlp-list="${key}" aria-label="${label}"`);
  return h;
}

// ======================================================================= screener (web)
export interface ScreenRow {
  symbol: string;
  name: string;
  asset_class: string;
  exchange: string;
  currency: string;
  price: number | null;
  change: number | null;
  closes: number[];
}
const CLASS_LABEL: Record<string, string> = { equity: "Saham", index: "Indeks", crypto: "Crypto", forex: "Forex", commodity: "Komoditas" };
export function bindScreener(html: string, rows: ScreenRow[], tab: string): string {
  let h = html;
  const tabs: [string, string][] = [["gainer", "Top gainer"], ["loser", "Top loser"], ["saham", "Saham"], ["crypto", "Crypto"], ["forex", "Forex"], ["komoditas", "Komoditas"]];
  const tl = /(<div role="tablist" class="ob-scroll" style="display: flex; gap: 8px; overflow-x: auto">)([\s\S]*?)(<\/div>)/.exec(h);
  if (tl) {
    const btns = tl[2]!.match(/<button[\s\S]*?<\/button>/g) ?? [];
    const on = btns[0]!, off = btns[1] ?? on;
    h = h.replace(tl[0], tl[1] + tabs.map(([k, l]) => (k === tab ? on : off).replace("<button ", `<a href="/screener?urut=${k}" `).replace(/<\/button>$/, "</a>").replace(/>[^<]*<\/a>$/, `>${l}</a>`).replace(/aria-selected="(true|false)"/, `aria-selected="${k === tab}"`)).join("") + tl[3]);
  }
  const cls = { saham: ["equity", "index"], crypto: ["crypto"], forex: ["forex"], komoditas: ["commodity"] } as Record<string, string[]>;
  let list = rows.filter((r) => !cls[tab] || cls[tab]!.includes(r.asset_class));
  list = list.slice().sort((a, b) => (tab === "loser" ? (a.change ?? 1e9) - (b.change ?? 1e9) : (b.change ?? -1e9) - (a.change ?? -1e9)));
  h = h.replace(/>Saring saham berdasarkan kinerja, valuasi, dan dividen</, ">Pergerakan harga hari ini untuk semua instrumen yang dipantau<");
  h = h.replace(/>7 dari 812 saham cocok · Keuangan, Energi · naik 0–5%</, `>${list.length} instrumen · harga Twelve Data (tertunda hingga 15 menit)<`);
  h = h.replace(/<span style="text-align: left">SEKTOR<\/span>/, '<span style="text-align: left">NAMA</span>').replace('<span style="text-align: right">KAP. PASAR</span>', '<span style="text-align: right">KELAS</span>').replace('<span style="text-align: right">P/E</span>', '<span style="text-align: right">BURSA</span>').replace('<span style="text-align: right">DIV. YIELD</span>', '<span style="text-align: right">MATA UANG</span>');
  // Panel filter desain (sektor/valuasi belum ada datanya) → pilihan kelompok yang berfungsi.
  const fi = h.indexOf(">Filter<");
  if (fi > 0) {
    const box = h.lastIndexOf('<div style="', h.lastIndexOf("<div", fi) - 1);
    const start = h.lastIndexOf("<div", h.lastIndexOf("<div", fi) - 1);
    void box;
    const end = closeOf(h, start);
    const link = (k: string, l: string) => `<a href="/screener?urut=${k}" style="display: flex; align-items: center; justify-content: space-between; min-height: 40px; padding: 0 12px; border-radius: 12px; ${k === tab ? "background: #EEF5FF; color: #2F74EB; font-weight: 500" : "color: #0B0B0F"}">${l}<span style="font-size: 12px; color: #5F6B7D">${k === "gainer" || k === "loser" ? rows.length : rows.filter((r) => cls[k]?.includes(r.asset_class)).length}</span></a>`;
    const panel = `<div style="border-radius: 22px; border: 1px solid #E3EAF4; padding: 18px; display: flex; flex-direction: column; gap: 4px"><strong style="font-size: 17px; font-weight: 700; margin-bottom: 6px">Kelompok</strong>${tabs.map(([k, l]) => link(k, l)).join("")}<p style="margin: 10px 0 0; font-size: 12px; line-height: 1.5; color: #5F6B7D">Data valuasi (kap. pasar, P/E, dividen) tersedia setelah paket data fundamental diaktifkan.</p></div>`;
    if (end > fi) h = h.slice(0, start) + panel + h.slice(end);
  }
  const rs = blocks(h, '<div style="display: grid; grid-template-columns: 110px 1fr 80px 90px 100px 60px 80px 70px; gap: 12px; align-items: center;');
  if (rs.length) {
    const tpl = rs[0]!.html;
    const fmt = (v: number, cur: string) => {
      const dec = Math.abs(v) < 10 ? 4 : cur === "IDR" || Math.abs(v) >= 1000 ? 0 : 2;
      return new Intl.NumberFormat("id-ID", { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(v);
    };
    const spark = (c: number[]) => {
      if (c.length < 2) return "";
      const mn = Math.min(...c), mx = Math.max(...c), sp = mx - mn || 1;
      const pts = c.map((v, i) => `${((i / (c.length - 1)) * 66 + 2).toFixed(1)},${(22 - ((v - mn) / sp) * 18).toFixed(1)}`).join(" ");
      return `<svg width="70" height="24" viewBox="0 0 70 24" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${c[c.length - 1]! >= c[0]! ? "#16A34A" : "#E5484D"}" stroke-width="1.6"/></svg>`;
    };
    const built = list.length
      ? list
          .map((r) => {
            const vals = [r.price != null ? fmt(r.price, r.currency) : "—", CLASS_LABEL[r.asset_class] ?? r.asset_class, r.exchange, r.currency];
            let k = 0;
            const short = r.symbol.length > 5 ? r.symbol.slice(0, 3) : r.symbol;
            return tpl
              .replace('href="/market/BBCA"', `href="/market/${encodeURIComponent(r.symbol)}"`)
              .replace(/(<span style="flex: none; width: 30px; height: 30px; border-radius: 999px; )background: #[0-9A-F]{6}; color: #[0-9A-F]{6}([^"]*">)[^<]*(<\/span>)/, (_m, a: string, b: string, c: string) => recolorAvatar(`${a}background: #000000; color: #000000${b}${esc(short)}${c}`, r.symbol))
              .replace(/(<strong style="font-weight: 700">)[^<]*(<\/strong>)/, `$1${esc(r.symbol)}$2`)
              .replace(/(<span style="color: #5F6B7D">)[^<]*(<\/span>)/, `$1${esc(r.name)}$2`)
              .replace(/(<span style="font-family: 'Roboto Mono', monospace; font-size: 1[34]px; font-weight: 500; color: #0B0B0F">)[^<]*(<\/span>)/g, (_m, a: string, b: string) => `${a}${esc(vals[k++] ?? "")}${b}`)
              .replace(/<span style="font-weight: 700; color: #[0-9A-F]{6}">[^<]*<\/span>/, r.change == null ? '<span style="font-weight: 700; color: #5F6B7D">—</span>' : `<span style="font-weight: 700; color: ${r.change >= 0 ? "#15803D" : "#DC2626"}">${r.change >= 0 ? "+" : "−"}${Math.abs(r.change).toFixed(2).replace(".", ",")}%</span>`)
              .replace(/(<span style="display: flex; justify-content: flex-end; align-items: center">)<svg(?:(?!<\/svg>)[\s\S])*<\/svg>(<\/span><\/div>)$/, `$1${spark(r.closes)}$2`);
          })
          .join("")
      : emptyRow("Belum ada instrumen di kelompok ini.");
    h = h.slice(0, rs[0]!.start) + built + h.slice(rs[rs.length - 1]!.end);
  }
  h = h.replace(/<a href="#"[^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Ekspor CSV<\/a>/, "");
  h = h.replace(/<a href="#"([^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Simpan screener<\/a>)/, '<a href="/watchlist"$1').replace(/>Simpan screener</, ">Buka watchlist<");
  return h;
}

// ======================================================================= Ocean Short: tampilan desktop
/** Ikon tombol naik/turun (pindah video). */
const NAV_ICON = { up: '<path d="M6 15l6-6 6 6"/>', down: '<path d="M6 9l6 6 6-6"/>' };

/**
 * Halaman Ocean Short versi desktop, gaya feed video vertikal: video besar di tengah, kolom aksi di sampingnya
 * (suka, komentar, bagikan, simpan), tombol naik/turun untuk pindah video (juga roda tetikus & tombol panah),
 * dan panel kanan berisi penerbit, judul, keterangan, lalu komentar. Interaksi ditangani enhancer "shorts".
 */
function shortsDesktopMain(cur: ShortRow | undefined, rest: ShortRow[], sc: ShortCtx, login: string, prevId: string, nextId: string, n: (k: "likes" | "comments", v: number) => string): string {
  const md = cur ? shortMedia(cur.video_url, cur.cover_url) : null;
  const wide = md?.kind === "embed" && !md.portrait;
  const stageSize = wide ? "width: min(720px, 100%); aspect-ratio: 16 / 9" : "height: min(calc(100vh - 230px), 760px); min-height: 520px; aspect-ratio: 9 / 16";
  let media = "";
  if (cur && md) {
    media = shortPlayer(cur.id, md, false);
    if (!media) media = shortThumb(cur, ' alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block"');
  } else {
    media = `<span style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 24px; text-align: center; color: #FFFFFF; background: linear-gradient(160deg, #1E293B, #0B0B0F)"><strong style="font-size: 18px; font-weight: 700">Belum ada video</strong><span style="font-size: 14px; opacity: .8">Video singkat seputar pasar akan tampil di sini.</span></span>`;
  }
  const act = (attrs: string, icon: string, label: string) =>
    `<button type="button" ${attrs} style="display: flex; flex-direction: column; align-items: center; gap: 6px; border: 0; padding: 0; background: transparent; color: #0B0B0F; font-family: inherit; font-size: 12px; font-weight: 700; line-height: 1; cursor: pointer"><span data-ic style="width: 48px; height: 48px; border-radius: 999px; background: #F1F4F9; display: flex; align-items: center; justify-content: center; transition: background .15s, color .15s, transform .15s"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${icon}</svg></span>${label}</button>`;
  const rail = cur
    ? `<div data-sh-drail style="display: flex; flex-direction: column; align-items: center; gap: 18px; padding-bottom: 8px">${[
        act(`data-sh="like" aria-label="Suka" aria-pressed="${cur.liked ? "true" : "false"}"`, RAIL_ICON.like, n("likes", cur.likes)),
        act('data-sh="goto-comments" aria-label="Komentar"', RAIL_ICON.comment.replace(/#0B0B0F/g, "#FFFFFF"), n("comments", cur.comments)),
        act('data-sh="share" aria-label="Bagikan"', RAIL_ICON.share, "Bagikan"),
        act(`data-sh="save" aria-label="Simpan" aria-pressed="${cur.saved ? "true" : "false"}"`, RAIL_ICON.save, `<span data-sh-t="save">${cur.saved ? "Tersimpan" : "Simpan"}</span>`),
      ].join("")}</div>`
    : "";
  const navBtn = (dir: "prev" | "next", has: boolean) =>
    `<button type="button" data-sh="${dir}" aria-label="${dir === "prev" ? "Video sebelumnya" : "Video berikutnya"}"${has ? "" : " disabled"} style="width: 48px; height: 48px; border-radius: 999px; border: 0; background: #F1F4F9; color: #0B0B0F; display: flex; align-items: center; justify-content: center; cursor: ${has ? "pointer" : "default"}; opacity: ${has ? 1 : 0.35}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON[dir === "prev" ? "up" : "down"]}</svg></button>`;
  const form = sc.loggedIn
    ? `<form data-sh="comment-form" style="display: flex; gap: 8px"><input data-sh="comment" maxlength="1000" placeholder="Tulis komentar…" autocomplete="off" style="flex: 1; min-width: 0; min-height: 44px; border-radius: 999px; border: 1px solid #E3EAF4; background: #F6F8FC; padding: 0 16px; font-size: 14px; font-family: inherit"><button type="submit" data-sh="comment-send" style="flex: none; min-height: 44px; padding: 0 18px; border: 0; border-radius: 999px; background: #2F74EB; color: #FFFFFF; font-size: 14px; font-weight: 500; cursor: pointer">Kirim</button></form>`
    : `<a href="${esc(login)}" style="display: flex; min-height: 44px; align-items: center; justify-content: center; border-radius: 999px; border: 1px solid #E3EAF4; color: #2F74EB; font-size: 14px; font-weight: 500">Masuk untuk berkomentar</a>`;
  const info = cur
    ? `<div style="display: flex; flex-direction: column; gap: 12px; padding: 20px 20px 16px; border-bottom: 1px solid #E3EAF4">
<a href="/penulis/redaksi" style="display: flex; align-items: center; gap: 12px"><span style="flex: none; width: 42px; height: 42px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700">OB</span><span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 15px; font-weight: 700">Redaksi OceanBird</strong><span style="font-size: 12px; color: #5F6B7D">${esc(fmtDate(cur.created_at))} · ${compact(cur.views)} ditonton</span></span></a>
<h1 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700">${esc(cur.title)}</h1>
${cur.caption && cur.caption.trim() !== cur.title.trim() ? `<p style="margin: 0; font-size: 14px; line-height: 1.6; color: #374151">${shortCaption(cur.id, cur.caption)}</p>` : ""}
<span style="display: flex; flex-wrap: wrap; gap: 8px">${cur.category ? `<span style="display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; font-size: 12px; font-weight: 500">${esc(cur.category)}</span>` : ""}${cur.symbol ? `<a href="/market/${encodeURIComponent(cur.symbol)}" style="display: inline-flex; align-items: center; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid #E3EAF4; font-size: 12px; font-weight: 500">${esc(cur.symbol)} · lihat harga</a>` : ""}</span></div>`
    : `<div style="padding: 20px; font-size: 14px; color: #5F6B7D">Belum ada video yang tayang.</div>`;
  const comments = cur
    ? `<section id="komentar" style="flex: 1; min-height: 0; display: flex; flex-direction: column"><h2 style="margin: 0; padding: 14px 20px 10px; font-size: 15px; font-weight: 700">Komentar <span style="color: #5F6B7D; font-weight: 400">${n("comments", cur.comments)}</span></h2><div data-sh-list class="ob-scroll" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; padding: 4px 20px 16px">${shortCommentRows(sc.comments, false)}</div><div style="padding: 12px 20px 16px; border-top: 1px solid #E3EAF4">${form}</div></section>`
    : "";
  const more = rest.slice(0, 10);
  const moreRow = more.length
    ? `<section style="margin-top: 40px"><h2 style="margin: 0 0 16px; font-size: 22px; font-weight: 700">Video lainnya</h2><div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 16px">${more
        .map(
          (s) =>
            `<a href="/short?v=${esc(s.id)}" class="vc" style="position: relative; display: block; height: 300px; border-radius: 20px; overflow: hidden; background: #0B0B0F">${shortThumb(s, ' alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; display: block"')}<span aria-hidden="true" style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(11,11,15,0) 38%, rgba(11,11,15,.9) 100%)"></span><span style="position: absolute; left: 14px; right: 14px; bottom: 14px; display: flex; flex-direction: column; gap: 8px; color: #FFFFFF"><span style="font-size: 13px; font-weight: 700">▶ ${dur(s.duration_s || 0)}</span><strong style="font-size: 15px; line-height: 1.3; font-weight: 700; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden">${esc(s.title)}</strong></span></a>`,
        )
        .join("")}</div></section>`
    : "";
  const css = `<style>[data-sh-desk] [data-sh-drail] button:hover [data-ic],[data-sh-desk] button[data-sh="prev"]:not(:disabled):hover,[data-sh-desk] button[data-sh="next"]:not(:disabled):hover{background:#E3EAF4!important}[data-sh-desk] [data-sh-drail] button:active [data-ic]{transform:scale(.92)}[data-sh-desk] button[data-sh="like"][aria-pressed="true"] [data-ic]{color:#EF4444}[data-sh-desk] button[data-sh="save"][aria-pressed="true"] [data-ic]{color:#F59E0B}[data-sh-desk] .vc img,[data-sh-desk] .vc video{transition:transform .35s ease}[data-sh-desk] .vc:hover img,[data-sh-desk] .vc:hover video{transform:scale(1.04)}</style>`;
  const panelH = wide ? "min-height: 560px" : "height: min(calc(100vh - 230px), 760px); min-height: 520px";
  return `<main data-sh-desk style="min-width: 0">${css}<div style="display: flex; align-items: stretch; gap: 24px"><div data-sh-area style="flex: 1; min-width: 0; position: relative; display: flex; justify-content: center; align-items: flex-end; gap: 18px; padding: 0 64px; border-radius: 24px; background: #F6F8FC; padding-top: 20px; padding-bottom: 20px"><div data-sh-stage style="position: relative; flex: none; ${stageSize}; border-radius: 20px; overflow: hidden; background: #0B0B0F">${media}</div>${rail}<div style="position: absolute; right: 12px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 12px">${navBtn("prev", !!prevId)}${navBtn("next", !!nextId)}</div></div><aside aria-label="Detail video" style="flex: none; width: 380px; ${panelH}; display: flex; flex-direction: column; border: 1px solid #E3EAF4; border-radius: 24px; background: #FFFFFF; overflow: hidden">${info}${comments}</aside></div>${moreRow}</main>`;
}
