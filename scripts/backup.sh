#!/bin/sh
# Back up the database (pg_dump custom format) and uploaded files, then delete backups older than BACKUP_KEEP_DAYS.
# Needs DATABASE_URL; optional UPLOAD_DIR (default ./uploads), BACKUP_DIR (default ./backups), BACKUP_KEEP_DAYS (default 14).
set -eu
STAMP=$(date -u +%Y%m%d-%H%M%S)
DIR=${BACKUP_DIR:-./backups}
UPLOADS=${UPLOAD_DIR:-./uploads}
KEEP=${BACKUP_KEEP_DAYS:-14}
URL=$(printf '%s' "$DATABASE_URL" | sed 's/?.*$//')   # pg_dump does not accept Prisma's ?schema= option
mkdir -p "$DIR"
pg_dump --format=custom --no-owner --file="$DIR/db-$STAMP.dump" "$URL"
if [ -d "$UPLOADS" ]; then tar -czf "$DIR/uploads-$STAMP.tar.gz" -C "$UPLOADS" .; fi
find "$DIR" -name 'db-*.dump' -mtime +"$KEEP" -delete
find "$DIR" -name 'uploads-*.tar.gz' -mtime +"$KEEP" -delete
echo "Backup done: $DIR/db-$STAMP.dump"
