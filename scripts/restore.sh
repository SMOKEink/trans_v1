#!/bin/sh
# `make restore [FILE=...]`: puts the database AND the uploaded files back from a backup archive.
#   sh scripts/restore.sh                       newest archive in ./backups
#   sh scripts/restore.sh jotia-2026-...tar.gz  a given archive (name or path)
#   RESTORE_YES=1 sh scripts/restore.sh         no confirmation question
# It REPLACES the current data. Works on a brand new, empty stack too (after `make fclean && make`).
# Secrets are never printed: the database login is read inside the containers.
set -e
cd "$(dirname "$0")/.."

# 1. Which archive?
if [ -n "$1" ]; then
  file=$(basename "$1")
else
  file=$(ls -1 backups/jotia-*.tar.gz 2>/dev/null | sort | tail -n 1 | xargs -r basename)
fi
if [ -z "$file" ] || [ ! -f "backups/$file" ]; then
  echo "No backup archive found in ./backups (looked for: ${file:-the newest one})."
  exit 1
fi
# Is it a real archive that contains a database dump? (cheap check before destroying anything)
if ! tar -tzf "backups/$file" 2>/dev/null | grep -qx 'db.dump'; then
  echo "backups/$file is not a valid jotia backup (db.dump missing or archive damaged)."
  exit 1
fi

# 2. Confirmation.
echo "Restore from: backups/$file"
echo "This REPLACES the current database and uploaded files."
if [ "${RESTORE_YES:-}" != "1" ]; then
  printf 'Type RESTORE to continue: '
  read -r answer
  if [ "$answer" != "RESTORE" ]; then
    echo "Cancelled. Nothing was changed."
    exit 1
  fi
fi

# 3. Stop the backend (and nginx would only show errors): nothing may write during the restore.
docker compose up -d postgres
docker compose stop backend

# 4. Database: empty the public schema, then load the dump in ONE transaction (all or nothing).
echo "Restoring the database..."
docker compose exec -T postgres sh -c \
  'psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"'
tar -xzOf "backups/$file" db.dump | docker compose exec -T postgres sh -c \
  'pg_restore --no-owner --exit-on-error --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

# 5. Uploads: a throw-away root container based on the backend image (it has the uploads volume).
# The folder is emptied, then the archive's uploads/ is extracted into it.
echo "Restoring the uploaded files..."
docker compose run --rm --no-deps --user 0 --entrypoint sh backend -c '
  set -e
  find /app/backend/uploads -mindepth 1 -delete
  tar -xzf "/app/backups/'"$file"'" -C /app/backend/uploads --strip-components=1 uploads
  chown -R node:node /app/backend/uploads
'

# 6. Start again (the start script applies migrations: harmless when the dump is up to date).
docker compose up -d --wait backend nginx

listings=$(docker compose exec -T postgres sh -c \
  'psql -At -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "SELECT count(*) FROM \"Listing\""' 2>/dev/null || echo "?")
echo ""
echo "Restore finished from $file (listings in the database: $listings)."
echo "Check: open the site, log in, look at /status and at a listing with photos."
