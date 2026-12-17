import "server-only";
import { esc } from "./bind";
import { closeOf, fmtDate, pill } from "./kit";

/**
 * Sisa tautan "#" di panel admin: diagram alur (dekoratif → bukan tautan), kartu statistik → filter nyata,
 * konten (filter, ekspor CSV, tugaskan editor, jadwalkan), live blog, serta panel Permintaan masuk.
 */

/** Diagram "Alur" berisi kartu langkah; bukan tautan. */
export function deAlur(html: string): string {
  let h = html;
  let from = 0;
  for (;;) {
    const i = h.indexOf('<div role="list" aria-label="Alur"', from);
    if (i < 0) break;
    const end = closeOf(h, i);
    const inner = h.slice(i, end).replace(/<a href="#"/g, "<div").replace(/<\/a>/g, "</div>");
    h = h.slice(0, i) + inner + h.slice(end);
    from = i + inner.length;
  }
  return h;
}

/** Kartu statistik "Detail …" → tab/filter yang sesuai. */
export function bindDetailCards(html: string, map: Record<string, string>): string {
  // Kartu tanpa halaman detail: ikon tautan disembunyikan (atribut style pertama yang berlaku).
  return html.replace(/<a href="#" aria-label="Detail ([^"]+)"/g, (_m, label: string) => (map[label] ? `<a href="${map[label]}" aria-label="Detail ${label}"` : `<a href="#" style="display: none" aria-hidden="true" tabindex="-1" aria-label="Detail ${label}"`));
}

const BTN = "min-height: 42px; box-sizing: border-box; border-radius: 999px; background: #FFFFFF; color: #0B0B0F; border: 1px solid #E3EBF7; font-size: 14px; font-weight: 500; padding: 0 16px";

/** Nomor halaman yang ditampilkan: 1 … (p-1) p (p+1) … n. */
export function pageList(page: number, pages: number): (number | "…")[] {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((x) => x >= 1 && x <= pages));
  const out: (number | "…")[] = [];
  let prev = 0;
  for (const n of [...want].sort((a, b) => a - b)) {
    if (n - prev === 2) out.push(n - 1);
    else if (n - prev > 2) out.push("…");
    out.push(n);
    prev = n;
  }
  return out;
}

const PG_BTN = "min-width: 38px; min-height: 38px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; padding: 0 12px; border-radius: 999px; font-size: 14px; font-weight: 500; white-space: nowrap";

/** Navigasi halaman tabel Konten (tautan biasa, jadi tetap jalan tanpa JavaScript). */
function pager(d: { status: string; page: number; pageSize: number; total: number; filter: { category: string; author: string } }): string {
  const pages = Math.max(1, Math.ceil(d.total / d.pageSize));
  if (pages <= 1) return "";
  const href = (n: number) => {
    const p = new URLSearchParams({ status: d.status });
    if (n > 1) p.set("halaman", String(n));
    if (d.filter.category) p.set("kategori", d.filter.category);
    if (d.filter.author) p.set("penulis", d.filter.author);
    return esc(`/admin/konten?${p}`);
  };
  const off = `${PG_BTN}; background: #FFFFFF; color: #0B0B0F; border: 1px solid #E3EBF7`;
  const on = `${PG_BTN}; background: #2F74EB; color: #FFFFFF; border: 1px solid #2F74EB`;
  const dis = `${off}; opacity: .45; pointer-events: none`;
  const nav = (n: number, label: string, rel: string, ok: boolean) =>
    ok ? `<a href="${href(n)}" rel="${rel}" style="${off}">${label}</a>` : `<span aria-disabled="true" style="${dis}">${label}</span>`;
  const nums = pageList(d.page, pages)
    .map((n) => (n === "…" ? `<span aria-hidden="true" style="${PG_BTN}; color: #5F6B7D; padding: 0 4px; min-width: 0">…</span>` : n === d.page ? `<span aria-current="page" style="${on}">${n}</span>` : `<a href="${href(n)}" aria-label="Halaman ${n}" style="${off}">${n}</a>`))
    .join("");
  return `<nav data-cnt-pager aria-label="Halaman tabel artikel" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">${nav(d.page - 1, "Sebelumnya", "prev", d.page > 1)}${nums}${nav(d.page + 1, "Berikutnya", "next", d.page < pages)}</nav>`;
}

