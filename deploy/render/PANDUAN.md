# Panduan: OceanPedia di Render (paket gratis)

Web (Next.js), API (Go), dan berita otomatis dijalankan sebagai **satu layanan** Render. Database tetap di Supabase, jadi tidak ada data yang dipindah. Konfigurasi Vercel tidak diubah, jadi kembali ke Vercel tetap bisa.

Berkas yang dipakai:

| Berkas | Fungsi |
|---|---|
| `render.yaml` (akar repo) | Blueprint: satu layanan Docker Free di Singapura, domain, daftar variabel |
| `deploy/render/Dockerfile` | Membangun API + web + Caddy dalam satu image |
| `deploy/render/Caddyfile` | Membagi permintaan: `api.` & `cdn.` → API, domain lain → web |
| `deploy/render/start.sh` | Menyalakan ketiga proses di dalam kontainer |

---

## 0. Batas paket gratis Render yang perlu diketahui (dicek 19 Des 2026)

| Batas | Dampak ke OceanPedia |
|---|---|
| **750 jam per bulan**, dipakai bersama semua layanan Free di workspace | Karena itu web dan API digabung jadi **satu** layanan: menyala sebulan penuh = ±744 jam, masih cukup. Jangan buat layanan Free kedua, karena jamnya bisa habis dan **semua** layanan Free berhenti sampai bulan berikutnya. |
| **Tidur setelah 15 menit tanpa pengunjung**, bangun ±1 menit | Pengunjung pertama setelah sepi melihat halaman loading Render sekitar 1 menit. Berita otomatis hanya berjalan saat layanan menyala. |
| **Bandwidth keluar 5 GB per bulan** (paket Hobby) | **Risiko terbesar.** 346 dari 352 foto sampul berita disajikan lewat `cdn.jalaexplorer.tech` dari server ini. Bila 5 GB habis dan tidak ada metode pembayaran, Render **menangguhkan semua layanan Free**. Dengan metode pembayaran, kelebihan ditagih $0,15/GB. |
| **500 menit build per bulan** | Satu build ±6–10 menit. Blueprint hanya membangun ulang bila kode `api/`, `web/`, atau `deploy/render/` berubah. Bila habis tanpa metode pembayaran, deploy baru berhenti, tapi situs tetap jalan. |
| **2 domain kustom** | Dipakai untuk `jalaexplorer.tech` dan `*.jalaexplorer.tech` (wildcard, mencakup `www`, `api`, `cdn`). |
| RAM 512 MB, tanpa disk permanen, bisa di-restart Render kapan saja | Tidak masalah: semua data di Supabase. |

Render tidak menyebut kartu wajib untuk paket gratis; kartu hanya diperlukan bila ingin melewati jatah di atas (Render menarik $1 sebagai cek lalu mengembalikannya).

