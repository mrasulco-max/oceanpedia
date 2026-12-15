import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "API Berita Publik — Ocean Pedia",
  description: "API gratis untuk menarik berita saham, forex, komoditas, dan crypto Ocean Pedia secara real-time (JSON & RSS).",
};

const API = (process.env.API_PUBLIC_URL ?? process.env.API_INTERNAL_URL ?? "https://oceanpedia-api.vercel.app").replace(/\/$/, "");

const BLUE = "#2F74EB";
const card: React.CSSProperties = { background: "#FFFFFF", border: "1px solid #E3EBF7", borderRadius: 24, padding: "20px 22px", marginBottom: 18 };
const code: React.CSSProperties = { display: "block", background: "#0B1530", color: "#E5ECFF", borderRadius: 16, padding: "14px 16px", fontSize: 13, lineHeight: 1.6, overflowX: "auto", whiteSpace: "pre", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" };
const th: React.CSSProperties = { textAlign: "left", padding: "10px 8px", borderBottom: "1px solid #E3EBF7", fontSize: 13, color: "#5F6B7D", fontWeight: 500 };
const td: React.CSSProperties = { padding: "10px 8px", borderBottom: "1px solid #E3EBF7", fontSize: 14, verticalAlign: "top" };

const params: [string, string][] = [
  ["category", "Slug kategori: saham, forex, crypto, komoditas, ekonomi, kebijakan, analisis (lihat /v1/public/categories)."],
  ["symbol", "Berita yang menautkan simbol tertentu, mis. BTCUSD, XAUUSD, AAPL."],
  ["q", "Kata kunci pencarian (maks. 100 karakter)."],
  ["ai", "true = hanya berita tulisan Aurora AI, false = hanya tulisan redaksi manusia."],
  ["since", "Waktu RFC 3339. Mengembalikan berita yang terbit SETELAH waktu ini, urut dari terlama. Pakai untuk polling real-time."],
  ["cursor", "Kursor halaman berikut (dari next_cursor) untuk menelusuri arsip, urut dari terbaru."],
  ["limit", "Jumlah berita per permintaan, 1–50 (bawaan 20)."],
];

const fields: [string, string][] = [
  ["id, slug, url", "Identitas berita dan tautan halaman di Ocean Pedia."],
  ["title, excerpt", "Judul dan ringkasan."],
  ["content", "Isi lengkap dalam Markdown (paragraf dipisah baris kosong, ## subjudul, **tebal**, [tautan](url)). null untuk berita Plus."],
  ["category", "{ slug, name, … }"],
  ["author_name, author_slug", "Penulis; berita otomatis memakai “Aurora AI”."],
  ["ai_generated", "true bila ditulis otomatis oleh Aurora AI."],
  ["sources", "Daftar sumber asli [{ name, url }] — selalu terisi untuk berita AI."],
  ["symbols", "Simbol market terkait."],
  ["cover_image, premium, breaking, reading_minutes", "Gambar sampul, status Plus, breaking, perkiraan menit baca."],
  ["published_at, updated_at", "Waktu ISO 8601 UTC."],
];

export default function Page() {
  return (
    <main style={{ maxWidth: 920, margin: "0 auto", padding: "40px 20px 80px", fontFamily: "Inter, system-ui, sans-serif", color: "#0B0B0F", background: "#F5F8FD" }}>
      <Link href="/" style={{ color: BLUE, fontSize: 14, textDecoration: "none" }}>
        ← Ocean Pedia
      </Link>
      <h1 style={{ fontSize: 36, fontWeight: 700, margin: "14px 0 8px" }}>API Berita Publik</h1>
      <p style={{ fontSize: 17, lineHeight: 1.6, color: "#3D4250", margin: "0 0 24px" }}>
        Tarik berita saham, forex, komoditas, dan crypto Ocean Pedia ke situs, aplikasi, bot, atau sistem bisnis Anda. Gratis, tanpa kunci API, dalam format JSON dan RSS. Berita
        baru terbit setiap jam, termasuk berita yang ditulis Aurora AI dari sumber tepercaya dan diperiksa faktanya secara otomatis.
      </p>

      <section style={card}>
        <h2 style={{ fontSize: 20, margin: "0 0 10px" }}>Mulai cepat</h2>
        <p style={{ margin: "0 0 10px", fontSize: 15 }}>Alamat dasar:</p>
        <code style={code}>{API}</code>
        <p style={{ margin: "14px 0 10px", fontSize: 15 }}>20 berita terbaru:</p>
        <code style={code}>{`curl "${API}/v1/public/news?limit=20"`}</code>
        <p style={{ margin: "14px 0 10px", fontSize: 15 }}>Berita crypto saja:</p>
        <code style={code}>{`curl "${API}/v1/public/news?category=crypto&limit=10"`}</code>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 20, margin: "0 0 10px" }}>Endpoint</h2>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>Metode & jalur</th>
              <th style={th}>Kegunaan</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["GET /v1/public/news", "Daftar berita terbit (terbaru dulu, atau sejak waktu tertentu dengan since)."],
              ["GET /v1/public/news/{slug}", "Satu berita lengkap."],
              ["GET /v1/public/news.rss", "Feed RSS 2.0 (30 berita terbaru, mendukung ?category=)."],
              ["GET /v1/public/categories", "Daftar kategori."],
            ].map(([a, b]) => (
              <tr key={a}>
                <td style={{ ...td, fontFamily: "ui-monospace, monospace", fontSize: 13, whiteSpace: "nowrap" }}>{a}</td>
                <td style={td}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 style={{ fontSize: 16, margin: "20px 0 6px" }}>Parameter /v1/public/news</h3>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {params.map(([a, b]) => (
              <tr key={a}>
                <td style={{ ...td, fontFamily: "ui-monospace, monospace", fontSize: 13, width: 110 }}>{a}</td>
                <td style={td}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 20, margin: "0 0 10px" }}>Real-time dengan polling</h2>
        <p style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 12px" }}>
          Simpan <b>next_since</b> dari setiap respons, lalu panggil lagi dengan <b>?since=</b> setiap 15–60 detik. Hanya berita yang belum Anda terima yang dikirim. Kirim
          header <b>If-None-Match</b> berisi ETag terakhir; bila tidak ada perubahan, server menjawab <b>304</b> tanpa isi sehingga hemat kuota.
        </p>
        <code style={code}>{`let since = new Date(Date.now() - 3600_000).toISOString();

async function poll() {
  const res = await fetch("${API}/v1/public/news?since=" + encodeURIComponent(since) + "&limit=50");
  const { data, next_since } = await res.json();
  for (const berita of data) {
    console.log(berita.published_at, berita.title, berita.url);
  }
  since = next_since;
}

setInterval(poll, 30_000);
poll();`}</code>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 20, margin: "0 0 10px" }}>Contoh respons</h2>
        <code style={code}>{`{
  "data": [
    {
      "id": "6a1c…",
      "slug": "bitcoin-naik-didorong-arus-masuk-etf",
      "url": "https://oceanpedia-web.vercel.app/berita/bitcoin-naik-didorong-arus-masuk-etf",
      "title": "Bitcoin Naik Didorong Arus Masuk ETF",
      "excerpt": "…",
      "content": "Paragraf pertama…\\n\\n## Arus dana ETF\\n\\n…",
      "category": { "slug": "crypto", "name": "Crypto" },
      "author_name": "Aurora AI",
      "ai_generated": true,
      "sources": [{ "name": "CoinDesk", "url": "https://www.coindesk.com/…" }],
      "symbols": ["BTCUSD"],
      "premium": false,
      "published_at": "2026-12-15T01:30:12Z"
    }
  ],
  "next_cursor": "MjAyNi0xMi0xNVQwMTozMDoxMlp8NmExYy4uLg",
  "next_since": "2026-12-15T01:30:12Z"
}`}</code>
        <h3 style={{ fontSize: 16, margin: "20px 0 6px" }}>Kolom</h3>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            {fields.map(([a, b]) => (
              <tr key={a}>
                <td style={{ ...td, fontFamily: "ui-monospace, monospace", fontSize: 13, width: 220 }}>{a}</td>
                <td style={td}>{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 20, margin: "0 0 10px" }}>Batas & ketentuan pakai</h2>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 15, lineHeight: 1.7 }}>
          <li>Tanpa kunci API dan bisa dipanggil langsung dari peramban (CORS terbuka).</li>
          <li>Batas wajar sekitar 20 permintaan per detik per alamat IP; respons di-cache 15 detik. Untuk polling, cukup sekali tiap 15–60 detik.</li>
          <li>Cantumkan “Ocean Pedia” dan tautan <b>url</b> berita saat menampilkan isinya. Untuk berita Aurora AI, tampilkan juga sumber aslinya dari kolom <b>sources</b>.</li>
          <li>Isi berita Plus tidak disertakan (content bernilai null).</li>
          <li>Informasi pasar bukan saran investasi.</li>
        </ul>
      </section>
    </main>
  );
}