const F_LABEL = "display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 500; color: #0B0B0F";
const F_INPUT = "width: 100%; box-sizing: border-box; min-height: 44px; padding: 10px 14px; border-radius: 14px; border: 1px solid #E3EBF7; background: #FFFFFF; color: #0B0B0F; font: inherit; font-size: 14px; font-weight: 400";
const D_BTN = "min-height: 44px; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 20px; border-radius: 999px; font-size: 14px; font-weight: 500; cursor: pointer; white-space: nowrap";

/** Popup edit artikel (dialog bawaan peramban); isinya diambil dari API saat dibuka. */
export function editDialog(d: { cats: { slug: string; name: string }[]; canRelease: boolean; canPublish: boolean; canBreaking: boolean }): string {
  const opts = d.cats.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join("");
  return `<dialog data-cnt-dialog data-can-release="${d.canRelease ? 1 : 0}" data-can-breaking="${d.canBreaking ? 1 : 0}" aria-labelledby="cnt-dlg-title" style="width: min(760px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); box-sizing: border-box; padding: 0; border: 0; border-radius: 24px; background: #FFFFFF; color: #0B0B0F; box-shadow: 0 24px 60px rgba(11, 11, 15, .25); font-family: Roboto, Arial, sans-serif">
<style>[data-cnt-dialog]::backdrop{background:rgba(11,11,15,.45)}[data-cnt-dialog] [data-cnt-f]:focus{outline:2px solid #4285F4;outline-offset:1px}[data-cnt-dialog][data-loading] [data-cnt-form]{opacity:.5;pointer-events:none}</style>
<form method="dialog" data-cnt-form style="display: flex; flex-direction: column; max-height: calc(100dvh - 24px)">
<header style="display: flex; align-items: center; gap: 12px; padding: 18px 22px; border-bottom: 1px solid #E3EBF7"><span style="display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1"><h2 id="cnt-dlg-title" style="margin: 0; font-size: 18px; font-weight: 700">Edit artikel</h2><span data-cnt-dlg-sub style="font-size: 12px; color: #5F6B7D">Memuat…</span></span><button type="button" data-cnt-close aria-label="Tutup" style="flex: none; width: 40px; height: 40px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; color: #0B0B0F; font-size: 20px; line-height: 1; cursor: pointer">×</button></header>
<div style="flex: 1; min-height: 0; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 16px">
<label style="${F_LABEL}">Judul<input data-cnt-f="title" maxlength="200" required style="${F_INPUT}"><span data-cnt-f-count style="font-size: 12px; font-weight: 400; color: #5F6B7D">0/90 karakter</span></label>
<label style="${F_LABEL}">Dek (ringkasan)<textarea data-cnt-f="excerpt" rows="2" maxlength="400" style="${F_INPUT}; resize: vertical"></textarea></label>
<div style="display: flex; flex-wrap: wrap; gap: 12px">
<label style="${F_LABEL}; flex: 1 1 200px">Kategori<select data-cnt-f="category" style="${F_INPUT}"><option value="">Pilih kategori</option>${opts}</select></label>
<label style="${F_LABEL}; flex: 1 1 160px">Tipe<select data-cnt-f="type" style="${F_INPUT}"><option value="berita">Berita</option><option value="plus">Plus (premium)</option></select></label>
<label style="${F_LABEL}; flex: 1 1 200px">Ticker terkait<input data-cnt-f="symbols" placeholder="Mis. BBCA, BTCUSD" autocapitalize="characters" style="${F_INPUT}"></label>
</div>
<label style="display: flex; align-items: center; gap: 10px; font-size: 14px; cursor: pointer"><input type="checkbox" data-cnt-f="breaking" style="width: 18px; height: 18px"${d.canBreaking ? "" : " disabled"}>Tandai BREAKING${d.canBreaking ? "" : ' <span style="font-size: 12px; color: #5F6B7D">(perlu izin breaking)</span>'}</label>
<div style="${F_LABEL}">Foto sampul<div style="display: flex; flex-wrap: wrap; gap: 14px; align-items: center"><span data-cnt-f-cover style="flex: none; display: block; width: 200px; aspect-ratio: 16 / 9; border-radius: 14px; border: 1px solid #E3EBF7; background: #EEF3FB center / cover no-repeat"></span><span style="display: flex; flex-wrap: wrap; gap: 8px"><input type="file" accept="image/*" data-cnt-f="cover-file" hidden><button type="button" data-cnt-cover="upload" style="${D_BTN}; background: #FFFFFF; color: #0B0B0F; border: 1px solid #E3EBF7">Ganti foto</button><button type="button" data-cnt-cover="remove" style="${D_BTN}; background: #FFFFFF; color: #B3261E; border: 1px solid #F5C2C0">Hapus foto</button></span></div></div>
<label style="${F_LABEL}">Isi artikel<textarea data-cnt-f="body" rows="12" style="${F_INPUT}; resize: vertical; line-height: 1.55"></textarea><span style="font-size: 12px; font-weight: 400; color: #5F6B7D">Pisahkan paragraf dengan baris kosong. Format lanjutan tersedia di editor lengkap.</span></label>
</div>
<footer style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 22px; border-top: 1px solid #E3EBF7"><p data-cnt-dlg-msg role="status" style="margin: 0; flex: 1 1 100%; font-size: 13px; color: #B3261E; display: none"></p><a data-cnt-full href="/admin/tulis" style="font-size: 14px; color: #2F74EB; margin-right: auto">Buka editor lengkap</a><button type="button" data-cnt-close style="${D_BTN}; background: #FFFFFF; color: #0B0B0F; border: 1px solid #E3EBF7">Batal</button><button type="submit" data-cnt-save style="${D_BTN}; background: #2F74EB; color: #FFFFFF; border: 1px solid #2F74EB">Simpan perubahan</button></footer>
</form></dialog>`;
}

