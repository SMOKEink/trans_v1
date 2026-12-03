# Backups and the status page — explained (Part 4, hnemmass)

## 1. Why this feature exists
Disks die, people run `DROP TABLE`, a bad deploy corrupts data. Without a tested way back, the marketplace's listings, photos and chats are one accident away from gone. The subject's Minor "health check + backups" asks for exactly this: a way to see the service is healthy, and automatic backups. We add a recovery procedure, because a backup nobody can restore is not a backup.

## 2. The choices we made
- **Dump format** → options: plain SQL (`pg_dump` default), custom format, continuous WAL archiving (point-in-time recovery) → chosen: custom (`--format=custom`) → compressed, one transaction at restore, selectable parts. Plain SQL is bigger and slower; WAL/PITR can restore "to 14:03:12" but needs a base backup, archive storage and care: too heavy for this project. Cost of our choice: we lose up to 24 h of data (RPO = 24 h).
- **One archive for DB + uploads** → options: two separate backups / one archive → chosen: one → the database points to files by path; both must come from the same moment.
- **Where** → options: Docker volume / host folder `./backups` → chosen: host folder → `make fclean` deletes volumes; a backup inside them dies with the data it protects.
- **Who runs it** → options: cron on the host / cron inside a container / a `sleep` loop in a container → chosen: loop in a container (`infra/backup/backup-loop.sh`) → same behaviour on every machine, nothing to install, easy to read. It reuses the `postgres:18.7-trixie` image (it already contains `pg_dump`), so no new image is downloaded.
- **Keep 7** → options: 1 / 7 / 30 → chosen: 7 (`BACKUP_KEEP`) → also what the privacy policy promises (a deleted account leaves backups within 7 days).
- **Status** → options: Grafana only / public `/api/status` + page → chosen: both exist; the page is public and simple, Grafana needs a login.

## 3. How it works
1. `backup` service in `docker-compose.yml` runs `backup-loop.sh`: wait for PostgreSQL, run `backup-once.sh`, sleep `BACKUP_INTERVAL_HOURS` (24), repeat.
2. `backup-once.sh`: `pg_dump` into a temp folder, `tar -czf` it with `/uploads` (read-only mount), `mv` to `./backups/jotia-YYYYMMDD-HHMMSS.tar.gz` (atomic: never a half archive under the final name), delete all but the newest 7, and only then write `last-success.json` (`finishedAt`, `file`, `sizeBytes`). Failure = non-zero exit, no `last-success.json` update, the loop logs it and tries again next turn.
3. `make backup` → `scripts/backup.sh` → runs the same script inside the container.
4. `make restore` → `scripts/restore.sh`: checks the archive, asks `RESTORE`, stops the backend, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` then `pg_restore --single-transaction` (all or nothing; works on an empty database), then a root throw-away container empties the uploads volume and extracts `uploads/`, then starts the backend (its start script runs `prisma migrate deploy`, harmless) and waits for health.
5. `GET /api/status` (`backend/src/modules/status/`): `SELECT 1` with a 2 s timeout, `io.engine.clientsCount`, and `last-success.json` read from `./backups` (mounted read-only in the backend). A missing or garbage file means `lastBackup: null`, never a 500. If the database is down it still answers 200 with `database: "error"`, so the page can say so. `/api/health` (Docker's check) is unchanged.
6. `/status` page: `useQuery` with `refetchInterval` 30 s; the state is shown with an icon AND a word (not only color); a warning if the backup is older than 2 days or missing.

## 4. The rules that keep it safe and correct
- **Archives are sensitive**: the database holds password hashes and encrypted 2FA secrets. Archives are mode 600, owned by the host user (`BACKUP_UID`), never in git (`backups/` is in `.gitignore`). Copy them off the machine only encrypted.
- `/api/status` leaks nothing: no file name, path, version or secret; 60 requests/min/IP.
- Restore never prints `.env`; it reads the database login inside the containers.
- A restore asks for confirmation (`RESTORE`), refuses a file that is not a jotia archive, and loads the dump in one transaction.
- Test restores! A backup that was never restored may be empty or corrupt.

## 5. How to change it
- Keep 30 copies: `BACKUP_KEEP=30` in `.env`, then `make`.
- Every 6 hours: `BACKUP_INTERVAL_HOURS=6`.
- Off-site: after `backup-once.sh`, add one line (`rsync`/`rclone` to another host or bucket), or run `rsync` from the host's cron on `./backups`.
- Encrypt archives: pipe the `tar` through `gpg --symmetric` in `backup-once.sh` and decrypt in `restore.sh`.

## 6. Words to know
- **RPO / RTO**: how much data we may lose (here up to 24 h) / how long recovery takes (here minutes: one command).
- **pg_dump / pg_restore**: PostgreSQL's logical backup and restore tools.
- **WAL / PITR**: the database's change log; replaying it allows "restore to 14:03".
- **Atomic write**: write under a temp name, then rename: readers see the old file or the new one, never half.
- **Bind mount**: a host folder mounted into a container (survives `make fclean`).
- **Off-site backup**: a copy on another machine or provider.
