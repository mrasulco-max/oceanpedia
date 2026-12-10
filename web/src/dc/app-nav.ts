import "server-only";
import { closeOf } from "./kit";

/**
 * Navigasi bawah aplikasi (satu sumber untuk semua board app): Beranda · Market · Cari/Tambah · Kalender · Akun.
 * Watchlist dipindah ke menu Akun. Penulis/editor/admin (izin content.write): tab tengah menjadi "Tambah" (+)
 * menggantikan Cari; pencarian dipindah ke ikon header.
 */
const ICON_ATTR = 'width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const SEARCH_ICON =
  '<g fill="currentColor" stroke="none" opacity=".18"><circle cx="11" cy="11" r="7"/></g><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.9-3.9"/>';
const PLUS_ICON = '<path d="M12 5v14M5 12h14"/>';

type Tab = { href: string; label: string; match: (p: string) => boolean; icon: string };

const TAB_HOME: Tab = {
  href: "/",
  label: "Beranda",
  match: (p) => p === "/",
  icon: '<g fill="currentColor" stroke="none" opacity=".18"><rect x="3.5" y="3.5" width="7.5" height="9" rx="2.8"/><rect x="13" y="11.5" width="7.5" height="9" rx="2.8"/></g><rect x="3.5" y="3.5" width="7.5" height="9" rx="2.8"/><rect x="13" y="3.5" width="7.5" height="6" rx="2.8"/><rect x="13" y="11.5" width="7.5" height="9" rx="2.8"/><rect x="3.5" y="14.5" width="7.5" height="6" rx="2.8"/>',
};
const TAB_MARKET: Tab = {
  href: "/market",
  label: "Market",
  match: (p) => p === "/market" || p.startsWith("/market/") || p === "/screener",
  icon: '<g fill="currentColor" stroke="none" opacity=".18"><path d="M3.5 17l5.5-5.5 4 4 7.5-7.5V20H3.5z"/></g><path d="M3.5 17l5.5-5.5 4 4 7.5-7.5"/><path d="M15 8h5.5v5.5"/>',
};
const TAB_CARI: Tab = {
  href: "/cari",
  label: "Cari",
  match: (p) => p === "/cari",
  icon: SEARCH_ICON,
};
const TAB_KALENDER: Tab = {
  href: "/kalender",
  label: "Kalender",
  match: (p) => p === "/kalender",
  icon: '<g fill="currentColor" stroke="none" opacity=".18"><path d="M3.5 9.5V8a3.5 3.5 0 0 1 3.5-3.5h10A3.5 3.5 0 0 1 20.5 8v1.5z"/></g><rect x="3.5" y="4.5" width="17" height="16" rx="4"/><path d="M3.5 9.5h17M8 2.8v3.4M16 2.8v3.4"/><circle cx="8.5" cy="14" r=".9" fill="currentColor" stroke="none"/><circle cx="12" cy="14" r=".9" fill="currentColor" stroke="none"/><circle cx="15.5" cy="14" r=".9" fill="currentColor" stroke="none"/>',
};
const TAB_AKUN: Tab = {
  href: "/akun",
  label: "Akun",
  match: (p) => p === "/akun" || p === "/pengaturan" || p === "/watchlist" || p === "/tersimpan",
  icon: '<g fill="currentColor" stroke="none" opacity=".18"><circle cx="12" cy="8" r="4"/><path d="M4.8 20.5c.7-3.8 3.6-6 7.2-6s6.5 2.2 7.2 6z"/></g><circle cx="12" cy="8" r="4"/><path d="M4.8 20.5c.7-3.8 3.6-6 7.2-6s6.5 2.2 7.2 6"/>',
};

/** Isi tombol pil: aktif = pil biru gradasi + ikon putih; lainnya ikon abu. Label tetap terbaca pembaca layar. */
function pillItem(on: boolean, icon: string, label: string, strokeOn = 2, strokeOff = 1.8): string {
  return `<span class="ob-navpill${on ? " on" : ""}"><svg ${ICON_ATTR} stroke-width="${on ? strokeOn : strokeOff}">${icon}</svg></span><span class="ob-sr">${label}</span>`;
}

