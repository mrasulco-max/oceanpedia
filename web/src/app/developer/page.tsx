import type { Metadata } from "next";
import Link from "next/link";
import { currentUser } from "@/lib/session";
import { SITE_URL } from "@/lib/site";
import DeveloperKeys from "./DeveloperKeys";
import { DEV_CSS } from "./styles";
import { getLayout } from "@/lib/layout";
import SiteHeader from "../site-header/SiteHeader";

export const metadata: Metadata = {
  title: "API Berita Ocean Pedia untuk pengembang",
  description: "API publik untuk menarik berita Ocean Pedia secara real-time: daftar berita, detail, kategori, polling, dan stream Server-Sent Events.",
  alternates: { canonical: "/developer" },
};
export const dynamic = "force-dynamic";

/** Alamat dasar API publik (bisa diganti lewat env PUBLIC_API_URL tanpa ubah kode). */
const API = (process.env.PUBLIC_API_URL ?? "https://api.jalaexplorer.tech").replace(/\/$/, "");

function Code({ children, lang }: { children: string; lang?: string }) {
  return (
    <pre className="dv-code" data-lang={lang}>
      <code>{children.trim()}</code>
    </pre>
  );
}

const sample = (SITE: string) => `{
  "data": [
    {
      "id": "6f1c…",
      "slug": "boj-diperkirakan-naikkan-suku-bunga",
      "url": "${SITE}/berita/boj-diperkirakan-naikkan-suku-bunga",
      "title": "BOJ diperkirakan naikkan suku bunga",
      "excerpt": "Bank of Japan diperkirakan menaikkan suku bunga 25 basis poin…",
      "category": { "slug": "forex", "name": "Forex" },
      "author": { "name": "Redaksi Ocean Pedia", "slug": "redaksi" },
      "cover_url": "https://…/cover.jpg",
      "cover_alt": "Gedung Bank of Japan",
      "is_premium": false,
      "is_breaking": false,
      "reading_minutes": 4,
      "published_at": "2026-12-14T12:41:29.625366Z"
    }
  ],
  "next_cursor": "2026-12-14T09:10:00Z",
  "sync_since": "2026-12-14T12:41:29.625366Z",
  "has_more": true
}`;

