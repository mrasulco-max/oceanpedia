/**
 * Halaman semua kategori (/kategori) — tata letak layar "35 Kategori" di OceanPedia App Prototype:
 * tombol kembali + judul + cari, kalimat pengantar, lalu kartu 3 kolom (nama + jumlah berita di kiri atas,
 * gambar ubin 3D menempel di tepi bawah). Kategori & jumlah berita dari API; navigasi bawah aplikasi bersama.
 */
import Link from "next/link";
import Uicon from "@/lib/Uicon";
import type { Category } from "@/lib/types";

/** Gambar ubin per kategori (dari prototype). "art" = gambar tanpa latar, ditaruh di kanan bawah. */
export const ART: Record<string, Art> = {
  forex: { img: "/img/cat/forex.webp" },
  saham: { img: "/img/cat/saham.webp", art: true },
  komoditas: { img: "/img/cat/komoditas.webp", art: true },
  crypto: { img: "/img/cat/crypto.webp" },
  ekonomi: { img: "/img/cat/makro.webp" },
  kebijakan: { img: "/img/cat/kebijakan.webp" },
  analisis: { img: "/img/cat/analisis.webp" },
  edukasi: { img: "/img/cat/dokumen.webp" },
};
export type Art = { img: string; art?: boolean };
export const FALLBACK: Art = { img: "/img/cat/indeks.webp" };
/** Nama tampil sesuai prototype ("Saham" → "Saham AS", fokus pasar situs). */
export const LABEL: Record<string, string> = { saham: "Saham AS" };
/** Urutan seperti prototype; kategori lain menyusul menurut jumlah berita. */
const ORDER = ["forex", "saham", "komoditas", "crypto", "ekonomi", "kebijakan", "analisis", "edukasi"];

const CSS = `
.kc-frame{background:#EEF2F8;min-height:100vh;min-height:100dvh}
.kc{font-family:'Roboto',system-ui,sans-serif;background:#FFFFFF;color:#0B0B0F;min-height:100vh;min-height:100dvh;max-width:440px;margin:0 auto;overflow-x:hidden}
@media (min-width:600px){.kc{box-shadow:0 0 0 1px #E3EAF4,0 24px 60px rgba(11,11,15,.12)}}
.kc a{color:inherit;text-decoration:none}
.kc-nav{position:fixed;bottom:0;left:50%;transform:translateX(-50%);width:100%;max-width:440px;z-index:30}
`;

const btn = { width: 44, height: 44, borderRadius: 22, background: "#FFFFFF", color: "#0B0B0F", border: "1.5px solid #ECEEF2", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" as const, flexShrink: 0 };

export function sortCategories(list: Category[]): Category[] {
  return list
    .filter((c) => c.slug !== "sponsored" && c.article_count > 0)
    .sort((a, b) => {
      const ia = ORDER.indexOf(a.slug);
      const ib = ORDER.indexOf(b.slug);
      if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
      return b.article_count - a.article_count;
    });
}

export default function CategoryListApp({ cats, navHtml }: { cats: Category[]; navHtml: string }) {
  const n = new Intl.NumberFormat("id-ID");
  return (
    <div className="kc-frame">
      <div className="kc">
        {/* eslint-disable-next-line @next/next/no-css-tags, @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400..900&display=swap" precedence="default" />
        <style dangerouslySetInnerHTML={{ __html: CSS }} />
        <header style={{ padding: "calc(16px + env(safe-area-inset-top)) 20px 10px", display: "flex", alignItems: "center", gap: 12 }}>
          <Link href="/" aria-label="Kembali ke beranda" style={btn}>
            <Uicon name="angle-small-left" size={22} />
          </Link>
          <h1 style={{ margin: 0, flex: 1, fontSize: 20, fontWeight: 800 }}>Kategori</h1>
          <Link href="/cari" aria-label="Cari kategori" style={btn}>
            <Uicon name="search" size={20} />
          </Link>
        </header>
        <main style={{ padding: "8px 20px calc(112px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 16 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: "21px", color: "#6B7280" }}>Pilih kategori untuk melihat berita terbaru dan aset terkait.</p>
          {cats.length === 0 ? (
            <p style={{ margin: 0, padding: 16, borderRadius: 18, background: "#F5F6F7", fontSize: 14, color: "#6B7280" }}>Kategori belum bisa dimuat. Coba muat ulang halaman.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
              {cats.map((c) => {
                const a = ART[c.slug] ?? FALLBACK;
                return (
                  <Link key={c.slug} href={`/kategori/${c.slug}`} style={{ display: "flex", flexDirection: "column", borderRadius: 18, background: "#F5F6F7", overflow: "hidden" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "12px 12px 2px", minHeight: 62, boxSizing: "border-box" }}>
                      <span style={{ fontSize: 14, lineHeight: "18px", fontWeight: 800, color: "#0B0B0F" }}>{LABEL[c.slug] ?? c.name}</span>
                      <span style={{ fontSize: 11, lineHeight: "15px", color: "#6B7280" }}>{n.format(c.article_count)} berita</span>
                    </div>
                    <div
                      aria-hidden="true"
                      style={{
                        width: "100%",
                        aspectRatio: "4 / 3",
                        marginTop: "auto",
                        background: a.art ? `#F5F6F7 url("${a.img}") right -4px bottom -6px / auto 100% no-repeat` : `#F5F6F7 url("${a.img}") left 0 top 0 / cover no-repeat`,
                      }}
                    />
                  </Link>
                );
              })}
            </div>
          )}
        </main>
        <div className="kc-nav" dangerouslySetInnerHTML={{ __html: navHtml }} />
      </div>
    </div>
  );
}
