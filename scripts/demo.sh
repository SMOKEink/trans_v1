#!/bin/sh
# `make demo`: loads the demo dataset (accounts, ~40 listings, chats, reports…) into the RUNNING stack.
# It goes through the backend's own services, inside the backend container, and only works on an
# EMPTY database: after `make fclean && make`, run `make demo`.
set -e
cd "$(dirname "$0")/.."

if ! docker compose ps --status running --services 2>/dev/null | grep -qx backend; then
  echo "The backend is not running. Start the stack first: make"
  exit 1
fi

# Exit code 1 + a clear message when the database is not empty (printed by demo.ts).
docker compose exec -T -w /app/backend backend node --import tsx prisma/demo.ts
