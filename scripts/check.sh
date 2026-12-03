#!/bin/sh
# `make check`: everything except the end-to-end tests. Same steps as .github/workflows/ci.yml.
set -e
cd "$(dirname "$0")/.."

step() { printf '\n\033[1m==> %s\033[0m\n' "$1"; }

step "1/6 Secrets scan (gitleaks, whole git history)"
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/repo:ro" \
  ghcr.io/gitleaks/gitleaks:v8.30.1 git /repo --no-banner --redact --config /repo/.gitleaks.toml

step "2/6 Lint, format, types"
npm run lint
npm run format:check
(cd backend && npx prisma generate >/dev/null)
npm run typecheck

step "3/6 Translations (same keys en/fr/ar), RTL-safe CSS, palette colours only"
node scripts/check-i18n.mjs
node scripts/check-logical-css.mjs
node scripts/check-colors.mjs
node scripts/check-contrast.mjs
node scripts/check-hardcoded-text.mjs

step "4/6 Database: schema valid, migrations on an empty database, no drift"
TEST_DATABASE_URL=$(sh scripts/test-db.sh)
CHECK_DATABASE_URL=$(echo "$TEST_DATABASE_URL" | sed 's#/jotia_test$#/jotia_check#')
node scripts/fresh-database.mjs "$TEST_DATABASE_URL" jotia_check
(
  cd backend
  export DATABASE_URL="$CHECK_DATABASE_URL"
  npx prisma validate
  npx prisma migrate deploy
  npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code \
    || { echo "✗ schema.prisma and the migrations differ: create a migration"; exit 1; }
  echo "✓ migrations match schema.prisma"
)

step "5/6 Unit + integration tests"
sh scripts/test.sh

step "6/6 Docker images build"
if [ -f .env ]; then docker compose build; else docker compose --env-file .env.example build; fi

printf '\n\033[1;32m✓ make check: all green\033[0m\n'
