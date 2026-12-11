FROM node:26-bookworm-slim AS build

WORKDIR /app

ARG VITE_API_BASE_URL=/api/v1
ARG VITE_ADMIN_HOST=
ARG VITE_DEVELOPER_HOST=

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_ADMIN_HOST=${VITE_ADMIN_HOST}
ENV VITE_DEVELOPER_HOST=${VITE_DEVELOPER_HOST}

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY apps/web/package.json ./apps/web/
COPY packages/seo/package.json ./packages/seo/

RUN npm ci --workspace @fullstack/web --include-workspace-root \
  && npm cache clean --force

COPY packages/seo ./packages/seo
COPY apps/web ./apps/web

RUN npm run build --workspace @fullstack/seo && npm run build --workspace @fullstack/web

FROM nginx:1.27-alpine AS runtime

COPY deploy/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html

EXPOSE 80
