#!/bin/sh
# Start-up order of the backend container (design A4):
# 1. check .env  2. apply database migrations  3. seed  4. start the server.
set -e
cd "$(dirname "$0")"
npx tsx src/check-config.ts
if [ -d prisma/migrations ]; then
  npx prisma migrate deploy
  npx tsx prisma/seed.ts
fi
# `exec node --import tsx` = ONE process (no npx wrapper), so `docker stop` (SIGTERM) reaches our
# graceful shutdown code directly.
if [ "$DEV_WATCH" = "1" ]; then exec node --import tsx --watch src/server.ts; fi
exec node --import tsx src/server.ts
