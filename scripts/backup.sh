#!/bin/sh
# `make backup`: makes one backup NOW (same code as the nightly one), inside the running backup container.
set -e
cd "$(dirname "$0")/.."

if ! docker compose ps --status running --services 2>/dev/null | grep -qx backup; then
  echo "The backup service is not running. Start the stack first: make"
  exit 1
fi

docker compose exec -T backup sh /usr/local/bin/backup-once.sh
echo "Archives are in ./backups (newest last):"
ls -1 backups/jotia-*.tar.gz | tail -n 3
