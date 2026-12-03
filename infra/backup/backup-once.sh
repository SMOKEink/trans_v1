#!/bin/sh
# ONE backup: a single archive jotia-YYYYMMDD-HHMMSS.tar.gz (UTC) holding
#   db.dump  = the whole database (pg_dump custom format)
#   uploads/ = every uploaded file (photos, avatars, chat attachments)
# Runs inside the `backup` container (called by backup-loop.sh and by `make backup`).
# Settings (all optional): BACKUP_DIR, UPLOADS_DIR, BACKUP_KEEP; PGHOST/PGUSER/PGDATABASE/PGPASSWORD.
set -eu
umask 077 # archives hold password hashes and encrypted 2FA secrets: readable by their owner only

BACKUP_DIR="${BACKUP_DIR:-/backups}"
UPLOADS_DIR="${UPLOADS_DIR:-/uploads}"
BACKUP_KEEP="${BACKUP_KEEP:-7}"

case "$BACKUP_KEEP" in '' | *[!0-9]* | 0) echo "backup: BACKUP_KEEP must be a number >= 1" >&2; exit 1 ;; esac

name="jotia-$(date -u +%Y%m%d-%H%M%S).tar.gz"
work="$BACKUP_DIR/.work-$$"
mkdir -p "$work"
# Whatever happens, never leave a half-written temp folder behind.
trap 'rm -rf "$work"' EXIT

# 1. The database. A failure here stops everything (set -e): no archive, no "last success".
pg_dump --format=custom --no-owner --file="$work/db.dump"

# 2. Archive: db.dump + the uploads folder (as "uploads/").
mkdir -p "$work/stage"
mv "$work/db.dump" "$work/stage/db.dump"
tar -czf "$work/$name" -C "$work/stage" db.dump -C "$(dirname "$UPLOADS_DIR")" "$(basename "$UPLOADS_DIR")"

# 3. Atomic publish: the archive appears under its final name only when complete.
mv "$work/$name" "$BACKUP_DIR/$name"
size=$(wc -c <"$BACKUP_DIR/$name" | tr -d ' ')

# 4. Keep only the newest BACKUP_KEEP archives (names sort by date).
# shellcheck disable=SC2012
ls -1 "$BACKUP_DIR"/jotia-*.tar.gz | sort -r | tail -n +"$((BACKUP_KEEP + 1))" | while read -r old; do
  rm -f "$old"
done

# 5. Only now say "success" (temp name + mv, so the backend never reads half a file).
printf '{"finishedAt":"%s","file":"%s","sizeBytes":%s}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$name" "$size" >"$BACKUP_DIR/.last-success.tmp"
chmod 644 "$BACKUP_DIR/.last-success.tmp" # no secret in it; the backend (another user) reads it
mv "$BACKUP_DIR/.last-success.tmp" "$BACKUP_DIR/last-success.json"

echo "backup: ok $name ($size bytes)"
