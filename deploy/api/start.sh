#!/bin/sh
set -eu

echo "==> Running PostgreSQL migrations..."
node apps/api/dist/scripts/migrate.js up

if [ -n "${ADMIN_NAME:-}" ] && [ -n "${ADMIN_EMAIL:-}" ] && [ -n "${ADMIN_PASSWORD:-}" ]; then
  echo "==> Ensuring initial admin account exists..."
  node apps/api/dist/scripts/seed-admin.js
fi

if [ "${AUTO_SEED_PRODUCT:-true}" = "true" ]; then
  echo "==> Ensuring default product record exists..."
  node apps/api/dist/scripts/seed-product.js
fi

echo "==> Starting API server..."
exec node apps/api/dist/server.js
