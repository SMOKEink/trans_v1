#!/bin/sh
# `make screenshots`: every page in English + Arabic (desktop 1440 + phone 390) → docs/screenshots/lovable/.
# Like `make e2e`, creates a fresh ADMIN (signup + SQL promotion) so staff pages are included.
set -e
cd "$(dirname "$0")/.."
PORT=$(grep -E '^HTTPS_PORT=' .env | cut -d= -f2)
BASE="https://localhost:${PORT:-8443}"
name="shotadm$(date +%s | tail -c 8)"
export E2E_ADMIN_EMAIL="$name@e2e.test"
export E2E_ADMIN_PASSWORD="shots-admin-$(date +%s)!"
curl -skf -o /dev/null -X POST "$BASE/api/auth/signup" \
  -H 'Content-Type: application/json' -H "Origin: $BASE" \
  -d "{\"username\":\"$name\",\"email\":\"$E2E_ADMIN_EMAIL\",\"password\":\"$E2E_ADMIN_PASSWORD\",\"language\":\"EN\"}"
docker compose exec -T postgres sh -c \
  "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -qtc \"UPDATE \\\"User\\\" SET role = 'ADMIN' WHERE username = '$name'\""
node scripts/screenshots.mjs "$BASE"
