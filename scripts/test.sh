#!/bin/sh
# `make test`: unit + integration tests of shared/, backend/ and frontend/.
# The backend's integration tests use the throw-away test database (scripts/test-db.sh).
set -e
cd "$(dirname "$0")/.."

TEST_DATABASE_URL=$(sh scripts/test-db.sh)
export TEST_DATABASE_URL
(cd backend && npx prisma generate >/dev/null)
npm run test --workspaces --if-present
