# Production VPS Deployment Guide

This guide documents the production deployment architecture, CI/CD pipeline, Ubuntu Server provisioning, and operational runbook for **Usaha Gurame** (`@fullstack/api` + `@fullstack/web`).

---

## 1. Infrastructure & Domain Architecture

### Target VPS Specification

| Resource  | Allocation                     | Strategy in This Setup                                                          |
| --------- | ------------------------------ | ------------------------------------------------------------------------------- |
| CPU       | 2 vCPU                         | Container CPU caps (`postgres: 1.0`, `api: 1.0`, `web: 0.5`); builds run in CI  |
| Memory    | 2 GB RAM                       | Hard container caps total `1.25 GB` (`512m + 512m + 256m`) + `2 GB` OS swapfile |
| Disk      | 40 GB                          | Alpine base images, `json-file` log rotation (`10m x 3`), `docker image prune`  |
| Bandwidth | 512 GB / month (20 Mbps)       | Off-VPS CI builds, `zstd`/`gzip` compression, immutable `/assets/*` caching     |
| OS        | Ubuntu Server 26.04 LTS 64-bit | Docker Engine + Docker Compose v2 + UFW firewall                                |

### Subdomain Routing

| Hostname             | Purpose               | Behavior                                                                                          |
| -------------------- | --------------------- | ------------------------------------------------------------------------------------------------- |
| `<domain>`           | Customer web          | Serves `/` (`StatusPage` / future storefront); admin routes (`/login`, `/dashboard/*`) return 404 |
| `www.<domain>`       | Canonical redirect    | Permanent `301` redirect to `https://<domain>`                                                    |
| `admin.<domain>`     | Admin dashboard       | `/` redirects to `/dashboard`; serves auth & admin SPA with `X-Robots-Tag: noindex, nofollow`     |
| `api.<domain>`       | Backend Express 5 API | Reverse-proxied by Caddy to `api:3000` (`TRUST_PROXY=1`, `2 MB` max body)                         |
| `developer.<domain>` | Developer docs        | Deferred (not deployed in this phase)                                                             |

```mermaid
flowchart LR
  Cust["https://<domain>"] --> Caddy["Caddy 2 (ports 80/443)<br/>Static SPA + Auto Let's Encrypt"]
  Admin["https://admin.<domain>"] --> Caddy
  ApiPub["https://api.<domain>"] --> Caddy
  Caddy -->|"Reverse proxy :3000"| Api["@fullstack/api (Node 26 Alpine)"]
  Api -->|"Internal network :5432"| Pg["PostgreSQL 17 Alpine"]
  GHA["GitHub Actions CI"] -->|"Push GHCR images"| GHCR["ghcr.io/<owner>/usaha-gurame-*"]
  GHCR -.->|"docker compose pull"| Caddy
```

### Memory & Security Design Notes

- **Off-VPS builds:** Compiling TypeScript, Vite/Tailwind, and native `argon2` bindings inside a 2 GB VPS risks out-of-memory stalls. [ci-deploy.yml](../.github/workflows/ci-deploy.yml) runs `npm run check` and builds both Alpine images on GitHub-hosted runners, pushing them to GHCR.
- **Cross-subdomain refresh cookies:** `admin.<domain>` and `api.<domain>` share the same registrable site (`<domain>`), so `admin_refresh` (`HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`) works across `admin.<domain>` ↔ `api.<domain>` as a host-only cookie on `api.<domain>` without exposing the cookie to `<domain>`.
- **Separate origins & CSRF:** `apps/api` allows both `CLIENT_ORIGIN` (`https://<domain>`) and `ADMIN_ORIGIN` (`https://admin.<domain>`) for CORS, while restricting mutating auth/admin CSRF `Origin` checks and password-reset email links strictly to `ADMIN_ORIGIN`.
- **PostgreSQL tuning:** `deploy/compose.yml` configures PostgreSQL for a `512 MB` container (`shared_buffers=256MB`, `effective_cache_size=512MB`, `work_mem=4MB`, `max_connections=40`) and keeps port `5432` closed to the public internet.

---

## 2. DNS Configuration

Configure direct DNS records pointing to your VPS public IPv4 (and IPv6 if enabled), without orange-cloud proxying so Caddy can issue and renew Let's Encrypt certificates directly over ports `80` and `443`:

| Type | Name    | Value        |
| ---- | ------- | ------------ |
| `A`  | `@`     | `<VPS_IPV4>` |
| `A`  | `www`   | `<VPS_IPV4>` |
| `A`  | `admin` | `<VPS_IPV4>` |
| `A`  | `api`   | `<VPS_IPV4>` |

Wait for DNS propagation (`dig +short <domain>`, `dig +short admin.<domain>`, `dig +short api.<domain>`) before starting Caddy.

