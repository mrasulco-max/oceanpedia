import { FLATICON_MAP } from "./flaticon-map";
import { UICONS, uiconBox, type UiconName } from "./uicons";

/**
 * Ganti ikon garis bawaan desain di HTML papan dengan glyph Flaticon UIcons (lihat scripts/gen_flaticon_map.py).
 * Dijalankan sekali di server setelah semua bind selesai, jadi regex bind yang mengenali ikon lama tetap bekerja.
 * Ukuran, gaya, kelas, dan warna <svg> asal dipertahankan; ikon tanpa padanan (grafik, logo Google, alat gambar)
 * dibiarkan apa adanya.
 */
const SVG_RE = /<svg\b[^>]*\bviewBox="0 0 24 24"[^>]*>(?:(?!<\/?svg\b)[\s\S])*<\/svg>/g;
const DROP = /\s(?:viewBox|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin)="[^"]*"/g;

const attr = (s: string, name: string): string | null => s.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null;
const paint = (v: string | null): string | null => (v && v !== "none" ? v : null);

/** Markup Flaticon untuk satu <svg> desain, atau null bila tidak ada padanannya. */
export function flaticonSvg(svg: string): string | null {
  const head = svg.slice(0, svg.indexOf(">") + 1);
  const inner = svg
    .slice(head.length, -"</svg>".length)
    .replace(/<sc-if\b[^>]*>[\s\S]*?<\/sc-if>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const name: UiconName | undefined = FLATICON_MAP[inner];
  if (!name) return null;
  // Warna: isi logo berwarna (mis. WhatsApp hijau) → garis <svg> → isi <svg> → currentColor.
  const innerFill = inner.match(/\sfill="(#[0-9A-Fa-f]{3,8})"/)?.[1] ?? null;
  const color = paint(innerFill) ?? paint(attr(head, "stroke")) ?? paint(attr(head, "fill")) ?? "currentColor";
  const rest = head.slice(4, -1).replace(DROP, "").replace(/\s*\/$/, "");
  return `<svg${rest} viewBox="${uiconBox(name)}" fill="${color}"><path d="${UICONS[name]}"/></svg>`;
}

/** Atribusi lisensi Flaticon (wajib): ditempel di baris hak cipta footer situs dan baris versi Pengaturan aplikasi. */
const CREDIT = ' Ikon oleh <a href="https://www.flaticon.com/uicons" target="_blank" rel="noopener noreferrer" style="color: inherit; text-decoration: underline">Flaticon</a>.';

export function flaticonize(html: string): string {
  return html
    .replace(SVG_RE, (svg) => flaticonSvg(svg) ?? svg)
    .replace(/(©\s?\d{4} OceanPedia\b(?:(?!<\/span>)[\s\S])*?)(<\/span>)/, (_m, line: string, end: string) => `${line}${CREDIT}${end}`)
    .replace(/(OceanPedia v\d+\.\d+\.\d+ \(build \d+\)[^<]*?)(<)/, (_m, line: string, lt: string) => `${line} ·${CREDIT.slice(0, -1)}${lt}`);
}
