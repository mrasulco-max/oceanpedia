# Panduan: OceanPedia di Oracle Cloud Always Free

Panduan ini memindahkan web (Next.js), API (Go), dan berita otomatis ke **satu server virtual gratis** di Oracle Cloud. Database tetap di Supabase, jadi tidak ada data yang dipindah. Konfigurasi Vercel tidak diubah, jadi kembali ke Vercel tetap bisa.

Isi folder ini:

| Berkas | Fungsi |
|---|---|
| `docker-compose.yml` | Menjalankan 3 kontainer: `api`, `web`, dan `caddy` (HTTPS otomatis) |
| `Caddyfile` | Domain → layanan: `jalaexplorer.tech` & `www` → web, `api.` & `cdn.` → API |
| `.env.example` | Daftar variabel lingkungan (nama saja, tanpa nilai rahasia) |
| `update.sh` | Tarik kode terbaru dari GitHub lalu bangun ulang |

---

## 0. Yang perlu diketahui soal paket gratis Oracle (dicek 19 Des 2026)

- **Jatah server ARM sekarang 2 OCPU + 12 GB RAM** (sejak 15 Juni 2026; dulu 4 OCPU + 24 GB). Cukup untuk OceanPedia. Jangan buat server melebihi 2 OCPU / 12 GB total, karena kelebihannya bisa dimatikan lalu dihapus setelah masa trial 30 hari.
- **Wilayah utama (home region) dipilih saat daftar dan tidak bisa diganti.** Server gratis hanya boleh dibuat di wilayah itu. Pilih **Singapore (ap-singapore-1)**, karena database Supabase OceanPedia juga di Singapura, jadi akses database paling cepat.
- **Kartu kredit/debit dan nomor HP diminta saat daftar** untuk verifikasi. Oracle menyatakan kartu tidak ditagih kecuali akun di-upgrade.
- **Server yang menganggur bisa diambil kembali.** Oracle menganggap server menganggur bila selama 7 hari CPU (persentil ke-95), jaringan, dan memori semuanya di bawah 20%. Situs yang sepi pengunjung bisa terkena. Banyak pengguna menghindarinya dengan meng-upgrade akun ke *Pay As You Go*: sumber daya Always Free tetap gratis, dan tagihan hanya muncul bila memakai melebihi jatah gratis. Keputusan upgrade ada di tangan Anda.
- **"Out of host capacity"** artinya server ARM gratis sedang habis di wilayah itu. Coba lagi beberapa jam kemudian, atau pilih *availability domain* lain.
- Lalu lintas keluar gratis 10 TB per bulan.