export default async function Page() {
  const me = await currentUser();
  // Desktop: header situs yang sama dengan halaman lain; ponsel tetap bilah sederhana.
  const desktop = (await getLayout()) === "web";
  return (
    <>
    {desktop && <SiteHeader path="/developer" user={me} />}
    <main className="dv">
      <style>{DEV_CSS}</style>
      {!desktop && (
      <header className="dv-top">
        <Link href="/" className="dv-brand">
          Ocean Pedia
        </Link>
        <span className="dv-tag">Pengembang</span>
        <span className="dv-sp" />
        <a href="#kunci" className="dv-pill">
          Buat kunci API
        </a>
      </header>
      )}

      <section className="dv-hero">
        <h1>API Berita Ocean Pedia</h1>
        <p>
          Tarik berita saham, forex, komoditas, dan kripto dari Ocean Pedia ke aplikasi, situs, atau sistem bisnismu secara real-time. Gratis dengan kunci API, data JSON, dan bisa
          dipanggil dari server maupun browser.
        </p>
        <div className="dv-facts">
          <div>
            <strong>Alamat dasar</strong>
            <code>{API}/v1/public</code>
          </div>
          <div>
            <strong>Batas bawaan</strong>
            <span>60 permintaan per menit, 10.000 per hari per kunci</span>
          </div>
          <div>
            <strong>Real-time</strong>
            <span>Stream SSE atau polling dengan since + ETag</span>
          </div>
        </div>
      </section>

      <nav className="dv-toc" aria-label="Isi halaman">
        <a href="#mulai">Mulai cepat</a>
        <a href="#autentikasi">Autentikasi</a>
        <a href="#endpoint">Endpoint</a>
        <a href="#realtime">Real-time</a>
        <a href="#batas">Batas & galat</a>
        <a href="#ketentuan">Ketentuan</a>
        <a href="#kunci">Kunci API</a>
      </nav>

      <section id="mulai" className="dv-sec">
        <h2>Mulai cepat</h2>
        <ol className="dv-steps">
          <li>
            Masuk ke akun Ocean Pedia, lalu buat kunci di bagian <a href="#kunci">Kunci API</a>. Kunci hanya ditampilkan sekali, jadi simpan di tempat aman.
          </li>
          <li>Kirim kunci lewat header X-API-Key di setiap permintaan.</li>
        </ol>
        <Code lang="bash">{`curl -H "X-API-Key: op_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" \\
  "${API}/v1/public/news?limit=5"`}</Code>
        <p>Contoh respons:</p>
        <Code lang="json">{sample(SITE_URL)}</Code>
      </section>

      <section id="autentikasi" className="dv-sec">
        <h2>Autentikasi</h2>
        <p>
          Setiap permintaan wajib membawa kunci API di header <code>X-API-Key</code>. Kunci diawali <code>op_</code>. Untuk <code>EventSource</code> di browser yang tidak bisa
          mengirim header, kunci boleh dikirim sebagai parameter <code>?api_key=</code>. Kunci di browser bisa dilihat pengunjung, jadi untuk aplikasi publik sebaiknya panggil API
          dari server-mu sendiri.
        </p>
        <p>CORS terbuka untuk semua origin (tanpa cookie). Semua endpoint hanya membaca data; tidak ada endpoint yang mengubah data.</p>
      </section>

      <section id="endpoint" className="dv-sec">
        <h2>Endpoint</h2>
        <div className="dv-table-wrap">
          <table className="dv-table">
            <thead>
              <tr>
                <th>Metode & path</th>
                <th>Isi</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <code>GET /v1/public/news</code>
                </td>
                <td>Daftar berita terbit, terbaru lebih dulu. Dengan since: hanya berita yang lebih baru, urut terlama ke terbaru.</td>
              </tr>
              <tr>
                <td>
                  <code>GET /v1/public/news/{"{slug}"}</code>
                </td>
                <td>Detail berita: isi, tag, simbol terkait, dan atribusi sumber.</td>
              </tr>
              <tr>
                <td>
                  <code>GET /v1/public/news/stream</code>
                </td>
                <td>Stream Server-Sent Events: event article setiap ada berita baru terbit.</td>
              </tr>
              <tr>
                <td>
                  <code>GET /v1/public/categories</code>
                </td>
                <td>Daftar kategori (slug, nama, jumlah berita).</td>
              </tr>
              <tr>
                <td>
                  <code>GET /v1/public/key</code>
                </td>
                <td>Info kunci yang dipakai dan sisa kuota hari ini.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>Parameter GET /v1/public/news</h3>
        <ul className="dv-params">
          <li>
            <code>category</code>: slug kategori, mis. <code>saham</code>, <code>forex</code>, <code>crypto</code>. Lihat /v1/public/categories.
          </li>
          <li>
            <code>tag</code>, <code>author</code>: slug tag atau penulis.
          </li>
          <li>
            <code>symbols</code>: simbol dipisah koma, mis. <code>BTCUSD,XAUUSD</code> (maks. 30).
          </li>
          <li>
            <code>q</code>: kata kunci pencarian (maks. 120 karakter).
          </li>
          <li>
            <code>limit</code>: 1 sampai 100, bawaan 20.
          </li>
          <li>
            <code>cursor</code>: isi dengan <code>next_cursor</code> untuk halaman berikutnya (lebih lama).
          </li>
          <li>
            <code>since</code>: waktu RFC 3339. Hanya berita yang terbit sesudahnya, urut naik. Isi dengan <code>sync_since</code> dari respons sebelumnya.
          </li>
        </ul>

        <h3>Detail berita</h3>
        <p>
          Detail menambahkan <code>body</code> (teks dengan paragraf dipisah baris kosong), <code>tags</code>, <code>symbols</code>, dan <code>source</code>. Untuk berita premium (
          <code>is_premium: true</code>), <code>body</code> hanya berisi paragraf pertama dan <code>locked</code> bernilai true; arahkan pembaca ke <code>url</code> untuk membaca
          lengkap.
        </p>
        <Code lang="bash">{`curl -H "X-API-Key: $OCEANPEDIA_KEY" "${API}/v1/public/news/boj-diperkirakan-naikkan-suku-bunga"`}</Code>
      </section>

      <section id="realtime" className="dv-sec">
        <h2>Berita real-time</h2>
        <h3>1. Stream Server-Sent Events</h3>
        <p>
          Buka <code>/v1/public/news/stream</code>. Server mengirim <code>event: article</code> berisi berita (bentuk sama dengan item daftar) dalam beberapa detik setelah terbit.
          Koneksi ditutup server setiap ±50 detik atau sesaat setelah mengirim berita; EventSource menyambung lagi otomatis dengan <code>Last-Event-ID</code>, jadi tidak ada berita yang
          terlewat. Filter <code>category</code>, <code>tag</code>, <code>author</code>, <code>symbols</code>, dan <code>q</code> juga berlaku di sini.
        </p>
        <Code lang="javascript">{`const es = new EventSource("${API}/v1/public/news/stream?category=crypto&api_key=" + KEY);
es.addEventListener("article", (e) => {
  const berita = JSON.parse(e.data);
  console.log(berita.published_at, berita.title, berita.url);
});`}</Code>
        <p>Di server Node.js, pustaka seperti eventsource bisa mengirim header X-API-Key. Setiap sambungan dihitung satu permintaan.</p>

        <h3>2. Polling dengan since dan ETag</h3>
        <p>
          Simpan <code>sync_since</code> dari respons, lalu panggil lagi dengan <code>?since=</code>. Kirim <code>If-None-Match</code> berisi ETag terakhir; bila tidak ada yang berubah,
          server menjawab 304 tanpa isi. Interval 15 sampai 60 detik sudah cukup dan tetap di bawah batas.
        </p>
        <Code lang="python">{`import time, requests
URL = "${API}/v1/public/news"
H = {"X-API-Key": KEY}
since = requests.get(URL, headers=H, params={"limit": 1}).json()["sync_since"]
while True:
    r = requests.get(URL, headers=H, params={"since": since, "limit": 100})
    for berita in r.json()["data"]:
        print(berita["published_at"], berita["title"])
    since = r.json()["sync_since"] or since
    time.sleep(30)`}</Code>
      </section>

      <section id="batas" className="dv-sec">
        <h2>Batas pemakaian dan galat</h2>
        <p>
          Bawaan setiap kunci: 60 permintaan per menit dan 10.000 per hari (hari dihitung UTC). Butuh lebih untuk bisnis? Hubungi kami lewat <Link href="/bantuan">Pusat bantuan</Link>.
          Setiap respons membawa header:
        </p>
        <ul className="dv-params">
          <li>
            <code>X-RateLimit-Limit</code>, <code>X-RateLimit-Remaining</code>, <code>X-RateLimit-Reset</code> (detik sampai menit berikutnya)
          </li>
          <li>
            <code>X-Quota-Limit</code>, <code>X-Quota-Remaining</code> (kuota harian)
          </li>
        </ul>
        <p>
          Galat memakai format <code>application/problem+json</code> (RFC 9457) dengan <code>title</code> dan <code>detail</code>:
        </p>
        <ul className="dv-params">
          <li>
            <code>400</code>: parameter tidak valid, mis. since bukan waktu RFC 3339.
          </li>
          <li>
            <code>401</code>: kunci tidak dikirim, salah, atau sudah dicabut.
          </li>
          <li>
            <code>404</code>: berita tidak ditemukan atau belum terbit.
          </li>
          <li>
            <code>429</code>: batas per menit atau kuota harian terlampaui; tunggu sesuai header <code>Retry-After</code>.
          </li>
        </ul>
      </section>

      <section id="ketentuan" className="dv-sec">
        <h2>Ketentuan pemakaian</h2>
        <ul className="dv-params">
          <li>API hanya memuat berita yang sudah terbit. Draf, data pembaca, dan analisis AI khusus pelanggan tidak tersedia.</li>
          <li>
            Saat menampilkan berita, cantumkan Ocean Pedia sebagai sumber dan tautkan ke <code>url</code> berita.
          </li>
          <li>Jangan membagikan kunci API. Cabut kunci yang bocor di bagian Kunci API dan buat yang baru.</li>
        </ul>
      </section>

      <section id="kunci" className="dv-sec">
        <h2>Kunci API</h2>
        <DeveloperKeys loggedIn={!!me} />
      </section>

      <footer className="dv-foot">
        <span>© Ocean Pedia</span>
        <Link href="/">Beranda</Link>
        <Link href="/bantuan">Bantuan</Link>
      </footer>
    </main>
    </>
  );
}
