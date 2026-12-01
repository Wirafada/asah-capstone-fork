FROM node:26-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace @fullstack/web --include-workspace-root

COPY apps/web/index.html apps/web/tsconfig.json apps/web/vite.config.ts ./apps/web/
COPY apps/web/src ./apps/web/src

ARG VITE_API_BASE_URL
ARG VITE_ADMIN_HOST

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL} \
    VITE_ADMIN_HOST=${VITE_ADMIN_HOST} \
    NODE_OPTIONS=--max-old-space-size=1024

RUN npm run build --workspace @fullstack/web

FROM caddy:2-alpine AS runner

COPY deploy/caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/apps/web/dist /srv/web

EXPOSE 80 443 443/udp

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:2019/metrics || exit 1