function navLink(t: Tab, path: string): string {
  const on = t.match(path);
  return `<a href="${t.href}" aria-label="${t.label}"${on ? ' aria-current="page"' : ""} class="ob-navlink">${pillItem(on, t.icon, t.label)}</a>`;
}

/** Gaya dock kaca putih (mirip dock Jurnal Trading): pil mengambang, blur latar, tanpa bayangan. */
const NAV_CSS =
  `<style>` +
  `[aria-label="Navigasi aplikasi"]{position:absolute;left:50%;bottom:calc(12px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:30;display:flex;align-items:center;gap:2px;padding:6px;border-radius:999px;` +
  `background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);border:1px solid rgba(203,213,225,.7);width:max-content;max-width:calc(100% - 32px);box-sizing:border-box}` +
  `@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){[aria-label="Navigasi aplikasi"]{background:rgba(255,255,255,.96)}}` +
  `.ob-navlink,[data-create-nav]>summary{display:flex;align-items:center;justify-content:center;text-decoration:none;cursor:pointer;list-style:none}` +
  `[data-create-nav]>summary::-webkit-details-marker{display:none}` +
  `.ob-navpill{width:52px;height:42px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#5F6B7D;transition:background .2s,color .2s}` +
  `.ob-navlink:hover .ob-navpill,[data-create-nav]>summary:hover .ob-navpill{color:#0B0B0F}` +
  `.ob-navpill.on{width:60px;background:linear-gradient(180deg,#4285F4,#2F74EB);color:#FFFFFF}` +
  `.ob-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}` +
  `</style>`;

/** Lembar pilihan Artikel / Short (dipakai tab Tambah di nav). */
function createSheet(): string {
  const opt = (href: string, title: string, sub: string, icon: string) =>
    `<a href="${href}" style="display: flex; align-items: center; gap: 14px; padding: 14px 16px; border-radius: 16px; background: #F6F8FC; color: #0B0B0F; text-decoration: none"><span style="flex: none; width: 44px; height: 44px; border-radius: 14px; background: #E5ECFF; color: #2F74EB; display: flex; align-items: center; justify-content: center"><svg ${ICON_ATTR} stroke-width="1.9">${icon}</svg></span><span style="display: flex; flex-direction: column; gap: 2px"><strong style="font-size: 15px; font-weight: 500">${title}</strong><span style="font-size: 12px; color: #5F6B7D">${sub}</span></span></a>`;
  return (
    `<div role="menu" style="position: fixed; left: 0; right: 0; bottom: 0; z-index: 46; padding: 20px 20px calc(24px + env(safe-area-inset-bottom)); border-radius: 24px 24px 0 0; background: #FFFFFF; box-shadow: 0 -12px 40px rgba(11,11,15,.18); display: flex; flex-direction: column; gap: 10px">` +
    `<span style="align-self: center; width: 40px; height: 4px; border-radius: 999px; background: #D5DCE6"></span>` +
    `<strong style="font-size: 17px; font-weight: 700; margin: 4px 0">Buat konten</strong>` +
    opt("/tulis/artikel", "Tulis artikel", "Gambar, judul, deskripsi, dan market terkait", '<path d="M5 4.5h10l4 4v11H5z"/><path d="M8.5 11h7M8.5 14.5h7M8.5 7.5h3"/>') +
    opt("/tulis/short", "Unggah Ocean Short", "Video vertikal pendek ala TikTok", '<rect x="6" y="3" width="12" height="18" rx="3"/><path d="M10.5 9.5v5l4-2.5z" fill="currentColor"/>') +
    `</div>`
  );
}

/** Tab tengah "Tambah" untuk penulis: membuka sheet buat konten (bukan rute /cari). */
function createNavTab(path: string): string {
  const on = path.startsWith("/tulis");
  return (
    `<details data-create-nav>` +
    `<summary aria-label="Buat konten"${on ? ' aria-current="page"' : ""}>${pillItem(on, PLUS_ICON, "Tambah", 2.2, 2)}</summary>${createSheet()}</details>`
  );
}