Sumber: [Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm), [Free Tier](https://docs.oracle.com/iaas/Content/FreeTier/freetier.htm).

---

## 1. Buat akun Oracle Cloud (langkah Anda)

1. Buka https://www.oracle.com/cloud/free/ lalu pilih **Start for free**.
2. Isi data, pilih **Home Region: Singapore**, verifikasi email, nomor HP, dan kartu.
3. Tunggu sampai akun aktif (biasanya beberapa menit, kadang sampai sehari).

## 2. Buat server (VM)

1. Di konsol Oracle: **Menu → Compute → Instances → Create instance**.
2. **Name:** `oceanpedia`.
3. **Image:** klik *Change image* → **Canonical Ubuntu 24.04** (pilih versi *aarch64*).
4. **Shape:** *Change shape* → **Ampere** → `VM.Standard.A1.Flex` → **2 OCPU, 12 GB memory**.
5. **Networking:** biarkan membuat VCN baru, pastikan **Assign a public IPv4 address** aktif.
6. **SSH keys:** pilih *Generate a key pair for me* lalu **unduh private key** dan simpan baik-baik (jangan dikirim ke siapa pun, termasuk ke chat).
7. **Boot volume:** 50–100 GB sudah cukup (jatah gratis total 200 GB).
8. Klik **Create**. Setelah status *Running*, catat **Public IP address**.

> Supaya IP tidak berubah bila server di-restart dari konsol: buka instance → *Attached VNICs* → VNIC → *IPv4 Addresses* → ubah ke **Reserved public IP** (gratis selama terpasang).

## 3. Buka port 80 dan 443 di Oracle

1. Buka instance → klik nama **Subnet** → **Security Lists** → *Default Security List*.
2. **Add Ingress Rules** dua kali:
   - Source CIDR `0.0.0.0/0`, IP Protocol **TCP**, Destination Port **80**
   - Source CIDR `0.0.0.0/0`, IP Protocol **TCP**, Destination Port **443**
3. (Opsional untuk HTTP/3) Tambah satu lagi: protokol **UDP**, port **443**.

## 4. Masuk ke server lewat SSH

Dari komputer Anda (Terminal di Mac/Linux, atau PowerShell di Windows):

```bash
chmod 600 ~/Downloads/ssh-key-*.key
ssh -i ~/Downloads/ssh-key-*.key ubuntu@IP_PUBLIK_SERVER
```

## 5. Siapkan server (sekali saja)

Jalankan di server:

```bash
# Pembaruan sistem
sudo apt update && sudo apt -y upgrade

# Firewall bawaan image Ubuntu di Oracle memblokir 80/443: buka keduanya
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p udp --dport 443 -j ACCEPT
sudo apt -y install iptables-persistent
sudo netfilter-persistent save

# Swap 4 GB (membantu saat build Next.js)
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit
```

Lalu SSH masuk lagi (supaya grup `docker` berlaku) dan cek: `docker compose version`.

## 6. Ambil kode

Repo GitHub OceanPedia privat, jadi server perlu izin baca:

1. Di GitHub: **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Repository access: hanya `mrasulco-max/oceanpedia`. Permissions: **Contents: Read-only**. Masa berlaku sesuai keinginan.
3. Di server:

```bash
git clone https://github.com/mrasulco-max/oceanpedia.git
# Username: nama akun GitHub Anda. Password: tempel token tadi.
cd oceanpedia/deploy/oracle
```

Agar `update.sh` tidak menanyakan token terus: `git config --global credential.helper store` (token tersimpan di server).

## 7. Isi variabel lingkungan

```bash
cp .env.example .env
nano .env
```

Isi setiap baris kosong. Dari mana nilainya:

| Variabel | Ambil dari |
|---|---|
| `DATABASE_URL` | Supabase → project **oceanpedia** → tombol **Connect** → string koneksi yang dipakai API (role `oceanpedia_api`). Sama dengan nilai di Vercel. |
| `API_JWT_SECRET` | Nilai yang sama dengan di Vercel. Vercel tidak bisa menampilkan nilai "sensitive" lagi, jadi pakai catatan Anda. Bila tidak ada, buat baru dengan `openssl rand -hex 32`; akibatnya semua pengguna perlu masuk ulang sekali. |
| `GEMINI_API_KEY` | Google AI Studio → API keys |
| `TWELVEDATA_API_KEY` | Dashboard Twelve Data |
| `MIDTRANS_SERVER_KEY` | Dashboard Midtrans → Settings → Access Keys (production) |
| `BIRD_API_KEY`, `BIRD_EMAIL_KEY` | Dashboard Bird → API keys |
| `OTP_EMAIL_FROM` | Pengirim email OTP, sama dengan di Vercel |
| `XOOMAR_API_KEY` | Dashboard Xoomar (kalender ekonomi) |
| `BLOB_READ_WRITE_TOKEN` | Vercel → Storage → Blob store → `.env.local` (untuk unggah video Short; bila Vercel dinonaktifkan, fitur unggah video ini bisa ikut tidak jalan) |
| `NEXT_PUBLIC_ADSENSE_*` | Opsional, ID AdSense bila sudah ada |

Simpan (`Ctrl+O`, `Enter`, `Ctrl+X`). File `.env` tidak pernah masuk Git.

## 8. Jalankan

```bash
docker compose up -d --build
```

Build pertama di server ARM butuh sekitar 5–15 menit. Cek:

```bash
docker compose ps                 # ketiganya harus "running"
docker compose logs -f api        # cari "API berjalan" dan "penjadwal berita otomatis aktif"
docker compose exec web wget -qO- http://api:8080/healthz   # API menjawab dari dalam jaringan Docker
docker compose exec web wget -qO- -S http://localhost:3000/ 2>&1 | head -3   # web menjawab (HTTP 200)
```

Sebelum DNS dipindah, Caddy belum bisa membuat sertifikat HTTPS dan log `caddy` akan berisi pesan gagal ACME. Itu normal; sertifikat terbit otomatis setelah langkah 9.

## 9. Pindahkan DNS (setelah server jalan)

DNS `jalaexplorer.tech` sekarang dikelola **Vercel DNS** (nameserver `ns1.vercel-dns.com` / `ns2.vercel-dns.com`). Saat ini apex dan wildcard `*` diarahkan otomatis ke Vercel (record `ALIAS`).

Tambahkan 4 record **A** di Vercel → **Domains → jalaexplorer.tech → DNS Records** (TTL 60):

| Nama | Tipe | Nilai |
|---|---|---|
| *(kosong / @)* | A | IP publik server |
| `www` | A | IP publik server |
| `api` | A | IP publik server |
| `cdn` | A | IP publik server |

Record khusus `www`, `api`, dan `cdn` mengalahkan wildcard `*`. Untuk apex, record ALIAS bawaan Vercel mungkin perlu dihapus/diganti agar record A berlaku. **Jangan sentuh** record MX, TXT (SPF, Google, OpenAI), CNAME DKIM, dan CAA, karena itu untuk email dan verifikasi. CAA sudah mengizinkan `letsencrypt.org`, jadi Caddy bisa membuat sertifikat.

Langkah ini bisa saya kerjakan untuk Anda setelah Anda setuju dan server sudah jalan.

Setelah DNS berubah (biasanya 1–5 menit), cek:

```bash
docker compose logs caddy | grep -i "certificate obtained"
```

lalu buka https://jalaexplorer.tech dan https://api.jalaexplorer.tech/healthz.

Catatan: `oceanpedia-web.vercel.app` dan `oceanpedia-api.vercel.app` tetap milik Vercel dan tidak ikut pindah. Aplikasi Flutter versi lama yang masih memanggil `oceanpedia-api.vercel.app` baru jalan lagi setelah memakai build baru (default sudah `api.jalaexplorer.tech`).

## 10. Berita otomatis

Penjadwal kini berjalan **di dalam API** (variabel `NEWSBOT_INTERVAL=5m`). Tidak perlu cron terpisah.

Penjadwal lama di Supabase (`pg_cron`, job `newsbot-run`, tiap 15 menit) masih memanggil `oceanpedia-api.vercel.app` dan akan gagal selama Vercel mati. Itu tidak berbahaya. Bila Vercel aktif lagi, keduanya tetap aman berjalan bersamaan karena bot memakai kunci di database dan target per jam. Menonaktifkan job itu bisa dilakukan nanti bila Anda mau.

## Perawatan

```bash
cd ~/oceanpedia/deploy/oracle
./update.sh                     # tarik kode terbaru & bangun ulang
docker compose logs -f web      # lihat log web
docker compose restart api      # restart API saja
docker compose down             # matikan semua
```

Pembaruan keamanan Ubuntu: `sudo apt update && sudo apt -y upgrade` sebulan sekali.

## Kembali ke Vercel

Proyek Vercel tidak diubah. Untuk kembali: hapus 4 record A di langkah 9 (record ALIAS Vercel kembali berlaku), lalu matikan server dengan `docker compose down`.
