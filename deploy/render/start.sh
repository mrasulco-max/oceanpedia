#!/usr/bin/env bash
# Menjalankan API, web, dan Caddy dalam satu kontainer. Bila salah satu berhenti, kontainer
# ikut berhenti agar Render menyalakannya ulang.
set -euo pipefail

API_ADDR=127.0.0.1:8080 oceanpedia-api &
# Next.js: PORT dari Render dipakai Caddy, jadi web mendengarkan di 3000.
PORT=3000 HOSTNAME=127.0.0.1 API_INTERNAL_URL=http://127.0.0.1:8080 node /app/server.js &
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile &

wait -n
code=$?
echo "salah satu proses berhenti (kode $code), kontainer dihentikan" >&2
kill 0 2>/dev/null || true
exit "$code"
