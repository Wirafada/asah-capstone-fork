#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${DEPLOY_DIR}/compose.yml"
ENV_FILE="${DEPLOY_DIR}/.env"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Error: ${ENV_FILE} not found. Copy deploy/.env.example to deploy/.env first." >&2
  exit 1
fi

compose() {
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" "$@"
}

echo "[1/5] Pulling container images..."
compose pull

echo "[2/5] Ensuring PostgreSQL is healthy..."
compose up -d --wait postgres

echo "[3/5] Running database migrations..."
compose run --rm --no-deps api node dist/scripts/migrate.js up

echo "[4/5] Starting API and Caddy web proxy..."
compose up -d --remove-orphans --wait api web

echo "[5/5] Pruning unused images to conserve disk space..."
docker image prune -f

echo "Deployment complete."
compose ps
