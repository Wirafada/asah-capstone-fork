#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/deploy/compose.yml"
ENV_FILE="${ROOT_DIR}/deploy/.env"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Error: ${ENV_FILE} not found. Copy deploy/.env.example to deploy/.env and fill in the values." >&2
  exit 1
fi

cd "${ROOT_DIR}"

echo "==> Pulling latest changes..."
git pull --ff-only

echo "==> Building Docker images..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" build

echo "==> Starting PostgreSQL and waiting until healthy..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d --wait postgres

echo "==> Running database migrations..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" run --rm --no-deps api \
  node apps/api/dist/scripts/migrate.js up

echo "==> Starting all services..."
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" up -d --remove-orphans

echo "==> Cleaning up dangling images..."
docker image prune -f

echo "==> Deployment complete!"
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" ps
