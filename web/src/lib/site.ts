/**
 * Domain utama situs (kanonis). Semua canonical, peta situs, robots.txt, dan data terstruktur
 * memakai alamat ini, apa pun domain yang dipakai pengunjung (domain lama dialihkan 301 ke sini).
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://jalaexplorer.tech").replace(/\/$/, "");
export const SITE_HOST = SITE_URL.replace(/^https?:\/\//, "");
export const SITE_NAME = "OceanPedia";
export const SITE_TAGLINE = "Platform Berita Market No 1 Di Asia";
export const SITE_DESCRIPTION = `${SITE_TAGLINE}. Berita dan data pasar saham AS, forex, komoditas, dan crypto secara real-time.`;

/** URL absolut di domain utama. */
export const abs = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);

/** Escape teks untuk XML (peta situs). */
export const xmlEsc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
