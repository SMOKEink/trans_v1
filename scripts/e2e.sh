#!/bin/sh
# `make e2e`: starts the full stack (same as `make`) and runs the Playwright tests against it.
# Extra arguments are passed to Playwright, e.g. `sh scripts/e2e.sh --project=firefox`.
# `--all` (= `make e2e-all`) runs Chrome, Firefox and Edge; without Edge installed it says so and runs the other two.
set -e
cd "$(dirname "$0")/.."

mkdir -p backups # bind-mounted by the backup service (must belong to you, not to root)
docker compose up -d --build --wait
PORT=$(grep -E '^HTTPS_PORT=' .env | cut -d= -f2)
export E2E_BASE_URL="https://localhost:${PORT:-8443}"

# A fresh ADMIN account for the staff tests (never the real super admins: their password is secret).
# Created like any user (signup), then promoted with SQL inside the database container.
if [ -z "$E2E_ADMIN_EMAIL" ]; then
  name="e2eadm$(date +%s | tail -c 8)"
  export E2E_ADMIN_EMAIL="$name@e2e.test"
  export E2E_ADMIN_PASSWORD="e2e-admin-$(date +%s)!"
  curl -skf -o /dev/null -X POST "$E2E_BASE_URL/api/auth/signup" \
    -H 'Content-Type: application/json' -H "Origin: $E2E_BASE_URL" \
    -d "{\"username\":\"$name\",\"email\":\"$E2E_ADMIN_EMAIL\",\"password\":\"$E2E_ADMIN_PASSWORD\",\"language\":\"EN\"}"
  docker compose exec -T postgres sh -c \
    "psql -U \"\$POSTGRES_USER\" -d \"\$POSTGRES_DB\" -qtc \"UPDATE \\\"User\\\" SET role = 'ADMIN' WHERE username = '$name'\""
fi

if [ "$1" = "--all" ]; then
  shift
  npx playwright install chromium firefox >/dev/null
  if [ -x /opt/microsoft/msedge/msedge ] || command -v microsoft-edge >/dev/null 2>&1 \
    || command -v microsoft-edge-stable >/dev/null 2>&1; then
    set -- --project=chromium --project=firefox --project=edge "$@"
  else
    echo "WARNING: Microsoft Edge is not installed: running Chrome + Firefox only." >&2
    echo "         Install it with: npx playwright install msedge   (use --with-deps on a CI machine)" >&2
    set -- --project=chromium --project=firefox "$@"
  fi
else
  npx playwright install chromium >/dev/null
  # `--project=firefox` / `--project=edge` given by hand: make sure that browser exists.
  case " $* " in *" --project=firefox "*) npx playwright install firefox >/dev/null ;; esac
  # With no --project at all, only Chrome runs (otherwise Playwright would start all three).
  case " $* " in *" --project"*) ;; *) set -- --project=chromium "$@" ;; esac
fi
npx playwright test "$@"
