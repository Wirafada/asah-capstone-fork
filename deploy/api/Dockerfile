FROM node:26-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/seo/package.json ./packages/seo/

RUN npm ci

COPY packages/seo ./packages/seo
COPY apps/api ./apps/api

RUN npm run build --workspace @fullstack/seo && npm run build --workspace @fullstack/api

FROM node:26-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/seo/package.json ./packages/seo/

RUN npm ci --omit=dev --workspace @fullstack/api --include-workspace-root \
  && npm cache clean --force

COPY --from=build /app/packages/seo/dist ./packages/seo/dist
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY data/sintetis/produk_toko.csv ./data/sintetis/produk_toko.csv

USER node

EXPOSE 3000

CMD ["node", "apps/api/dist/server.js"]