Sumber: [Deploy for Free](https://render.com/docs/free), [Pricing](https://render.com/pricing), [Custom domains](https://render.com/docs/custom-domains).

---

## 1. Buat akun Render (langkah Anda)

1. Buka https://dashboard.render.com/register dan pilih **GitHub** untuk mendaftar.
2. Saat diminta, izinkan aplikasi Render di GitHub membaca repo **mrasulco-max/oceanpedia** (cukup repo ini saja).

## 2. Buat layanan dari Blueprint

1. Di dashboard Render: **New → Blueprint**.
2. Pilih repo `mrasulco-max/oceanpedia`, branch `main`. Render membaca `render.yaml` dan menampilkan satu layanan: **oceanpedia** (Docker, Free, Singapore).
3. Render meminta nilai untuk variabel bertanda rahasia. Isi dari tabel di langkah 3.
4. Klik **Apply** / **Deploy Blueprint**. Build pertama butuh sekitar 10–15 menit.

## 3. Dari mana nilai variabel rahasia

| Variabel | Ambil dari |
|---|---|
| `DATABASE_URL` | Supabase → project **oceanpedia** → tombol **Connect** → string koneksi yang dipakai API (role `oceanpedia_api`). Sama dengan nilai di Vercel. |
| `API_JWT_SECRET` | Nilai yang sama dengan di Vercel. Vercel tidak bisa menampilkan nilai "sensitive" lagi, jadi pakai catatan Anda. Bila tidak ada, buat baru (mis. `openssl rand -hex 32`); akibatnya semua pengguna perlu masuk ulang sekali. |
| `GEMINI_API_KEY` | Google AI Studio → API keys |
| `TWELVEDATA_API_KEY` | Dashboard Twelve Data |
| `MIDTRANS_SERVER_KEY` | Dashboard Midtrans → Settings → Access Keys (production) |
| `BIRD_API_KEY`, `BIRD_EMAIL_KEY` | Dashboard Bird → API keys |
| `OTP_EMAIL_FROM` | Pengirim email OTP, sama dengan di Vercel |
| `XOOMAR_API_KEY` | Dashboard Xoomar (kalender ekonomi) |
| `BLOB_READ_WRITE_TOKEN` | Vercel → Storage → Blob store (untuk unggah video Short). Selama Vercel dinonaktifkan, unggah video Short bisa ikut tidak jalan. |
| `NEXT_PUBLIC_ADSENSE_*` | Opsional, kosongkan bila belum punya ID AdSense |

Variabel lain (alamat situs, CORS, model Gemini, `NEWSBOT_INTERVAL=5m`) sudah terisi otomatis dari `render.yaml`.

## 4. Uji sebelum memindah domain

Setelah status **Live**, Render memberi alamat seperti `https://oceanpedia-xxxx.onrender.com`. Cek:

- `https://oceanpedia-xxxx.onrender.com/` → halaman OceanPedia tampil
- `https://oceanpedia-xxxx.onrender.com/healthz` → `{"status":"ok"}`
- `https://oceanpedia-xxxx.onrender.com/v1/home` → data JSON dari API
- Tab **Logs**: cari `API berjalan` dan `penjadwal berita otomatis aktif`

Kirim alamat `onrender.com` itu ke saya, nanti saya ikut cek.

## 5. Domain dan DNS

`render.yaml` sudah mendaftarkan `jalaexplorer.tech` dan `*.jalaexplorer.tech`. Di Render buka layanan → **Settings → Custom Domains**; Render menampilkan record DNS yang harus dipasang dan statusnya.

DNS `jalaexplorer.tech` sekarang dikelola **Vercel DNS** (nameserver `ns1.vercel-dns.com` / `ns2.vercel-dns.com`). Perubahan yang dibutuhkan di Vercel → **Domains → jalaexplorer.tech → DNS Records**:

| Nama | Sekarang | Menjadi |
|---|---|---|
| *(apex / @)* | ALIAS ke Vercel | **A** → IP yang ditampilkan Render untuk domain utama |
| `*` | ALIAS ke Vercel | **CNAME** → `oceanpedia-xxxx.onrender.com` |
| `_acme-challenge` | (tidak ada) | **CNAME** → nilai yang ditampilkan Render |
| `_cf-custom-hostname` | (tidak ada) | **CNAME** → nilai yang ditampilkan Render |

**Jangan sentuh** record MX (iCloud, Google), TXT (SPF, Google, OpenAI), CNAME `sig1._domainkey`, dan CAA. CAA sudah mengizinkan Let's Encrypt dan Google Trust Services yang dipakai Render untuk sertifikat. Hapus record AAAA bila ada (Render hanya IPv4).

Langkah DNS ini bisa saya kerjakan untuk Anda setelah layanan di langkah 4 jalan dan Anda setuju. Setelah DNS berubah, sertifikat HTTPS terbit otomatis dalam beberapa menit.

Catatan: `oceanpedia-web.vercel.app` dan `oceanpedia-api.vercel.app` tetap milik Vercel. Aplikasi Flutter lama yang memanggil `oceanpedia-api.vercel.app` baru jalan lagi lewat build baru (default sudah `api.jalaexplorer.tech`).

## 6. Berita otomatis

Bot berita berjalan di dalam API tiap 5 menit selama layanan menyala (`NEWSBOT_INTERVAL`). Saat layanan tidur, bot ikut berhenti.

Penjadwal lama di Supabase (`pg_cron`, job `newsbot-run`, tiap 15 menit) masih memanggil `oceanpedia-api.vercel.app`. Setelah domain pindah, alamatnya bisa diganti ke `https://api.jalaexplorer.tech/v1/internal/newsbot/run`; panggilan itu juga membangunkan layanan tiap 15 menit sehingga berita tetap terbit walau situs sepi. Satu layanan yang menyala terus memakai ±744 jam, masih di bawah 750. Penggantian alamat ini saya lakukan setelah Anda setuju.

## Perawatan

- **Deploy:** otomatis setiap ada commit ke `main` yang mengubah `api/`, `web/`, atau `deploy/render/`. Deploy manual: layanan → **Manual Deploy**.
- **Log:** layanan → **Logs**.
- **Pemakaian:** dashboard → **Billing** menampilkan sisa jam, bandwidth, dan menit build bulan ini.

## Kembali ke Vercel

Proyek Vercel tidak diubah. Untuk kembali: pulihkan record ALIAS apex dan `*` di Vercel DNS (atau hapus record yang ditambahkan di langkah 5), lalu tangguhkan layanan di Render.
