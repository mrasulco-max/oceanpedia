import "server-only";
import type { Article, ArticleCard } from "@/lib/types";
import { richParagraph } from "./richtext";

/**
 * Binder: mengisi template desain dengan data nyata di server, tanpa mengubah tata letaknya.
 * Prinsip: hanya mengganti teks/atribut di titik yang jelas (judul kartu, tautan, gambar),
 * sehingga tampilan tetap persis seperti artboard.
 */

export const SAMPLE_ARTICLE = "ihsg-menguat-ditopang-saham-perbankan";

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\{\{/g, "{ {");
}

const CATEGORY_LABELS = new Set(["Saham", "Ekonomi", "Crypto", "Komoditas", "Forex", "Analisis", "Kebijakan", "Politik", "Politik & Kebijakan", "Makro", "Pasar", "Emiten", "Edukasi", "Opini", "Energi", "Fintech", "Valas", "Dividen", "IPO", "Obligasi", "Teknologi", "Perbankan", "Global", "Bisnis", "Properti", "Startup", "Riset", "Regulasi"]);
const REL_TIME = /^(\d+\s?(dtk|detik|mnt|menit|jam|hari|j|m)( lalu)?|kemarin)$/i;
/** Label kategori kartu desain yang ditulis kapital (mis. "FOREX", "DIVIDEN"). */
const CAPS_LABELS = new Set([...CATEGORY_LABELS].map((l) => l.toUpperCase()));
/** Tanggal contoh desain, mis. "28 Okt 2026". */
const ABS_DATE = /^\d{1,2} (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Agt|Sep|Okt|Nov|Des) \d{4}$/;
/** "6 Des 2026" (WIB). */
export function wibDate(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(iso)).replace(/\.$/, "");
}
/** "Selasa" (WIB). */
export function wibWeekday(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", timeZone: "Asia/Jakarta" }).format(new Date(iso));
}
/** "22:26" (WIB). */
export function wibClock(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" }).format(new Date(iso)).replace(".", ":");
}

export function relTime(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 1000));
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} mnt`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam`;
  return `${Math.floor(s / 86400)} hari`;
}

/**
 * Semua kartu yang menautkan ke artikel contoh diarahkan ke artikel nyata (bergiliran),
 * dan judul/kategori/waktu/gambarnya diganti dengan data artikel tersebut.
 */
export function bindArticleCards(html: string, articles: ArticleCard[], opts: { skipFirst?: boolean } = {}): string {
  if (!articles.length) return html;
  let i = 0;
  const re = new RegExp(`<a\\b([^>]*?)href="/berita/${SAMPLE_ARTICLE}"([^>]*)>([\\s\\S]*?)</a>`, "g");
  return html.replace(re, (whole, pre: string, post: string, inner: string) => {
    const segs = [...inner.matchAll(/>([^<]+)</g)].map((m) => m[1]!.trim()).filter(Boolean);
    const headline = segs.reduce((a, b) => (b.length > a.length ? b : a), "");
    // Tautan tanpa judul (tombol "Baca selengkapnya", ikon) tetap diarahkan ke artikel terkait berikutnya.
    const a = articles[i % articles.length]!;
    if (headline.length >= 18) i++;
    if (opts.skipFirst && headline.length < 18) return whole;
    let body = inner;
    if (headline.length >= 18) {
      body = body.replace(`>${headline}<`, `>${esc(a.title)}<`);
      // Judul berukuran besar biasanya diikuti ringkasan; ganti bila ada teks panjang kedua.
      const second = segs.filter((t) => t !== headline && t.length > 60)[0];
      if (second && a.excerpt) body = body.replace(`>${second}<`, `>${esc(a.excerpt)}<`);
      for (const t of segs) {
        if (CATEGORY_LABELS.has(t)) body = body.replace(`>${t}<`, `>${esc(a.category.name)}<`);
        else if (CAPS_LABELS.has(t)) body = body.replace(`>${t}<`, `>${esc(a.category.name.toUpperCase())}<`);
        else if (REL_TIME.test(t)) body = body.replace(`>${t}<`, `>${relTime(a.published_at)}<`);
        else if (ABS_DATE.test(t)) body = body.replace(`>${t}<`, `>${wibDate(a.published_at)}<`);
      }
      // Jumlah komentar contoh (ikon gelembung + angka) tidak tersedia di kartu → dibuang beserta pemisahnya.
      body = body.replace(/<span aria-hidden="true">·<\/span>\s*<span[^>]*>\s*<svg\b(?:(?!<\/svg>)[\s\S])*?M8\.5 10\.5h\.01(?:(?!<\/svg>)[\s\S])*<\/svg>\s*\d+\s*<\/span>/, "");
      if (a.cover_url) body = body.replace(/src="\/img\/news-[12]\.jpg"/, `src="${esc(a.cover_url)}"`);
    }
    return `<a${pre}href="/berita/${encodeURIComponent(a.slug)}"${post}>${body}</a>`;
  });
}

