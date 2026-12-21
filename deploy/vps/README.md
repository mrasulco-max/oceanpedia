# OceanPedia di VPS sendiri (Docker + Caddy)

Cadangan bila suatu saat pindah ke VPS mana pun (Ubuntu + Docker). Jalur utama saat ini: Render, lihat `../render/PANDUAN.md`.

1. Pasang Docker, buka port 80 dan 443 di firewall server dan penyedia.
2. `git clone` repo, lalu `cd deploy/vps && cp .env.example .env` dan isi nilainya.
3. `docker compose up -d --build`.
4. Arahkan record A `@`, `www`, `api`, `cdn` ke IP server. Caddy membuat sertifikat HTTPS otomatis.
5. Pembaruan: `./update.sh`.
