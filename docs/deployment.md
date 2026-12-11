# VPS Deployment Guide (Docker Compose + Caddy)

This guide deploys the monorepo directly on a Linux VPS using Docker Compose—building images on the server with no GitHub Actions or external container registry.

## Architecture

- **Caddy** (`caddy:2-alpine`): Terminates HTTPS (automatic Let's Encrypt certificates) for the public storefront (`APP_DOMAIN`), admin subdomain (`ADMIN_DOMAIN`), developer portal (`DEVELOPER_DOMAIN`), and dedicated API subdomain (`API_DOMAIN`), routing `/api/*` on web domains to `api:3000` (and proxying `API_DOMAIN` directly to `api:3000`) and all other requests to `web:80`.
- **Web** (`deploy/web/Dockerfile`): Multi-stage build compiling `apps/web` with Vite and serving static assets via Nginx.
- **API** (`deploy/api/Dockerfile`): Multi-stage build compiling `apps/api` with TypeScript, bundling `data/sintetis/produk_toko.csv` into the runtime image, and running `node apps/api/dist/server.js`.
- **PostgreSQL** (`postgres:17-alpine`): Persistent database stored in the `pg_data` Docker volume.

## 1. Prerequisites

1. A Linux VPS (Ubuntu/Debian recommended, 2 GB+ RAM or 1 GB RAM with swap).
2. Docker Engine and Docker Compose plugin installed (`docker compose version`).
3. DNS `A` (and optionally `AAAA`) records pointing `APP_DOMAIN` (e.g. `example.com`), `ADMIN_DOMAIN` (e.g. `admin.example.com`), `DEVELOPER_DOMAIN` (e.g. `developer.example.com`), and `API_DOMAIN` (e.g. `api.example.com`) to your VPS IP.
4. Ports `80` and `443` open in your firewall (`ufw allow 80,443/tcp`).

## 2. Initial Server Setup

Clone the repository onto the VPS:

```sh
sudo mkdir -p /opt/usaha-gurame
sudo chown -R "$USER":"$USER" /opt/usaha-gurame
git clone <YOUR_REPO_URL> /opt/usaha-gurame
cd /opt/usaha-gurame
chmod +x deploy/scripts/deploy.sh
```

Create and configure `deploy/.env`:

```sh
cp deploy/.env.example deploy/.env
```

Edit `deploy/.env` and set:

- `APP_DOMAIN`, `ADMIN_DOMAIN`, `DEVELOPER_DOMAIN`, and `API_DOMAIN` (e.g. `example.com`, `admin.example.com`, `developer.example.com`, and `api.example.com`)
- `VITE_ADMIN_HOST` and `VITE_DEVELOPER_HOST` (must match `ADMIN_DOMAIN` and `DEVELOPER_DOMAIN`)
- `CLIENT_ORIGIN`, `ADMIN_ORIGIN`, and `DEVELOPER_ORIGIN` (must use `https://`, e.g. `https://example.com`, `https://admin.example.com`, and `https://developer.example.com`)
- `TRUST_PROXY=1` (because Caddy sits in front of the API container)
- `DEVELOPER_ACCESS_KEY` (12+ chars, e.g. `openssl rand -hex 16`, required when `DEVELOPER_ORIGIN` is set)
- `DS_API_KEY` (optional read-only key, 16+ chars with no whitespace, e.g. `openssl rand -hex 24`, for DS/AI `GET` and CSV export requests)
- `POSTGRES_PASSWORD` (generate with `openssl rand -hex 24`) and update `DATABASE_URL` with the same password
- `JWT_SECRET` (generate with `openssl rand -hex 32`)
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (for initial admin seeding)

## 3. Deploy

Run the deploy script from the repository root:

```sh
./deploy/scripts/deploy.sh
```

This pulls the latest commits, builds the `api` and `web` images on the VPS, starts PostgreSQL, runs database migrations, and starts all services.

## 4. First-Time Seeding

After the first deployment, seed the initial admin account and product record:

```sh
docker compose --env-file deploy/.env -f deploy/compose.yml exec api \
  node apps/api/dist/scripts/seed-admin.js

docker compose --env-file deploy/.env -f deploy/compose.yml exec api \
  node apps/api/dist/scripts/seed-product.js
```

## 5. Updating the Deployment

Whenever new commits are pushed to your branch:

```sh
cd /opt/usaha-gurame
./deploy/scripts/deploy.sh
```

## 6. Useful Operations

View service status and logs:

```sh
docker compose --env-file deploy/.env -f deploy/compose.yml ps
docker compose --env-file deploy/.env -f deploy/compose.yml logs -f api caddy
```

Back up PostgreSQL:

```sh
docker compose --env-file deploy/.env -f deploy/compose.yml exec -T postgres \
  pg_dump -U usaha_gurame usaha_gurame > backup_$(date +%F).sql
```
