/**
 * Google AdSense: iklan Google mengisi slot iklan desain yang tidak berisi kampanye langsung.
 *
 * Diatur lewat variabel lingkungan proyek web (Vercel), lalu redeploy:
 *   NEXT_PUBLIC_ADSENSE_CLIENT        ID penerbit, mis. "ca-pub-1234567890123456"
 *                                     (tanpa ini: tidak ada skrip, meta, maupun ads.txt).
 *   NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY  ID unit iklan display (angka) untuk semua slot.
 *   NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE  (opsional) ID unit iklan untuk slot di tengah berita;
 *                                     kosong = memakai SLOT_DISPLAY.
 *
 * Sakelar nyala/mati tanpa deploy ada di Admin → Pengaturan (app_settings "google_ads").
 * Pelanggan Plus, panel admin, halaman akun/masuk/pembayaran/legal, /iklan, /developer,
 * Aurora AI, dan halaman pemeliharaan tidak pernah memuat iklan Google.
 */

export interface AdsenseConfig {
  client: string; // ca-pub-…
  slot: string; // unit display
  slotArticle: string; // unit di tengah berita
}

const CLIENT_RE = /^ca-pub-\d{10,20}$/;
const SLOT_RE = /^\d{6,20}$/;

/** ID penerbit yang valid, atau "" bila belum diisi / salah format. */
export function adsenseClient(): string {
  const c = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? "").trim();
  return CLIENT_RE.test(c) ? c : "";
}

/** Konfigurasi lengkap untuk menampilkan unit iklan; null bila ID penerbit atau unit display belum ada. */
export function adsenseConfig(): AdsenseConfig | null {
  const client = adsenseClient();
  const slot = (process.env.NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY ?? "").trim();
  if (!client || !SLOT_RE.test(slot)) return null;
  const art = (process.env.NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE ?? "").trim();
  return { client, slot, slotArticle: SLOT_RE.test(art) ? art : slot };
}

/** Baris ads.txt resmi Google untuk penerbit ini ("" bila belum diisi). */
export function adsTxt(): string {
  const c = adsenseClient();
  return c ? `google.com, ${c.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0\n` : "";
}

/** Halaman yang tidak boleh menampilkan iklan Google (tanpa konten editorial, alur akun, atau halaman penjualan iklan). */
const NO_GOOGLE = /^\/(masuk|daftar|verifikasi|lupa-sandi|plus|akun|pengaturan|legal|iklan|developer|ai|tulis|simulasi|notifikasi|tersimpan|offline|splash|selamat-datang)(\/|$)/;

export function googleAdsAllowed(path: string): boolean {
  return !NO_GOOGLE.test(path);
}

const attr = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * Unit AdSense ukuran tetap yang mengisi kotak slot (ukuran kotak sudah dipesan desain → tanpa pergeseran tata letak).
 * Skrip adsbygoogle.js baru dimuat saat slot mendekati layar (enhancer "adsense").
 */
export function adsenseIns(client: string, slot: string): string {
  return `<ins class="adsbygoogle" data-ad-client="${attr(client)}" data-ad-slot="${attr(slot)}" data-full-width-responsive="false" style="position: absolute; inset: 0; display: block; width: 100%; height: 100%; background: #F6F8FC"></ins>`;
}
