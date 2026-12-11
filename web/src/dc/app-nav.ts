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

/** Isi tab: ikon dalam pil (aktif = pil biru muda + ikon biru) dan label di bawahnya (aktif tebal). */
function pillItem(on: boolean, icon: string, label: string): string {
  return `<span class="ob-navpill${on ? " on" : ""}"><svg ${ICON_ATTR} stroke-width="1.8">${icon}</svg></span><span class="ob-navlabel">${label}</span>`;
}

/** Tab tengah Aurora AI: tombol pil biru terangkat dengan cincin putih, gradasi aurora bergerak + bintang berkelip. */
function aiLink(path: string): string {
  const on = TAB_AI.match(path);
  return `<a href="/ai" aria-label="Aurora AI"${on ? ' aria-current="page"' : ""} class="ob-navlink ob-ai${on ? " on" : ""}" style="${LINK_STYLE}"><span class="ob-ai-ring"><span class="ob-ai-orb"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">${AI_ICON}</svg></span></span><span class="ob-navlabel">Aurora AI</span></a>`;
}

function navLink(t: Tab, path: string): string {
  const on = t.match(path);
  return `<a href="${t.href}" aria-label="${t.label}"${on ? ' aria-current="page"' : ""} class="ob-navlink${on ? " on" : ""}" style="${LINK_STYLE}">${pillItem(on, t.icon, t.label)}</a>`;
}

/**
 * Tata letak inti juga ditulis inline (dan !important di CSS) supaya bar tetap satu baris mendatar
 * walau stylesheet di dalam <nav> tidak terpasang/tertimpa (mis. setelah navigasi klien ke halaman Cari).
 */
const NAV_STYLE =
  "position: absolute; left: 0; right: 0; bottom: 0; z-index: 30; display: flex; flex-direction: row; flex-wrap: nowrap; align-items: flex-end; justify-content: space-around; " +
  "padding: 8px 4px calc(8px + env(safe-area-inset-bottom)); background: #FFFFFF; border-top: 1px solid #E8EDF4; box-sizing: border-box; width: 100%";
const LINK_STYLE = "flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; text-decoration: none";

/** Bar bawah penuh: ikon + label, tab aktif berpil biru muda, Aurora AI di tengah terangkat. Tanpa bayangan. */
const NAV_CSS =
  `<style>` +
  `.ob-appnav,[aria-label="Navigasi aplikasi"]{position:absolute!important;left:0;right:0;bottom:0;z-index:30;display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:flex-end;justify-content:space-around;` +
  `padding:8px 4px calc(8px + env(safe-area-inset-bottom));background:#FFFFFF;border-top:1px solid #E8EDF4;box-sizing:border-box;width:100%}` +
  `.ob-navlink{flex:1 1 0;min-width:0;display:flex!important;flex-direction:column;align-items:center;gap:4px;text-decoration:none;cursor:pointer;color:#4B5563}` +
  `.ob-navpill{width:56px;height:32px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#3B4250;transition:background .2s,color .2s}` +
  `.ob-navlink:hover .ob-navpill{color:#0B0B0F}` +
  `.ob-navpill.on{background:#E3EEFF;color:#2F74EB}` +
  `.ob-navlabel{font-size:12px;line-height:16px;font-weight:400;color:#4B5563;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}` +
  `.ob-navlink.on .ob-navlabel{font-weight:700;color:#0B0B0F}` +
  // Efek timbul (mirip tombol QRIS): cincin putih bergradasi dengan bayangan lembut, tombol pil mengilap di dalamnya.
  `.ob-ai-ring{margin-top:-34px;padding:6px;border-radius:999px;display:flex;background:linear-gradient(180deg,#EEF2F7 0%,#FFFFFF 55%);` +
  `box-shadow:0 -3px 10px rgba(15,23,42,.10),inset 0 1px 0 rgba(255,255,255,.9)}` +
  `.ob-ai-orb{position:relative;overflow:hidden;width:70px;height:46px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#FFFFFF;` +
  `background:linear-gradient(120deg,#7C3AED,#2F74EB,#22D3EE,#2F74EB,#7C3AED);background-size:300% 300%;animation:ob-aurora 6s ease-in-out infinite;` +
  `box-shadow:inset 0 2px 1px rgba(255,255,255,.45),inset 0 -4px 8px rgba(11,40,110,.35),0 4px 10px rgba(47,116,235,.35)}` +
  `.ob-ai-orb::before{content:"";position:absolute;left:10%;right:10%;top:3px;height:42%;border-radius:999px;background:linear-gradient(180deg,rgba(255,255,255,.38),rgba(255,255,255,0));pointer-events:none}` +
  `.ob-ai-orb svg{position:relative}` +
  `.ob-ai:active .ob-ai-orb{transform:translateY(1px);box-shadow:inset 0 1px 1px rgba(255,255,255,.35),inset 0 -2px 6px rgba(11,40,110,.35),0 2px 6px rgba(47,116,235,.3)}` +
  `.ob-ai.on .ob-navlabel{color:#2F74EB}` +
  `.ob-ai-orb path{transform-box:fill-box;transform-origin:center;animation:ob-twinkle 2.4s ease-in-out infinite}` +
  `.ob-ai-orb .ob-ai-s2{animation-delay:.6s}.ob-ai-orb .ob-ai-s3{animation-delay:1.2s}` +
  `@keyframes ob-aurora{0%{background-position:0% 50%}50%{background-position:100% 50%}100%{background-position:0% 50%}}` +
  `@keyframes ob-twinkle{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(.62);opacity:.55}}` +
  `@media (prefers-reduced-motion:reduce){.ob-ai-orb,.ob-ai-orb path{animation:none}}` +
  `html[data-motion="reduce"] .ob-ai-orb,html[data-motion="reduce"] .ob-ai-orb path{animation:none}` +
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
  return `<nav aria-label="Navigasi aplikasi" class="ob-appnav" style="${NAV_STYLE}">${NAV_CSS}${items}</nav>`;
}

/** Tombol "+" mengambang (penulis/editor): membuka lembar Buat konten. Berada di kanan bawah, di atas navigasi. */
export function createFab(raised = false): string {
  const bottom = raised ? "calc(140px + env(safe-area-inset-bottom))" : "calc(92px + env(safe-area-inset-bottom))";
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
  // Sudah ada tombol cari (ikon) di header → jangan tambah lagi (hindari dua ikon cari).
  if (/<a href="\/cari" aria-label="[^"]+"/.test(html) || /aria-label="Cari[^"]*"[^>]*href="\/cari"/.test(html)) return html;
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
  // Halaman Cari: layar penuh untuk mengetik & hasil — tanpa navigasi bawah dan tombol "+".
  if (path === "/cari") return html.replace(/<nav aria-label="Navigasi aplikasi"[\s\S]*?<\/nav>/, "").replace(/<details data-create-fab[\s\S]*?<\/details>/g, "");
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
