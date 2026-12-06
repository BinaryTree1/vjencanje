#!/usr/bin/env bash
# Nightly snapshot of the wedding answers and letters. Keeps 30 days.
# Installed by deploy.sh at /usr/local/bin/vjencanje-backup and run from
# /etc/cron.d/vjencanje-backup — NOT root's crontab, which the ruum-cars
# deploy rewrites (that is how kvadrat's jobs vanished once).
set -euo pipefail

DEST=/opt/vjencanje-backups
STAMP=$(date +%Y-%m-%d)

mkdir -p "$DEST"

# mariadb-dump inside the db container; the password is already in its
# environment, so none appears here or in the cron file.
docker compose -f /opt/vjencanje/docker-compose.yml exec -T db \
  sh -c 'exec mariadb-dump -uvjencanje -p"$MARIADB_PASSWORD" vjencanje' \
  | gzip > "$DEST/db-$STAMP.sql.gz"

# The jsonl copies the app writes alongside MySQL (odgovori.jsonl, poruke.jsonl)
tar -czf "$DEST/data-$STAMP.tar.gz" -C /opt/vjencanje data

find "$DEST" \( -name 'db-*.sql.gz' -o -name 'data-*.tar.gz' \) -mtime +30 -delete
