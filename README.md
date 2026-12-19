
# OceanPedia / OceanBird

Platform berita & data pasar (fokus saham AS & forex, plus komoditas dan crypto; saham IDX dinonaktifkan sementara) — website dan app dalam satu basis kode web.

| Lapisan | Teknologi |
|---|---|
| Frontend | **Next.js 15** (App Router, React 19, TypeScript strict) |
| Mobile | **Flutter** (`mobile/`) — UI mode app, API yang sama |
| Backend | **Go 1.24** (`net/http`, `database/sql` + pgx) — REST `/v1` |
| Database | **PostgreSQL 16** |
| Data pasar | Twelve Data (hanya dipanggil dari server) |

## Satu URL, dua tampilan

`web/src/middleware.ts` mendeteksi perangkat (Client Hint `Sec-CH-UA-Mobile`, lalu User-Agent):

- **Desktop / tablet lebar → UI website** (header, rail iklan 160×600, grafik ala TradingView).
- **Ponsel → UI app** (header ringkas, bottom navigation, slider).
- **Jendela sempit (&lt; ~900px)** juga memakai UI app (cookie sesi viewport), agar artboard website tidak di-zoom sampai sulit dibaca; di atas ~1024px cookie itu dibersihkan dan UI website kembali.

URL, SEO, dan data tetap sama; akun, watchlist, dan langganan otomatis sinkron karena satu API.
Paksa tampilan untuk uji: tambahkan `?layout=web` atau `?layout=app` (tersimpan di cookie, mengalahkan deteksi viewport).

## Struktur

```
api/                 Backend Go
  cmd/api/           entrypoint (serve | migrate)
  internal/api/      handler REST v1
  internal/store/    model + implementasi PostgreSQL
  internal/market/   Twelve Data + cache + data contoh
  internal/auth/     PBKDF2 (OWASP) + JWT HS256
  internal/httpx/    RFC 9457 problem+json, middleware keamanan
  migrations/        migrasi SQL (ditanam ke biner)
  openapi.yaml       kontrak API (OpenAPI 3.1)
web/                 Frontend Next.js
mobile/              Aplikasi Flutter (mode app native)
db/seed/             data contoh development
.github/workflows/   CI: lint, test, integration test, build, smoke test desktop/mobile
```

## Menjalankan

```bash
cp .env.example .env            # isi API_JWT_SECRET (≥32 karakter) dan TWELVEDATA_API_KEY bila ada
docker compose up --build       # db + api + web
docker compose --profile seed run --rm seed   # data contoh
```

Buka http://localhost:3000 (desktop) — atau dari ponsel/DevTools mode perangkat untuk UI app.
API: http://localhost:8080/v1/home · spesifikasi: `api/openapi.yaml`.

Aplikasi Flutter (API default produksi):

```bash
cd mobile && flutter pub get && flutter run
# override API: flutter run --dart-define=API_BASE_URL=http://localhost:8080
```

Tanpa Docker: `make api-run` (butuh PostgreSQL & `DATABASE_URL`) dan `make web-dev`.
Pertama kali, jalankan `cd api && go mod tidy` lalu commit `go.sum`, dan `cd web && npm install` lalu commit `package-lock.json`.

### Render atau server sendiri

Web + API + berita otomatis dalam satu layanan atau satu server: lihat [`deploy/render/PANDUAN.md`](deploy/render/PANDUAN.md) (Render, satu layanan) atau `deploy/vps` (VPS sendiri).
Konfigurasi Vercel (`api/vercel.json`, `api/api/index.go`) tetap ada.

## Standar yang diterapkan

- **API**: REST berversi (`/v1`), error RFC 9457, waktu ISO 8601 UTC, uang dalam satuan terkecil + ISO 4217, negara ISO 3166-1, paginasi keyset, `Cache-Control` per endpoint, kontrak OpenAPI 3.1.
- **Keamanan (OWASP)**: kata sandi PBKDF2-HMAC-SHA256 600.000 iterasi, aturan NIST SP 800-63B, refresh token sekali pakai (rotasi) & disimpan sebagai hash, token web di cookie `httpOnly`, rate limit, CORS allowlist, security headers (HSTS, CSP API, X-Frame-Options), body dibatasi 1 MiB, secret hanya lewat environment.
- **Konfigurasi**: 12-factor; log JSON terstruktur dengan `X-Request-ID`; `/healthz` & `/readyz`; graceful shutdown.
- **Web**: aksesibilitas WCAG 2.1 AA (skip link, label, kontras, `prefers-reduced-motion`), SEO (metadata, Open Graph, JSON-LD `NewsArticle`, sitemap, robots), Core Web Vitals (server components, `next/image`, font `display: swap`).
- **Data pribadi**: mengikuti UU No. 27/2022 (PDP) — lihat halaman Legal.
- **Kode**: gofmt/vet, TypeScript strict, ESLint, Conventional Commits.

