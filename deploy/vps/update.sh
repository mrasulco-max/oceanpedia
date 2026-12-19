#!/usr/bin/env bash
# Tarik kode terbaru dari GitHub lalu bangun ulang & jalankan.
set -euo pipefail
cd "$(dirname "$0")"
git -C ../.. pull --ff-only
docker compose up -d --build
docker image prune -f >/dev/null
docker compose ps