/** Detail berita: judul, ringkasan, isi, penulis, kategori. */
export function bindArticleDetail(html: string, a: Article): string {
  let h = html;
  // Judul (h1 pertama).
  h = h.replace(/(<h1\b[^>]*>)([\s\S]*?)(<\/h1>)/, (_m, o: string, _t: string, c: string) => `${o}${esc(a.title)}${c}`);

  // Paragraf: ringkasan = <p> pertama setelah h1; isi = <p> berikutnya hingga judul "Baca juga".
  const h1End = h.indexOf("</h1>");
  const stop = h.indexOf(">Baca juga<");
  if (h1End > 0 && stop > h1End) {
    const head = h.slice(0, h1End);
    let mid = h.slice(h1End, stop);
    const tail = h.slice(stop);
    // Kartu grafik "IHSG · hari ini" dari desain berisi data contoh dan tidak terkait isi artikel → dibuang.
    const chart = mid.indexOf(">IHSG · hari ini<");
    if (chart >= 0) {
      const from = mid.lastIndexOf("<a ", chart);
      const end = mid.indexOf("</a>", chart);
      if (from >= 0 && end > chart && mid.lastIndexOf("</a>", chart) < from) mid = mid.slice(0, from) + mid.slice(end + 4);
    }
    // Kutipan contoh desain ("Selama asing masih beli bersih…") tidak terkait isi artikel → dibuang.
    mid = mid.replace(/<blockquote\b[^>]*>(?:(?!<\/blockquote>)[\s\S])*?Selama asing masih beli bersih[\s\S]*?<\/blockquote>/, "");
    const paras = a.locked ? [a.excerpt] : a.body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let pi = 0;
    let first = true;
    // Semua paragraf isi memakai gaya paragraf isi pertama dari desain (ukuran huruf, jarak baris, margin),
    // sehingga paragraf ke-4 dst. (yang ditambahkan) selaras dengan baris awal.
    let bodyOpen = "";
    mid = mid.replace(/(<p\b[^>]*>)([\s\S]*?)(<\/p>)/g, (whole, o: string, inner: string, c: string) => {
      if (/<(div|img|svg)\b/.test(inner) || inner.includes("data-ai-")) return whole; // kartu Analisis AI diisi binder AI
      const ob = o.replace(/^<p\b/, "<p data-ab");
      if (first) {
        first = false;
        return `${ob}${esc(a.excerpt)}${c}`;
      }
      if (!bodyOpen) bodyOpen = ob;
      if (pi < paras.length) return `${bodyOpen}${richParagraph(paras[pi++]!)}${c}`;
      return ""; // desain punya paragraf lebih banyak dari artikel → sembunyikan sisanya
    });
    if (!bodyOpen) bodyOpen = '<p data-ab style="margin: 0 0 18px; font-size: 17px; line-height: 1.75">';
    // Isi lebih panjang dari jumlah paragraf desain → tambahkan setelah paragraf terakhir yang terisi.
    if (pi < paras.length) {
      const rest = paras.slice(pi).map((p) => `${bodyOpen}${richParagraph(p)}</p>`).join("");
      const lastP = mid.lastIndexOf("</p>");
      if (lastP >= 0) mid = mid.slice(0, lastP + 4) + rest + mid.slice(lastP + 4);
    }
    // Tag market terkait: ketuk untuk membuka halaman market-nya.
    if (a.symbols?.length) {
      const chips = a.symbols
        .map((s) => `<a href="/market/${encodeURIComponent(s)}" data-art-sym style="display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 999px; background: #E5ECFF; color: #1E40AF; font-size: 13px; font-weight: 500; text-decoration: none">#${esc(s)} <span aria-hidden="true">›</span></a>`)
        .join("");
      const row = `<div aria-label="Market terkait" style="display: flex; flex-direction: column; gap: 8px; margin: 8px 0 20px"><span style="font-size: 12px; letter-spacing: .06em; color: #5F6B7D">MARKET TERKAIT</span><div style="display: flex; flex-wrap: wrap; gap: 8px">${chips}</div></div>`;
      const lastP = mid.lastIndexOf("</p>");
      if (lastP >= 0) mid = mid.slice(0, lastP + 4) + row + mid.slice(lastP + 4);
    }
    h = head + mid + tail;
  }

  // Tanggal & jam terbit di kepala artikel (contoh desain "28 Okt 2026 · 16:20 WIB").
  // Desain web: "Rabu, 28 Okt 2026 · 16:20 WIB · 5 menit baca"; desain app: "28 Okt 2026 · 16:20 WIB".
  if (a.published_at)
    h = h.replace(
      />(?:[A-Z][a-z]+, )?\d{1,2} (?:Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des) \d{4} · \d\d:\d\d WIB( · \d+ menit baca)?</,
      (_m, mins: string | undefined) =>
        `>${mins ? `${wibWeekday(a.published_at)}, ` : ""}${wibDate(a.published_at)} · ${wibClock(a.published_at)} WIB${mins ? ` · ${a.reading_minutes || 1} menit baca` : ""}<`,
    );
  // Penulis & kategori di kepala artikel.
  const author = a.author?.name ?? a.author_name;
  h = h.split(">Maya Lestari<").join(`>${esc(author)}<`);
  h = h.split(">ML<").join(`>${esc(initials(author))}<`);
  // Tautan & keterangan penulis: profil penulis artikel ini (bukan contoh desain /penulis/maya-lestari).
  const authorSlug = a.author?.slug || a.author_slug;
  const authorTitle = a.author?.title || "Redaksi OceanPedia";
  h = authorSlug ? h.split('href="/penulis/maya-lestari"').join(`href="/penulis/${encodeURIComponent(authorSlug)}"`) : h.split('href="/penulis/maya-lestari"').join('href="/cari"');
  h = h.split(">Analis Saham</span>").join(`>${esc(authorTitle)}</span>`);
  h = h.replace(/>Analis Saham · \d+ menit baca</, `>${esc(authorTitle)} · ${a.reading_minutes || 1} menit baca<`);
  h = h.split(">Analis saham redaksi OceanPedia. Fokus perbankan, IPO, dan dividen.<").join(`>${esc(`${authorTitle} · lihat profil & semua tulisan ${author}`)}<`);
  if (a.author?.avatar_url) {
    const ini = esc(initials(author));
    h = h.replace(new RegExp(`(<span style="width: (?:38|42|56)px; height: (?:38|42|56)px; border-radius: 999px;[^"]*">)${ini.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(</span>)`, "g"), `$1<img src="${esc(a.author.avatar_url)}" alt="" style="width: 100%; height: 100%; border-radius: 999px; object-fit: cover">$2`);
  }
  // Tautan kategori contoh → kategori nyata; chip tag → /topik/{slug}.
  if (a.category?.slug) {
    const catHref = `href="/kategori/${encodeURIComponent(a.category.slug)}"`;
    const catName = esc(a.category.name);
    // Mulai dari breadcrumb/konten utama, bukan menu navigasi atas (menu "Kategori" tetap menautkan semua kategori).
    const navEnd = h.indexOf('aria-label="Breadcrumb"');
    const start = navEnd > 0 ? navEnd : Math.max(0, h.lastIndexOf("<article", h.indexOf("<h1")));
    const pre = h.slice(0, start);
    let body = h.slice(start);
    // Breadcrumb: Beranda › {kategori} (sub-kategori contoh "Analisis" dibuang).
    body = body.replace(/(aria-label="Breadcrumb"[\s\S]*?)href="\/kategori\/saham">Saham<\/a>›<span[^>]*>[^<]*<\/span>/, `$1${catHref}>${catName}</a>`);
    // Kicker di atas judul: chip kategori nyata; chip contoh "Analisis" dibuang.
    const h1 = body.indexOf("<h1");
    if (h1 > 0) {
      let kick = body.slice(0, h1);
      kick = kick.replace(/>Saham</, `>${catName}<`).replace(/<span style="[^"]*background: #EDE9FE;[^"]*">Analisis<\/span>/, "");
      body = kick + body.slice(h1);
    }
    // "Lainnya di Saham" → kategori artikel ini.
    body = body.replace(/href="\/kategori\/saham"([^>]*)>Lainnya di Saham</, `${catHref}$1>Lainnya di ${catName}<`);
    body = body.replace(/href="\/kategori\/saham"/g, catHref);
    h = pre + body;
  }
  // Keterangan foto contoh desain: pakai teks alt sampul bila berbeda dari judul, selain itu dibuang.
  const alt = (a.cover_alt || "").trim();
  h = h.replace(/<figcaption\b([^>]*)>Ilustrasi pergerakan IHSG\. \(Foto: Redaksi OceanPedia\)<\/figcaption>/, (_m, attrs: string) =>
    alt && alt !== a.title.trim() ? `<figcaption${attrs}>${esc(alt)}</figcaption>` : "",
  );
  // Baris tag contoh desain (#IHSG, #Perbankan, …) selalu dibuang; tag nyata disisipkan di bawah bila ada.
  h = h.replace(/<div style="[^"]*">(?:<a\b[^>]*href="\/topik\/ihsg"[^>]*>[^<]*<\/a>\s*)+<\/div>/g, "");
  if (a.tags?.length) {
    const tagChips = a.tags
      .slice(0, 8)
      .map((t) => `<a href="/topik/${encodeURIComponent(t.slug)}" style="display: inline-flex; align-items: center; padding: 6px 12px; border-radius: 999px; background: #F6F8FC; border: 1px solid #E3EAF4; color: #2F74EB; font-size: 13px; font-weight: 500; text-decoration: none">#${esc(t.name)}</a>`)
      .join("");
    const tagRow = `<div aria-label="Tag artikel" style="display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 8px">${tagChips}</div>`;
    const market = h.indexOf('aria-label="Market terkait"');
    if (market > 0) h = h.slice(0, market) + tagRow + h.slice(market);
    else {
      const baca = h.indexOf(">Baca juga<");
      if (baca > 0) {
        const insertAt = h.lastIndexOf("</p>", baca);
        if (insertAt > 0) h = h.slice(0, insertAt + 4) + tagRow + h.slice(insertAt + 4);
      }
    }
  }
  if (a.cover_url) h = h.replace(/src="\/img\/news-1\.jpg"/, `src="${esc(a.cover_url)}"`);
  return h;
}