## Status fitur

Ringkasan fitur yang **sudah terintegrasi** (frontend ↔ API ↔ database) dan yang **belum**. Perbarui tabel ini setiap kali menambah atau menyelesaikan fitur.

Keterangan: ✅ berfungsi penuh · ⚠️ berfungsi sebagian / butuh tindakan · ⏸️ dinonaktifkan sementara · ❌ belum dibuat

Produksi: web `https://jalaexplorer.tech` · API `https://api.jalaexplorer.tech` · CDN gambar `https://cdn.jalaexplorer.tech/media/{id}` · DB Supabase (schema `app`). Domain lama `oceanpedia-web.vercel.app` dan `www.jalaexplorer.tech` dialihkan 301 ke `jalaexplorer.tech`; `oceanpedia-api.vercel.app` tetap melayani aplikasi versi lama. Peta situs: `/sitemap.xml` dan `/news-sitemap.xml` (Google News).

### Layanan eksternal

| Layanan | Kegunaan | Variabel env (server saja) | Status | Catatan |
|---|---|---|---|---|
| Supabase PostgreSQL | Database utama | `DATABASE_URL` | ✅ | Migrasi `api/migrations` (produksi: sampai `0027`). RLS di semua tabel + policy `api_all` hanya untuk role `oceanpedia_api` (tanpa DDL); `anon`/`authenticated`/PUBLIC tanpa akses ke schema `app`; `audit_log` append-only & `schema_migrations` hanya-baca bagi API; timeout query 30 dtk, transaksi menggantung 60 dtk, kunci 10 dtk (migrasi `0027`) |
| Twelve Data (+ Binance untuk crypto) | Harga, candle | `TWELVEDATA_API_KEY` | ✅ | Docs: [twelvedata.com/docs](https://twelvedata.com/docs). Dipakai: `/quote` (batch multi-simbol), `/time_series`. Kripto real-time lewat Binance. Instrumen: saham AS, forex, emas/perak, Brent (`XBR/USD`), WTI, nikel (`NI1`). Paket Basic: 8 kredit/menit, 800/hari; cache DB + batch menghemat kuota. IDX di-skip (`TWELVEDATA_SKIP`). Migrasi `0023` menambah komoditas ticker |
| Google Gemini | Aurora AI (analisis berita/market, percakapan, analisis gambar chart) | `GEMINI_API_KEY`, `GEMINI_MODELS` | ✅ | Khusus pelanggan Plus & staf |
| Bird | OTP email, email transaksional & newsletter | `BIRD_API_KEY`, `BIRD_EMAIL_KEY`, `BIRD_API_URL`, `OTP_EMAIL_FROM` | ⚠️ | Domain `mail.psi.id` belum terverifikasi (DKIM & return-path) → email bisa gagal/masuk spam |
| Midtrans Snap | Pembayaran langganan (QRIS, GoPay, VA) | `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_PRODUCTION` | ⚠️ | Kode siap, tetapi Server Key ditolak (401) → perlu buat ulang di dashboard Midtrans |
| DOKU Checkout | Pembayaran langganan alternatif (VA, QRIS, e-wallet, kartu) | `DOKU_CLIENT_ID`, `DOKU_SECRET_KEY`, `DOKU_ENV` (`sandbox`/`production`) | ⚠️ | Mode sandbox; atur Notification URL di dasbor DOKU ke `{API_PUBLIC_URL}/v1/billing/doku/notify` |
| Vercel | Hosting web (Next.js) & API (Go) | — | ✅ | Deploy otomatis dari `main` |
| Migrasi database via Vercel | Migrasi otomatis saat API start + tombol "Jalankan migrasi" di `/admin/pengaturan` | `MIGRATION_DATABASE_URL`, `MIGRATION_SCHEMA` | ⚠️ | Role API `oceanpedia_api` tidak boleh DDL → migrasi `0021`–`0026` sempat tertunda. Isi `MIGRATION_DATABASE_URL` (role `postgres` lewat pooler) di proyek `oceanpedia-api`, redeploy, lalu klik **Jalankan migrasi**. Status: `GET /v1/admin/migrations`, jalankan: `POST /v1/admin/migrations/run` (izin `rbac.manage`) |

### Fitur pembaca (web & app)

| Nama fitur | Halaman | API | Tabel database | Status | Catatan |
|---|---|---|---|---|---|
| Beranda, berita terbaru & terpopuler | `/` | `GET /v1/home`, `/v1/articles` | `articles`, `categories`, `authors` | ✅ | Desktop = UI web, ponsel = UI app. Bagian "Sekilas per kategori" & "Polling pembaca" dihapus |
| Detail berita, reaksi, komentar, **balas komentar**, laporkan komentar | `/berita/[slug]` | `/v1/articles/{slug}…` (`parent_id` untuk balasan), `/v1/comments/{id}/report` | `articles`, `reactions`, `comments`, `comment_reports` | ✅ | Balasan satu tingkat + notifikasi "membalas komentarmu" (juga saat balasan disetujui moderator); komentar akun baru melalui moderasi. Ukuran huruf artikel (Aa) tersimpan di akun |
| Kategori, penulis, topik (+ ikuti) | `/kategori/[slug]`, `/penulis/[slug]`, `/topik/[slug]` | `/v1/categories`, `/v1/authors/{slug}`, `/v1/topics/{slug}`, `/v1/me/categories|authors|topics` | `user_categories`, `user_authors`, `user_topics`, `tags` | ✅ | Paginasi kursor |
| Profil penulis (publik & edit sendiri) | `/penulis/[slug]`, kartu "Profil penulis" di `/admin/pengaturan`, Flutter `/penulis/:slug` | `GET /v1/authors/{slug}`, `GET/PUT /v1/admin/author-profile` (izin `content.write`/`content.publish`) | `authors`, `articles`, `audit_log` | ✅ | Nama penulis di artikel (web, app, Flutter) menaut ke profil penulisnya sendiri; penulis mengubah nama tampilan, jabatan, bio, foto (URL https). Slug tetap agar tautan lama tidak putus |
| Bagikan + pratinjau media sosial | semua halaman konten | `/api/og` | — | ✅ | URL mengikuti domain aktif; gambar sampul atau kartu 1200×630 otomatis |
| Market, detail instrumen, grafik, screener | `/market`, `/market/[symbol]`, `/screener` | `/v1/market/instruments`, `/quotes`, `/candles` | `instruments`, `market_cache` | ✅ | Saham AS, forex, emas, crypto. Contoh desain bertema IDX otomatis diganti instrumen aktif |
| Alat trading grafik (web) | `/market/[symbol]` | — | localStorage (`ob.chart.v1.*`) | ✅ | Kripto/emas/valas IDR (Lightweight Charts): crosshair, garis tren, garis horizontal, Fibonacci, kanal paralel, kuas, teks, pola XABCD, ukur, zoom, magnet, kunci/sembunyikan/hapus gambar, jenis grafik, indikator, template, replay, urungkan/ulangi, simpan & muat layout, pengaturan, layar penuh, ambil gambar. Saham AS & forex (widget TradingView): toolbar asli widget. Alert → `/alert?symbol=` |
| Watchlist | `/watchlist` | `/v1/me/watchlist` | `watchlists`, `watchlist_items` | ✅ | |
| Price alert + notifikasi | `/alert`, `/notifikasi` | `/v1/me/alerts`, `/v1/me/notifications` | `price_alerts`, `notifications` | ✅ | Batas alert mengikuti paket; jam tenang menahan email |
| Kalender ekonomi + pengingat | `/kalender` | `/v1/events`, `/v1/me/reminders` | `economic_events`, `event_reminders` | ✅ | Sumber live: **XOOMAR** `GET /api/markets/calendar` (gratis, rilis makro AS; [docs](https://xoomar.com/markets/api/calendar)); sync on-demand di `/v1/events` (TTL 15 menit). Kunci opsional `XOOMAR_API_KEY`; `XOOMAR_CALENDAR=off` → cadangan TradingView (feed publik / Data API). Filter `china`/`indonesia` tidak menambah event non-US dari Xoomar. Atribusi republish: “Data: XOOMAR”. Migrasi `0021`–`0022` |
| **Berita otomatis Oceanpedia Internasional** (min. 2 berita/jam, kategori berbeda) | `/berita/[slug]`, penulis `/penulis/oceanpedia-internasional` (`/penulis/aurora-ai` dialihkan 301), kartu di `/admin/pengaturan` | `POST /v1/internal/newsbot/run` (Supabase pg_cron tiap 5 menit, header `X-Newsbot-Key`), `GET/PUT /v1/admin/newsbot`, `POST /v1/admin/newsbot/run`, `GET /v1/admin/newsbot/feeds` | `articles.ai_generated`, `articles.sources`, `newsbot_items`, `newsbot_runs`, `app_settings.newsbot` | ✅ | Sumber: feed RSS resmi (Federal Reserve, ECB, ANTARA, CNBC Indonesia, CNBC, MarketWatch, FXStreet, CoinDesk, Cointelegraph, Decrypt, OilPrice, BBC). Tulis ulang orisinal (Gemini, `NEWSBOT_MODELS`), lalu cek: angka wajib ada di sumber, tak boleh salin rangkaian 8 kata, pemeriksa fakta AI kedua (`NEWSBOT_CHECK_MODELS`). Gagal cek = tidak terbit. Tautan sumber di akhir artikel; penulis tampil sebagai Oceanpedia Internasional (slug `oceanpedia-internasional`). Foto sampul: bank foto Gemini 2.5 Flash Image (10 per kategori, dibuat satu per jalan, `app_settings.newsbot_photos`, `NEWSBOT_IMAGE_MODEL`, matikan dengan `NEWSBOT_PHOTOS=off`). Migrasi `0035` |
| Pencarian | `/cari` | `/v1/search` | `articles`, `instruments`, `authors`, `tags` | ✅ | |
| Artikel tersimpan | `/tersimpan` | `/v1/me/bookmarks` | `bookmarks` | ✅ | |
| Ocean Short (video): suka, simpan, bagikan, komentar & balasan; geser atas/bawah ala Reels; bagian Short di beranda (kartu & story) dari dashboard | `/short`, `/` | `/v1/shorts…` | `shorts`, `short_likes`, `short_saves`, `short_comments` | ✅ | Video otomatis hanya saat Wi-Fi (tidak di data seluler / hemat data). Keterangan >150 karakter dilipat dengan "… selengkapnya" / "sembunyikan" (gaya TikTok). Belum ada konten video di produksi |
| Live blog | `/live` | `/v1/live` | `live_blogs`, `live_posts` | ✅ | |
| Newsletter (berlangganan/berhenti) | `/newsletter` | `/v1/newsletter/*` | `newsletter_subscribers`, `newsletter_issues` | ⚠️ | Pengiriman bergantung domain email Bird |
| Daftar, masuk, OTP, lupa sandi, sesi perangkat | `/daftar`, `/masuk`, `/masuk/verifikasi`, `/lupa-sandi`, `/lupa-sandi/kode`, `/verifikasi` | `/v1/auth/*`, `/v1/me/sessions` | `users`, `auth_codes`, `refresh_tokens` | ✅ | Token di cookie `httpOnly`. `/masuk`, `/daftar`, `/admin/masuk`: halaman terbelah tanpa header/footer (ponsel: hanya formulir). Kata sandi benar → kode OTP email di halaman terpisah (`API_LOGIN_OTP=true`); "percayai perangkat 30 hari" melewati OTP. Lupa sandi: email → halaman kode + sandi baru |
| Verifikasi 2 langkah (email atau aplikasi autentikator) | `/pengaturan` | `PATCH /v1/me` (`two_factor`), `/v1/me/2fa`, `/v1/me/2fa/totp/{setup,enable,disable}` | `users.preferences` (rahasia TOTP terenkripsi) | ✅ | QR dibuat di perangkat; opsional untuk pembaca, wajib untuk staf |
| Profil & foto profil | `/akun` | `/v1/me`, `/v1/me/avatar` | `users`, `media` | ✅ | Kartu "Kenali minat pasarmu" hilang otomatis saat kelengkapan 100% |
| Pengaturan: tema, ukuran huruf artikel, kurangi animasi, video otomatis (Wi-Fi), notifikasi (breaking, price alert, topik, balasan komentar, rilis berdampak tinggi, jam tenang), ringkasan pagi, bahasa, zona waktu, format angka | `/pengaturan`, `/akun` | `PATCH /v1/me` | `users.preferences`, `newsletter_subscribers`, `economic_events.high_notified_at` | ✅ | Diterapkan di server lewat cookie `ob_prefs`: Bahasa Inggris (beta, antarmuka), zona WIB/WITA/WIT, format 1.234,56 / 1,234.56 / 1 234,56 |
| **Jurnal Trading** | `/jurnal` (menu di profil; tampilan ala dompet: saldo besar, modal awal lewat popup bawah (nominal, pilihan cepat, mata uang IDR/USD/USC/USDT/EUR/SGD — USC akun sen: 100 USC = 1 USD), aksi bulat, kartu aset teratas dengan grafik harga 30 hari, daftar transaksi yang bisa dibuka, navigasi bawah mengambang) | `GET/POST /v1/me/journal`, `PUT/DELETE /v1/me/journal/{id}` | `trading_journal` | ✅ | Semua jenis akun. P/L = selisih × lot × ukuran kontrak × kurs − biaya (forex 100.000, emas 100 oz/lot, saham AS per lembar); P/L dihitung dalam mata uang kuotasi lalu dikonversi ke mata uang akun pada kurs saat posisi ditutup (atau kurs tetap broker, mis. Rp10.000/USD) dan kursnya disimpan; ringkasan total dalam IDR & USD dengan kurs pasar kini; R dari stop loss, potensi TP/SL, P/L belum terealisasi, win rate, profit factor, kurva ekuitas, ekspor CSV |
| Aurora AI (asisten) | `/ai` + tombol melayang | `/v1/ai/chat`, `/v1/ai/chart`, `/v1/ai/ask` | — | ✅ | Plus. Kirim tautan berita yang diminta & chart candlestick sesuai timeframe/rentang |
| Analisis Aurora AI di artikel & market | `/berita/[slug]`, `/market/[symbol]` | `/v1/articles/{slug}/ai`, `/v1/market/instruments/{symbol}/ai` | `articles` (cache analisis) | ✅ | Plus |
| Langganan Plus & checkout | `/plus`, `/plus/checkout` … | `/v1/plans`, `/v1/billing/*` | `subscription_plans`, `subscriptions`, `invoices`, `payments` | ⚠️ | Menunggu Midtrans Server Key yang valid |
| Verifikasi Student | `/plus` | `/v1/me/student` | `student_verifications` | ✅ | Ditinjau admin |
| Pasang iklan (formulir & media kit) | `/iklan` | `POST /v1/ads/inquiries` | `ad_inquiries` | ✅ | |
| Privasi & data (UU PDP): unduh data & hapus akun mandiri | `/akun/data` | `GET /v1/me/export`, `POST /v1/me/delete`, `POST /v1/me/privacy-requests` | `privacy_requests` + semua tabel milik pengguna | ✅ | Unduhan JSON langsung; hapus akun dengan konfirmasi HAPUS + kata sandi (akun staf lewat admin) |
| Pusat bantuan, tentang, legal | `/bantuan`, `/tentang`, `/legal` | — | — | ✅ | Kontak WhatsApp CS dari desain |

### Fitur admin & redaksi (`/admin`)

| Nama fitur | Halaman | Tabel database | Status | Catatan |
|---|---|---|---|---|
| Masuk staf + 2 langkah, lupa sandi, sesi | `/admin/masuk…` | `users`, `auth_codes` | ✅ | |
| Dashboard & feed aktivitas | `/admin`, `/admin/aktivitas` | `audit_log` | ✅ | |
| Tulis/edit/terbitkan artikel, versi, penugasan editor | `/admin/tulis`, `/admin/konten`, `/admin/versi` | `articles`, `article_versions`, `article_tags`, `article_instruments` | ✅ | Ekspor CSV, jadwal terbit |
| Kategori & tag | `/admin/kategori` | `categories`, `category_redirects`, `tags` | ✅ | |
| Moderasi komentar & kata terlarang | `/admin/komentar` | `comments`, `comment_reports`, `moderation_words`, `user_warnings` | ✅ | |
| Live blog | `/admin/live` | `live_blogs`, `live_posts` | ✅ | |
| Newsletter | `/admin/newsletter` | `newsletter_issues`, `newsletter_subscribers` | ⚠️ | Pengiriman bergantung domain email Bird |
| Media | `/admin/media` | `media` | ✅ | |
| Pasar & simbol | `/admin/pasar`, `/admin/simbol` | `instruments`, `market_usage` | ✅ | |
| Iklan & permintaan iklan | `/admin/iklan` | `ad_slots`, `ad_campaigns`, `ad_inquiries` | ✅ | |
| Pengguna, role & izin, undangan staf | `/admin/pengguna`, `/admin/role` | `users`, `roles`, `permissions`, `role_permissions`, `staff_invitations`, `staff_desks` | ✅ | Tab "Permintaan" untuk Student & data pribadi |
| Laporan, kondisi sistem, pengaturan | `/admin/laporan`, `/admin/kondisi`, `/admin/pengaturan` | `app_settings` | ✅ | |
| Ocean Short (kelola video) | `/admin/live?tab=short` | `shorts`, Vercel Blob `oceanpedia-short-video` | ✅ | Unggah video langsung dari peramban ke Vercel Blob (MP4, MOV, WebM, M4V, 3GP, MKV, AVI, OGV, MPEG; maks. 500 MB; dicek dulu bisa diputar browser; progres unggah; durasi terisi otomatis), atau tautan YouTube/Shorts, TikTok, Instagram Reels, Vimeo, Facebook, Google Drive, Dailymotion (diputar lewat pemutar resmi platform) lewat token sekali pakai `/api/admin/shorts/upload` (hanya staf; `BLOB_READ_WRITE_TOKEN` hanya di server) — atau tempel URL https |

### Belum dibuat / belum lengkap

| Nama fitur | Status | Yang dibutuhkan | Prioritas |
|---|---|---|---|
| Pembayaran Midtrans | ⚠️ Kode siap | Buat ulang Server Key, simpan di Vercel (`oceanpedia-api`) | Tinggi |
| Domain email `mail.psi.id` | ⚠️ Menunggu DNS | TXT DKIM `bird-214-1026._domainkey.mail` & CNAME `send.mail → eu1.bounce.bird.com` | Tinggi |
| Data saham IDX, IHSG, LQ45 | ⏸️ Dinonaktifkan | Instrumen nonaktif di database; aktifkan lagi setelah ada sumber data IDX (paket Twelve Data lebih tinggi / penyedia lain) | Rendah |
| Lebih banyak simbol saham AS & forex | ⚠️ | Paket Twelve Data lebih tinggi (Basic: 8 kredit/menit, 800/hari) | Sedang |
| Bahasa Inggris penuh | ⚠️ Beta | Antarmuka utama sudah berbahasa Inggris; isi berita, toast, dan sebagian teks dinamis masih Bahasa Indonesia | Rendah |
| Notifikasi WhatsApp | ❌ | Integrasi WhatsApp (Bird) + nomor WhatsApp Business terverifikasi | Rendah |
| Harga live di peramban mengikuti format angka | ⚠️ | Pembaruan harga real-time di grafik masih memakai format 1.234,56 | Rendah |
| Akun media sosial resmi | ❌ | Ikon sosial disembunyikan sampai akun resmi tersedia | Rendah |
| Aplikasi Flutter (`mobile/`) | ⚠️ | Tab (Beranda, Market, Cari, Watchlist, Akun), Beranda & Market sudah mengikuti mode app web; layar lain (Detail Market, Akun, dll.) masih perlu diselaraskan. Belum diuji di CI (tidak ada job Flutter) | Sedang |
| Konten awal (artikel, Ocean Short) | ⚠️ | Isi lewat dashboard admin | Sedang |

---
PT Nusantara Entertainment Asia · Menara Cakrawala Lt. 12 Unit A05, Jakarta Pusat · corpcom@jalaexplorer.com