/** Dialog aksi satu artikel (isi disalin dari <template data-row-actions> saat ⋯ ditekan). */
export function actionDialog(staff: { id: string; name: string; role: string }[]): string {
  const opts = staff.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} · ${esc(s.role)}</option>`).join("");
  const assign = staff.length
    ? `<label style="display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: #5F6B7D">Tugaskan editor<select data-cnt-assign="" aria-label="Tugaskan editor" style="${BTN}; width: 100%"><option value="">Pilih editor…</option>${opts}</select></label>`
    : "";
  return `<dialog data-cnt-act-dialog aria-labelledby="cnt-act-title" style="width: min(560px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); box-sizing: border-box; padding: 0; border: 0; border-radius: 24px; background: #FFFFFF; color: #0B0B0F; box-shadow: 0 24px 60px rgba(11, 11, 15, .25); font-family: Roboto, Arial, sans-serif">
<style>[data-cnt-act-dialog]::backdrop{background:rgba(11,11,15,.45)}</style>
<div style="display: flex; flex-direction: column; max-height: calc(100dvh - 24px)">
<header style="display: flex; align-items: center; gap: 12px; padding: 16px 22px; border-bottom: 1px solid #E3EBF7"><h2 id="cnt-act-title" style="margin: 0; flex: 1; font-size: 18px; font-weight: 700">Aksi artikel</h2><button type="button" data-cnt-act-close aria-label="Tutup" style="flex: none; width: 40px; height: 40px; border-radius: 999px; border: 1px solid #E3EBF7; background: #FFFFFF; color: #0B0B0F; font-size: 20px; line-height: 1; cursor: pointer">×</button></header>
<div style="flex: 1; min-height: 0; overflow-y: auto; padding: 18px 22px; display: flex; flex-direction: column; gap: 16px"><div data-cnt-act-slot></div>${assign}</div>
</div></dialog>`;
}

/** Konten: filter kategori & penulis, ekspor CSV, halaman, popup edit, dialog aksi. */
export function bindContentExtras(
  html: string,
  d: {
    status: string;
    cats: { slug: string; name: string }[];
    authors: string[];
    staff: { id: string; name: string; role: string }[];
    page: number;
    pageSize: number;
    total: number;
    filter: { category: string; author: string };
    who: { canRelease: boolean; canPublish: boolean; canBreaking: boolean };
  },
): string {
  let h = html;
  const sel = (key: string, all: string, opts: [string, string][], cur: string) =>
    `<select data-cnt-filter="${key}" aria-label="${all}" style="${BTN}"><option value="">${all}</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  h = h.replace(/<a href="#"[^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Kategori<\/a>/, sel("cat", "Semua kategori", d.cats.map((c) => [c.slug, c.name]), d.filter.category));
  h = h.replace(/<a href="#"[^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Penulis<\/a>/, sel("author", "Semua penulis", d.authors.map((a) => [a, a]), d.filter.author));
  h = h.replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)Ekspor CSV<\/a>/, `<a href="#" data-cnt-export="${esc(d.status)}"$1>$2Ekspor CSV</a>`);
  // Tugaskan editor & Jadwalkan pindah ke dialog aksi per baris.
  h = h.replace(/<a href="#"[^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Tugaskan editor<\/a>/, "").replace(/<a href="#"[^>]*>(?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?Jadwalkan<\/a>/, "");
  // Tombol halaman contoh → navigasi halaman nyata.
  h = h.replace(/<span style="display: flex; gap: 6px"><a href="#"[^>]*>Sebelumnya<\/a><a href="#"[^>]*>Berikutnya<\/a><\/span>/, pager(d));
  // Popup edit artikel, sekali per halaman.
  const dlg = editDialog({ cats: d.cats, ...d.who }) + actionDialog(d.staff);
  const at = h.lastIndexOf("</main>");
  h = at >= 0 ? h.slice(0, at) + dlg + h.slice(at) : h + dlg;
  return h;
}

/** Live blog: tombol riwayat & sisipan widget harga / kutipan ke isi pembaruan. */
export function bindLiveExtras(html: string): string {
  // Tanpa breaking aktif, tombol perpanjang/akhiri tidak berlaku.
  if (!html.includes('data-live="extend"')) html = html.replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)(Perpanjang 2 jam|Akhiri breaking)<\/a>/g, "");
  return html
    .replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)Riwayat<\/a>/, '<a href="/admin/konten?status=published"$1>$2Riwayat</a>')
    .replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)Widget harga<\/a>/, '<a href="#" data-live-insert="harga"$1>$2Widget harga</a>')
    .replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)Kutipan<\/a>/, '<a href="#" data-live-insert="kutipan"$1>$2Kutipan</a>')
    .replace(/<a href="#"([^>]*)>((?:<svg(?:(?!<\/svg>)[\s\S])*<\/svg>)?)\+ Tambah<\/a>/, '<a href="#" data-live-insert="poin"$1>$2+ Tambah</a>');
}

