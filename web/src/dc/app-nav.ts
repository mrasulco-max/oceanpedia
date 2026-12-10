import "server-only";
import { closeOf } from "./kit";

/**
 * Navigasi bawah aplikasi (satu sumber untuk semua board app): Beranda · Market · Cari/Tambah · Kalender · Akun.
 * Watchlist dipindah ke menu Akun. Penulis/editor/admin (izin content.write): tab tengah menjadi "Tambah" (+)
 * menggantikan Cari; pencarian dipindah ke ikon header.
 */
const ICON_ATTR = 'width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const SEARCH_ICON = '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4-4"/>';
const PLUS_ICON = '<path d="M12 5v14M5 12h14"/>';
/** Bintang Aurora AI (satu besar + dua kecil) — tiap bintang berkelip bergantian. */
const AI_ICON =
  '<path class="ob-ai-s1" d="M11 3.5l1.7 4.6 4.6 1.7-4.6 1.7L11 16.1l-1.7-4.6-4.6-1.7 4.6-1.7z" fill="currentColor" stroke="none"/>' +
  '<path class="ob-ai-s2" d="M18 13.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor" stroke="none"/>' +
  '<path class="ob-ai-s3" d="M17.5 3.5l.5 1.3 1.3.5-1.3.5-.5 1.3-.5-1.3-1.3-.5 1.3-.5z" fill="currentColor" stroke="none"/>';

type Tab = { href: string; label: string; match: (p: string) => boolean; icon: string };

const TAB_HOME: Tab = {
  href: "/",
  label: "Beranda",
  match: (p) => p === "/",
  icon: '<path d="M4 19V9l8-5 8 5v10"/><path d="M9 19v-6h6v6"/>',
};
const TAB_MARKET: Tab = {
  href: "/market",
  label: "Market",
  match: (p) => p === "/market" || p.startsWith("/market/") || p === "/screener",
  icon: '<path d="M4 17l5-5 4 4 7-7"/><path d="M15 9h5v5"/>',
};
const TAB_AI: Tab = {
  href: "/ai",
  label: "Aurora AI",
  match: (p) => p === "/ai" || p.startsWith("/ai/"),
  icon: AI_ICON,
};
const TAB_KALENDER: Tab = {
  href: "/kalender",
  label: "Kalender",
  match: (p) => p === "/kalender",
  icon: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/>',
};
const TAB_AKUN: Tab = {
  href: "/akun",
  label: "Akun",
  match: (p) => p === "/akun" || p === "/pengaturan" || p === "/watchlist" || p === "/tersimpan",
  icon: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/><path d="M5 20c1-4 4-6 7-6s6 2 7 6"/>',
};

/** Isi tombol pil: aktif = pil biru gradasi + ikon putih; lainnya ikon abu. Label tetap terbaca pembaca layar. */
function pillItem(on: boolean, icon: string, label: string, strokeOn = 1.8, strokeOff = 1.8): string {
  return `<span class="ob-navpill${on ? " on" : ""}"><svg ${ICON_ATTR} stroke-width="${on ? strokeOn : strokeOff}">${icon}</svg></span><span class="ob-sr">${label}</span>`;
}

/** Tab tengah Aurora AI: bola gradasi aurora bergerak + bintang berkelip (berhenti bila pengguna memilih kurangi animasi). */
function aiLink(path: string): string {
  const on = TAB_AI.match(path);
  return `<a href="/ai" aria-label="Aurora AI"${on ? ' aria-current="page"' : ""} class="ob-navlink"><span class="ob-navpill ob-ai${on ? " on" : ""}"><span class="ob-ai-orb"><svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">${AI_ICON}</svg></span></span><span class="ob-sr">Aurora AI</span></a>`;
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
  `.ob-ai.on{width:60px;background:transparent}` +
  `.ob-ai-orb{width:40px;height:40px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#FFFFFF;` +
  `background:linear-gradient(120deg,#7C3AED,#2F74EB,#22D3EE,#2F74EB,#7C3AED);background-size:300% 300%;animation:ob-aurora 6s ease-in-out infinite}` +
  `.ob-ai.on .ob-ai-orb{width:56px;height:42px}` +
  `.ob-ai-orb path{transform-box:fill-box;transform-origin:center;animation:ob-twinkle 2.4s ease-in-out infinite}` +
  `.ob-ai-orb .ob-ai-s2{animation-delay:.6s}.ob-ai-orb .ob-ai-s3{animation-delay:1.2s}` +
  `@keyframes ob-aurora{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}` +
  `@keyframes ob-twinkle{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.62);opacity:.55}}` +
  `@media (prefers-reduced-motion:reduce){.ob-ai-orb,.ob-ai-orb path{animation:none}}` +
  `html[data-motion="reduce"] .ob-ai-orb,html[data-motion="reduce"] .ob-ai-orb path{animation:none}` +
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


/**
 * Tab tengah = Aurora AI (semua pengguna). Tombol "+" buat konten (penulis) pindah ke tombol mengambang
 * di kanan bawah (bekas posisi widget Aurora AI); Cari lewat ikon header.
 */
export function appNav(path: string): string {
  const items = [navLink(TAB_HOME, path), navLink(TAB_MARKET, path), aiLink(path), navLink(TAB_KALENDER, path), navLink(TAB_AKUN, path)].join("");
  return `<nav aria-label="Navigasi aplikasi">${NAV_CSS}${items}</nav>`;
}

/** Tombol "+" mengambang (penulis/editor): membuka lembar Buat konten. Berada di kanan bawah, di atas navigasi. */
export function createFab(raised = false): string {
  const bottom = raised ? "calc(140px + env(safe-area-inset-bottom))" : "calc(80px + env(safe-area-inset-bottom))";
  return (
    `<details data-create-fab style="position: fixed; right: 16px; bottom: ${bottom}; z-index: 45">` +
    `<style>[data-create-fab]>summary{list-style:none}[data-create-fab]>summary::-webkit-details-marker{display:none}[data-create-fab]>summary svg{transition:transform .2s}[data-create-fab][open]>summary svg{transform:rotate(45deg)}</style>` +
    `<summary aria-label="Buat konten" style="width: 52px; height: 52px; border-radius: 999px; background: linear-gradient(180deg,#4285F4,#2F74EB); color: #FFFFFF; display: flex; align-items: center; justify-content: center; cursor: pointer; border: 3px solid rgba(255,255,255,.85)"><svg ${ICON_ATTR} stroke-width="2.2">${PLUS_ICON}</svg></summary>` +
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
  let h = html.replace(/<nav aria-label="Navigasi aplikasi"[\s\S]*?<\/nav>/, () => appNav(path));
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
      h = h.slice(0, end) + appNav(path) + h.slice(end);
    }
  }
  const nav = h.includes('aria-label="Navigasi aplikasi"');
  // Tab Cari digantikan Aurora AI → pencarian lewat ikon header untuk semua pengguna.
  if (nav) h = ensureAppHeaderSearch(h);
  // FAB lama dari template dibuang; penulis mendapat tombol "+" mengambang (bekas posisi widget Aurora AI).
  h = h.replace(/<details data-create-fab[\s\S]*?<\/details>/g, "");
  if (nav && canWrite) h += createFab();
  return h;
}
