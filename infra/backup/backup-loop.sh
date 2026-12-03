#!/bin/sh
# The `backup` container's main process: wait for the database, back up once, then every
# BACKUP_INTERVAL_HOURS (default 24). A failed run is logged and retried at the next turn.
set -u

INTERVAL_HOURS="${BACKUP_INTERVAL_HOURS:-24}"
case "$INTERVAL_HOURS" in '' | *[!0-9]* | 0) INTERVAL_HOURS=24 ;; esac

until pg_isready -q; do
  echo "backup: waiting for the database"
  sleep 3
done

while true; do
  # Skip when an archive is younger than one interval: after `make fclean && make` the freshly
  # erased site must NOT become the newest backup (it would hide the real one from `make restore`).
  recent=$(find /backups -maxdepth 1 -name 'jotia-*.tar.gz' -mmin "-$((INTERVAL_HOURS * 60))" | head -n 1)
  if [ -n "$recent" ]; then
    echo "backup: a recent archive exists, nothing to do now"
    pause=3600 # look again in an hour
  else
    pause=$((INTERVAL_HOURS * 3600))
    sh /usr/local/bin/backup-once.sh || echo "backup: FAILED (will retry in ${INTERVAL_HOURS}h)"
  fi
  sleep "$pause" &
  wait $! # `wait` lets the container stop at once on SIGTERM instead of finishing the sleep
done