// ======================================================================= Permintaan masuk
export interface AdminRequest {
  id: string;
  kind: "ad" | "student" | "privacy";
  status: string;
  name: string;
  email: string;
  detail: string;
  extra: string;
  user_id: string | null;
  created_at: string;
  handled_at: string | null;
}
const KIND: Record<string, string> = { ad: "Kerja sama iklan", student: "Verifikasi Student", privacy: "Data pribadi" };
const PRIV: Record<string, string> = { export: "Salinan data", delete: "Hapus akun & data", correction: "Koreksi data", other: "Lainnya" };
const STAT: Record<string, [string, "green" | "gray" | "orange" | "red" | "blue"]> = {
  new: ["Baru", "orange"], pending: ["Menunggu", "orange"], contacted: ["Dihubungi", "blue"], won: ["Deal", "green"], lost: ["Batal", "gray"],
  approved: ["Disetujui", "green"], rejected: ["Ditolak", "red"], done: ["Selesai", "green"],
};
export function requestsPanel(list: AdminRequest[], kind: string, base: string): string {
  const tabs = [["", "Semua"], ["student", "Verifikasi Student"], ["privacy", "Data pribadi"], ["ad", "Kerja sama iklan"]]
    .map(([k, l]) => `<a href="${base}${k ? `&jenis=${k}` : ""}" style="padding: 8px 14px; border-radius: 999px; font-size: 13px; ${kind === k ? "background: #0B0B0F; color: #FFFFFF" : "border: 1px solid #E3EBF7; color: #0B0B0F"}">${l}</a>`)
    .join("");
  const btn = (k: string, id: string, st: string, label: string, tone: "blue" | "red" | "gray" = "gray") =>
    `<button type="button" data-req="${k}" data-id="${esc(id)}" data-status="${st}" style="border: 1px solid ${tone === "red" ? "#F5C2C2" : tone === "blue" ? "#2F74EB" : "#E3EBF7"}; background: ${tone === "blue" ? "#2F74EB" : "#FFFFFF"}; color: ${tone === "red" ? "#991B1B" : tone === "blue" ? "#FFFFFF" : "#0B0B0F"}; border-radius: 999px; padding: 6px 12px; font-size: 12px; cursor: pointer">${label}</button>`;
  const rows = list.length
    ? list
        .map((r) => {
          const [lab, tone] = STAT[r.status] ?? [r.status, "gray"];
          const acts =
            r.kind === "student"
              ? r.status === "pending"
                ? btn("student", r.id, "approved", "Setujui", "blue") + btn("student", r.id, "rejected", "Tolak", "red")
                : ""
              : r.kind === "privacy"
                ? r.status === "pending"
                  ? btn("privacy", r.id, "done", "Tandai selesai", "blue") + btn("privacy", r.id, "rejected", "Tolak", "red")
                  : ""
                : ["contacted", "won", "lost"].filter((s) => s !== r.status).map((s) => btn("ad", r.id, s, STAT[s]![0], s === "won" ? "blue" : "gray")).join("");
          const info =
            r.kind === "student"
              ? `Email kampus: <strong style="font-weight: 500">${esc(r.detail)}</strong> · NIM ${esc(r.extra)}`
              : r.kind === "privacy"
                ? `${esc(PRIV[r.extra] ?? r.extra)}${r.detail ? ` · ${esc(r.detail)}` : ""}`
                : `Anggaran: ${esc(r.extra || "—")}${r.detail ? ` · ${esc(r.detail)}` : ""}`;
          return `<div style="display: flex; gap: 12px; align-items: flex-start; padding: 14px 0; border-top: 1px solid #E3EBF7; flex-wrap: wrap"><span style="flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 4px"><span style="font-size: 12px; color: #5F6B7D">${esc(KIND[r.kind] ?? r.kind)} · ${esc(fmtDate(r.created_at, true))}</span><strong style="font-weight: 500">${esc(r.name)} <span style="font-weight: 400; color: #5F6B7D">· <a href="mailto:${esc(r.email)}" style="color: #2F74EB">${esc(r.email)}</a></span></strong><span style="font-size: 13px; line-height: 1.5; word-break: break-word">${info}</span></span>${pill(lab, tone)}<span style="display: flex; gap: 6px; flex-wrap: wrap">${acts}</span></div>`;
        })
        .join("")
    : `<p style="margin: 16px 0; font-size: 14px; color: #5F6B7D">Tidak ada permintaan.</p>`;
  return `<div data-req-panel style="display: flex; flex-direction: column; gap: 14px; padding: 4px 0 24px"><span style="display: flex; flex-wrap: wrap; gap: 8px">${tabs}</span><section style="background: #FFFFFF; border: 1px solid #E3EBF7; border-radius: 24px; padding: 6px 20px 10px">${rows}</section></div>`;
}
