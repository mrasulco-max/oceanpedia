# syntax=docker/dockerfile:1.7
# Satu kontainer untuk Render (paket Free): API Go + web Next.js + Caddy sebagai router host.
# Satu layanan = jatah 750 jam/bulan Render cukup untuk menyala sebulan penuh.
# Build dari akar repo:  docker build -f deploy/render/Dockerfile .

FROM golang:1.24-alpine AS api
WORKDIR /src
COPY api/go.mod api/go.sum* ./
RUN go mod download || true
COPY api/ .
RUN go mod tidy && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api

FROM node:22-alpine AS webdeps
WORKDIR /app
COPY web/package.json web/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM node:22-alpine AS web
WORKDIR /app
COPY --from=webdeps /app/node_modules ./node_modules
COPY web/ .
# Render meneruskan env layanan sebagai build arg bila dideklarasikan di sini.
ARG NEXT_PUBLIC_SITE_URL=https://jalaexplorer.tech
ARG NEXT_PUBLIC_ADSENSE_CLIENT
ARG NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY
ARG NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_PUBLIC_ADSENSE_CLIENT=$NEXT_PUBLIC_ADSENSE_CLIENT \
    NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY=$NEXT_PUBLIC_ADSENSE_SLOT_DISPLAY \
    NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE=$NEXT_PUBLIC_ADSENSE_SLOT_ARTICLE
RUN npm run build

FROM caddy:2-alpine AS caddy

FROM node:22-alpine
RUN apk add --no-cache bash tini ca-certificates tzdata
WORKDIR /app
COPY --from=web --chown=node:node /app/public ./public
COPY --from=web --chown=node:node /app/.next/standalone ./
COPY --from=web --chown=node:node /app/.next/static ./.next/static
COPY --from=api /out/api /usr/local/bin/oceanpedia-api
COPY --from=caddy /usr/bin/caddy /usr/local/bin/caddy
COPY deploy/render/Caddyfile /etc/caddy/Caddyfile
COPY deploy/render/start.sh /usr/local/bin/start.sh
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=256 \
    XDG_DATA_HOME=/tmp/caddy-data \
    XDG_CONFIG_HOME=/tmp/caddy-config
USER node
EXPOSE 10000
ENTRYPOINT ["/sbin/tini", "--", "bash", "/usr/local/bin/start.sh"]