export function appNav(path: string, canWrite = false): string {
  const mid = canWrite ? createNavTab(path) : navLink(TAB_CARI, path);
  const items = [navLink(TAB_HOME, path), navLink(TAB_MARKET, path), mid, navLink(TAB_KALENDER, path), navLink(TAB_AKUN, path)].join("");
  return `<nav aria-label="Navigasi aplikasi">${NAV_CSS}${items}</nav>`;
}

/** @deprecated FAB mengambang diganti tab Tambah di nav untuk canWrite; tetap diekspor bila dipanggil lama. */
export function createFab(raised = false): string {
  const bottom = raised ? "calc(156px + env(safe-area-inset-bottom))" : "calc(92px + env(safe-area-inset-bottom))";
  return (
    `<details data-create-fab style="position: fixed; right: 16px; bottom: ${bottom}; z-index: 45">` +
    `<style>[data-create-fab]>summary{list-style:none}[data-create-fab]>summary::-webkit-details-marker{display:none}[data-create-fab][open]>summary{transform:rotate(45deg)}</style>` +
    `<summary aria-label="Buat konten" style="width: 56px; height: 56px; border-radius: 18px; background: #0B0B0F; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-size: 30px; line-height: 1; cursor: pointer; box-shadow: 0 8px 24px rgba(11,11,15,.3); transition: transform .2s">+</summary>` +
    createSheet() +
    `</details>`
  );
}

const HEADER_SEARCH =
  `<a href="/cari" aria-label="Cari" style="flex: none; width: 40px; height: 40px; border-radius: 999px; border: 1px solid #E3EAF4; color: #0B0B0F; display: flex; align-items: center; justify-content: center"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SEARCH_ICON}</svg></a>`;

/**
 * Pastikan header app punya ikon Cari (setelah tab Cari diganti Tambah).
 * Prioritas: ganti ikon Kalender di header (sudah ada di nav bawah), atau sisipkan sebelum Notifikasi.
 */
export function ensureAppHeaderSearch(html: string): string {
  if (/<a href="\/cari"[^>]*aria-label="Cari"/.test(html) || /aria-label="Cari"[^>]*href="\/cari"/.test(html)) return html;
  // Home & banyak board: ikon kalender di header — ganti jadi Cari.
  const kal = html.match(/<a href="\/kalender" aria-label="Kalender ekonomi"[^>]*>[\s\S]*?<\/a>/);
  if (kal) return html.replace(kal[0], HEADER_SEARCH);
  // Sisipkan sebelum Notifikasi bila ada.
  const notif = html.search(/<a href="\/notifikasi" aria-label="Notifikasi/);
  if (notif >= 0) return html.slice(0, notif) + HEADER_SEARCH + html.slice(notif);
  return html;
}

/**
 * Ganti navigasi bawah desain dengan navigasi bersama. Halaman Kalender (tanpa nav di desain)
 * ikut mendapat navigasi karena kini menjadi tab utama.
 * Penulis/admin: tab Cari → Tambah (+); pencarian lewat header; tanpa FAB + mengambang.
 */
export function bindAppNav(html: string, path: string, canWrite: boolean): string {
  let h = html.replace(/<nav aria-label="Navigasi aplikasi"[\s\S]*?<\/nav>/, () => appNav(path, canWrite));
  const hasNav = h.includes('aria-label="Navigasi aplikasi"');
  if (!hasNav && path === "/kalender") {
    // Cocokkan scroller utama walau overflow-x / overscroll sudah disisipkan bindCalendarApp.
    // top bisa sudah diubah hideFakeStatusBar (calc(...)).
    const sig =
      /(<div class="ob-scroll" style="position: absolute; top: [^;]+; left: 0; right: 0; bottom: 0;[^"]*?padding: 0 20px )(?:40|120)px/;
    const scroller = h.search(sig);
    if (scroller >= 0) {
      h = h.replace(sig, "$1120px");
      const end = closeOf(h, scroller);
      h = h.slice(0, end) + appNav(path, canWrite) + h.slice(end);
    }
  }
  if (canWrite && h.includes('aria-label="Navigasi aplikasi"')) h = ensureAppHeaderSearch(h);
  // Hapus FAB + mengambang lama bila masih tertanam di template.
  h = h.replace(/<details data-create-fab[\s\S]*?<\/details>/g, "");
  return h;
}