/** Ganti semua kemunculan nama/teks contoh yang persis (dibatasi tag) dengan nilai nyata. */
export function replaceText(html: string, from: string, to: string): string {
  return html.split(`>${from}<`).join(`>${esc(to)}<`);
}

// ---------------------------------------------------------------------------
// Form login: kosongkan nilai contoh & tandai field untuk enhancer "login".
// ---------------------------------------------------------------------------
export function bindLogin(html: string, emailSample: string, submitText: string): string {
  let h = html;
  const emailRe = new RegExp(`<input([^>]*?)value="${emailSample.replace(/\./g, "\\.")}"([^>]*)>`);
  if (!emailRe.test(h)) throw new Error("bindLogin: input email tidak ditemukan");
  h = h.replace(emailRe, (_m, a: string, b: string) =>
    `<input${a.replace(/type="text"/, 'type="email"')}value="" data-login-email autocomplete="username" inputmode="email" placeholder="nama@email.com"${b.replace(/placeholder="[^"]*"/, "")}>`,
  );
  h = h.replace(/<input([^>]*?)value="•+"([^>]*)>/, (_m, a: string, b: string) =>
    `<input${a.replace(/type="password"/, 'type="password"')}value="" data-login-password autocomplete="current-password" placeholder="Kata sandi"${b.replace(/placeholder="[^"]*"/, "")}>`,
  );
  // Tombol kirim: tautan/tombol bergradien dengan teks submitText.
  let found = false;
  h = h.replace(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g, (whole, tag: string, attrs: string, inner: string) => {
    if (found || !/class="?ob-anim/.test(attrs)) return whole;
    if (inner.replace(/<[^>]+>/g, "").trim() !== submitText) return whole;
    found = true;
    return `<${tag} data-login-submit${attrs}>${inner}</${tag}>`;
  });
  if (!found) throw new Error("bindLogin: tombol kirim tidak ditemukan");
  // Tandai form untuk CSS mobile + enhancer login.
  if (!h.includes("data-login-form")) {
    h = h.replace('<div style="position: relative; width: 100%; height: 100%;', '<div data-login-form style="position: relative; width: 100%; height: 100%;');
  }
  // Area gulir app (absolute top/bottom): izinkan scroll + safe-area agar CTA tidak terpotong keyboard.
  h = h.replace(
    /(<div class="ob-scroll")( style="position: absolute; left: 0; right: 0; top: 96px; bottom: 0;)/,
    '$1 data-login-scroll$2 overflow-y: auto; -webkit-overflow-scrolling: touch; padding-bottom: max(28px, env(safe-area-inset-bottom));',
  );
  return h;
}

/** Tautan/tombol "Keluar" menghapus sesi sungguhan (enhancer "logout"). */
export function bindLogout(html: string, toHome = true): string {
  return html.replace(/<(a|button)\b([^>]*)>([\s\S]*?)<\/\1>/g, (whole, tag: string, attrs: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, "").trim();
    if (!/^Keluar\b/.test(text)) return whole;
    // Pembaca: setelah keluar selalu kembali ke beranda. Panel redaksi: ke tujuan tautan (halaman masuk admin).
    const href = /href="([^"]*)"/.exec(attrs)?.[1] ?? "/";
    const to = toHome ? "/" : href.startsWith("/") ? href : "/";
    return `<${tag} data-logout="${to}"${toHome ? attrs.replace(/href="[^"]*"/, 'href="/"') : attrs}>${inner}</${tag}>`;
  });
}

/** Inisial avatar (mis. "ML" → "HK") untuk nama penulis. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