---

## 3. Initial Ubuntu 26.04 LTS VPS Setup

Run these steps once on a fresh Ubuntu Server 26.04 LTS VPS.

### 3.1 System update & non-root deploy user

```sh
sudo apt update && sudo apt upgrade -y
sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG sudo deploy
sudo mkdir -p /home/deploy/.ssh
sudo cp ~/.ssh/authorized_keys /home/deploy/.ssh/
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

Switch to `deploy` for the remaining steps (and verify SSH login as `deploy` before disabling root password login).

### 3.2 Configure 2 GB Swap (essential for 2 GB RAM VPS)

```sh
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swappiness.conf
sudo sysctl -p /etc/sysctl.d/99-swappiness.conf
free -h
```

### 3.3 Configure UFW Firewall

Allow only SSH (`22`), HTTP (`80`, needed for ACME HTTP-01 + HTTPS redirects), and HTTPS (`443` TCP/UDP):

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 443/udp
sudo ufw enable
sudo ufw status verbose
```

### 3.4 Install Docker Engine & Compose v2

Follow Docker's official Ubuntu apt repository setup:

```sh
sudo apt install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "${VERSION_CODENAME}") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt update
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker deploy
newgrp docker
docker compose version
```

---

## 4. GitHub Actions & GHCR Setup

### 4.1 Repository Variables & Secrets

In your GitHub repository under **Settings → Secrets and variables → Actions**:

**Variables (required for building the web bundle):**

- `BASE_DOMAIN` — Root domain without protocol or trailing slash (e.g. `usahagurame.id`).
- `VPS_DEPLOY_ENABLED` _(optional)_ — Set to `true` to enable automatic SSH deployment after GHCR push; leave unset or `false` for manual `deploy.sh` runs on the VPS.
- `VPS_DEPLOY_PATH` _(optional)_ — Target path on the VPS (defaults to `/opt/usaha-gurame`).

**Secrets (only required if `VPS_DEPLOY_ENABLED=true`):**

- `VPS_HOST` — VPS IP or hostname.
- `VPS_USER` — `deploy`.
- `VPS_SSH_PORT` — `22` (or your custom SSH port).
- `VPS_SSH_KEY` — Private SSH key authorized on `/home/deploy/.ssh/authorized_keys`.
- `VPS_KNOWN_HOSTS` _(recommended)_ — Output of `ssh-keyscan -H <VPS_HOST>`.

### 4.2 Authenticate the VPS to GHCR

Create a fine-grained or classic GitHub Personal Access Token (PAT) with `read:packages` scope, then log in once as `deploy` on the VPS:

```sh
echo "<YOUR_GHCR_READ_PAT>" | docker login ghcr.io -u <GITHUB_USERNAME> --password-stdin
```

Push to `main` (or trigger **CI & Production Deploy** manually via `workflow_dispatch`) so `ghcr.io/<owner>/usaha-gurame-api:latest` and `ghcr.io/<owner>/usaha-gurame-web:latest` are published.

---

## 5. First-Time Production Deployment on the VPS

### 5.1 Prepare `/opt/usaha-gurame`

Create the deployment directory and copy `deploy/compose.yml`, `deploy/.env.example`, and `deploy/scripts/deploy.sh` (or clone the repository):

```sh
sudo mkdir -p /opt/usaha-gurame/deploy/scripts
sudo chown -R deploy:deploy /opt/usaha-gurame
cd /opt/usaha-gurame
# Option A: clone repo (or copy deploy/ files)
git clone <YOUR_REPO_URL> .
chmod +x deploy/scripts/deploy.sh
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
```

### 5.2 Configure `deploy/.env`

Generate strong secrets on the VPS:

```sh
openssl rand -hex 24   # Use for POSTGRES_PASSWORD (URL-safe hex)
openssl rand -hex 32   # Use for JWT_SECRET
```

Fill every required field in `deploy/.env`:

- `BASE_DOMAIN`, `ACME_EMAIL`, `GHCR_OWNER` (lowercase GitHub owner), `IMAGE_TAG=latest`.
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`.
- `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`.
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` (**15–128 characters**; quote if containing `#` or spaces).
- All 5 rate-limit pairs (`LOGIN_*`, `RECOVERY_*`, `REFRESH_*`, `CHANGE_PASSWORD_*`, `RESET_PASSWORD_*`).
- Optional SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`). Production enforces `SMTP_SECURE=true` or `SMTP_REQUIRE_TLS=true` whenever `SMTP_HOST` is set.

### 5.3 Deploy, Migrate & Seed Initial Data

Run the deployment script (pulls images, starts PostgreSQL, runs `migrate.js up`, starts `api` + `web`, and prunes old images):

```sh
cd /opt/usaha-gurame
./deploy/scripts/deploy.sh
```

Then run the idempotent seeders **once** on initial setup:

```sh
docker compose -f deploy/compose.yml --env-file deploy/.env run --rm --no-deps api node dist/scripts/seed-admin.js
docker compose -f deploy/compose.yml --env-file deploy/.env run --rm --no-deps api node dist/scripts/seed-product.js
```

_(Optional, recommended on fresh production databases per [tech-debt.md](tech-debt.md)):_ validate the foreign-key constraint on `inventory_movements`:

```sh
docker compose -f deploy/compose.yml --env-file deploy/.env exec -T postgres \
  psql -U usaha_gurame -d usaha_gurame \
  -c "ALTER TABLE inventory_movements VALIDATE CONSTRAINT inventory_movements_transaction_id_fkey;"
```

Once seeded, you may clear `ADMIN_PASSWORD` from `deploy/.env` (or keep it out of runtime env) since `seed-admin.js` does not run on container startup.

---

## 6. Smoke Checks & Verification

Run from your workstation after DNS and Caddy TLS issuance complete (usually 15–60 seconds):

```sh
# 1. API health
curl -fsS https://api.<domain>/api/v1/health
# Expected: {"data":{"status":"ok"}}

# 2. Seeded public product
curl -fsS https://api.<domain>/api/v1/product

# 3. WWW -> apex redirect
curl -I https://www.<domain>

# 4. Customer web (200) vs customer-domain /login (renders SPA 404 in browser)
curl -I https://<domain>/

# 5. Admin domain security & noindex headers
curl -I https://admin.<domain>/
```

Verify interactively in a browser:

1. `https://<domain>/` shows `StatusPage` connected to `https://api.<domain>/api/v1/health` with no `"Masuk admin"` link, and visiting `https://<domain>/login` shows `"Halaman tidak ditemukan"`.
2. `https://admin.<domain>/` redirects to `https://admin.<domain>/login`, signs in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, sets the `admin_refresh` cookie on `api.<domain>`, and stays authenticated after page reload.

---

## 7. Routine Operations, Rollback & Manual Backups

### Routine Deployments

- **With `VPS_DEPLOY_ENABLED=true`:** pushing to `main` automatically runs checks, builds/pushes GHCR images, and executes `deploy/scripts/deploy.sh` on the VPS.
- **Manual pull & deploy on VPS:**
  ```sh
  cd /opt/usaha-gurame && git pull --ff-only && ./deploy/scripts/deploy.sh
  ```

### Rollback to a Previous Image

Every push to `main` tags images with `${{ github.sha }}`. To roll back:

1. Set `IMAGE_TAG=<previous_commit_sha>` in `deploy/.env`.
2. Run:
   ```sh
   docker compose -f deploy/compose.yml --env-file deploy/.env pull
   docker compose -f deploy/compose.yml --env-file deploy/.env up -d --wait api web
   ```
   _(Do **not** run `migrate.js down` on production data unless you explicitly intend to drop the latest migration's schema/data.)_

### Manual PostgreSQL Backup & Restore

Before upgrades, schema migrations, or major data edits, take a compressed logical backup on the VPS (and copy it off-site via `scp`/`rsync`):

```sh
# Create compressed custom-format dump
mkdir -p /opt/usaha-gurame/backups
docker compose -f /opt/usaha-gurame/deploy/compose.yml --env-file /opt/usaha-gurame/deploy/.env \
  exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' \
  > "/opt/usaha-gurame/backups/usaha-gurame-$(date +%Y%m%d-%H%M%S).dump"

# Copy off-site from your local machine
scp deploy@<VPS_IP>:/opt/usaha-gurame/backups/usaha-gurame-*.dump ./
```

To restore from a `.dump` file (stop `api` first so active connections do not block the restore):

```sh
docker compose -f /opt/usaha-gurame/deploy/compose.yml --env-file /opt/usaha-gurame/deploy/.env stop api
docker compose -f /opt/usaha-gurame/deploy/compose.yml --env-file /opt/usaha-gurame/deploy/.env \
  exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' \
  < /opt/usaha-gurame/backups/usaha-gurame-YYYYMMDD-HHMMSS.dump
docker compose -f /opt/usaha-gurame/deploy/compose.yml --env-file /opt/usaha-gurame/deploy/.env start api
```

### Monitoring Resource & Disk Usage (2 GB RAM / 40 GB Disk)

```sh
docker stats --no-stream
df -h
docker system df
free -h
```

If disk usage grows over time due to old backups or dangling Docker cache, remove stale local `.dump` files after off-site verification and run `docker image prune -af` (avoid `docker volume prune` so `pgdata` and `caddy_data` are never deleted).
