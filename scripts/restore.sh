#!/bin/sh
# Restore a backup made by backup.sh. This REPLACES the current database contents.
#   DATABASE_URL=... sh scripts/restore.sh backups/db-20261204-020000.dump [backups/uploads-20261204-020000.tar.gz]
set -eu
[ $# -ge 1 ] || { echo "usage: restore.sh <db-dump> [uploads-tar]"; exit 1; }
URL=$(printf '%s' "$DATABASE_URL" | sed 's/?.*$//')
pg_restore --clean --if-exists --no-owner --dbname="$URL" "$1"
if [ $# -ge 2 ]; then mkdir -p "${UPLOAD_DIR:-./uploads}" && tar -xzf "$2" -C "${UPLOAD_DIR:-./uploads}"; fi
echo "Restored $1"
