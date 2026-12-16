/**
 * Gambar responsif untuk berkas media OceanPedia (cdn.jalaexplorer.tech/media/{id} atau /v1/media/{id} di API).
 * API membuat versi kecil terkompres lewat ?w=… (160–1280 px), jadi tiap <img> diberi srcset + sizes
 * sehingga ponsel mengunduh gambar seukuran slotnya, bukan foto asli 1600 px.
 * Gambar pertama dimuat segera (biasanya foto utama/LCP); sisanya lazy.
 */

const WIDTHS = [160, 320, 480, 640, 960, 1280];
const MEDIA_RE = /^(https:\/\/[a-z0-9.-]+)\/(?:v1\/)?media\/([0-9a-f-]{36})$/i;

/** Lebar slot gambar (px) dari tag pembungkus terdekat sebelum <img> (style "width: Npx"), atau null. */
function slotWidth(html: string, at: number): number | null {
  const before = html.slice(Math.max(0, at - 800), at);
  const i = Math.max(before.lastIndexOf("<span"), before.lastIndexOf("<div"), before.lastIndexOf("<a "), before.lastIndexOf("<figure"));
  if (i < 0) return null;
  const end = before.indexOf(">", i) + 1;
  // Hanya bila <img> anak pertama pembungkus itu (tidak ada tag lain di antaranya).
  if (!end || before.slice(end).trim() !== "") return null;
  const tag = before.slice(i, end);
  const m = /style="[^"]*?(?:^|[;"\s])width:\s*(\d{2,4})px/.exec(tag);
  return m ? Number(m[1]) : null;
}

/**
 * Tambahkan srcset/sizes/lazy pada setiap <img> berkas media di HTML papan.
 * `kind` "app" = tampilan ponsel (lebar penuh layar), "web" = kanvas desktop 1280 px.
 */
export function responsiveImages(html: string, kind: "web" | "app" | "admin"): string {
  if (kind === "admin" || !html.includes("/media/")) return html;
  let first = true;
  return html.replace(/<img\b([^>]*?)\ssrc="([^"]+)"([^>]*)>/g, (tag, pre: string, src: string, post: string, offset: number) => {
    if (!MEDIA_RE.test(src) || /\ssrcset=/.test(tag)) return tag;
    const slot = slotWidth(html, offset);
    const sizes = slot ? `${slot}px` : kind === "app" ? "100vw" : "(max-width: 1279px) 100vw, 896px";
    const srcset = WIDTHS.map((w) => `${src}?w=${w} ${w}w`).join(", ");
    const fallback = `${src}?w=${slot && slot <= 320 ? 640 : 960}`;
    const load = first ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"';
    first = false;
    return `<img${pre} src="${fallback}" srcset="${srcset}" sizes="${sizes}"${load}${post}>`;
  });
}
