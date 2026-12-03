#!/bin/sh
# Starts (or reuses) the throw-away test PostgreSQL and prints its URL.
# Usage: url=$(sh scripts/test-db.sh)        → start + print URL
#        sh scripts/test-db.sh stop           → remove it
# Each git worktree uses its own COMPOSE_PROJECT_NAME and TEST_DB_PORT (read from .env if present,
# only these two keys), so test databases never collide.
set -e
cd "$(dirname "$0")/.."

read_key() { [ -f .env ] && grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }

PROJECT="${COMPOSE_PROJECT_NAME:-$(read_key COMPOSE_PROJECT_NAME)}"
PROJECT="${PROJECT:-jotia}_test"
TEST_DB_PORT="${TEST_DB_PORT:-$(read_key TEST_DB_PORT)}"
export TEST_DB_PORT="${TEST_DB_PORT:-54329}"

COMPOSE="docker compose -p $PROJECT -f docker-compose.test.yml"

if [ "$1" = "stop" ]; then
  $COMPOSE down --volumes >/dev/null 2>&1
  exit 0
fi

$COMPOSE up -d --wait >/dev/null 2>&1 || { $COMPOSE up -d --wait >&2; exit 1; }
echo "postgresql://jotia_test:jotia_test@127.0.0.1:${TEST_DB_PORT}/jotia_test"
