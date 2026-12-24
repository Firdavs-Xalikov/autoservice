#!/bin/sh
# Restore a database dump produced by the backup container.
# Usage: ./docker/restore.sh backups/dump.sql.gz
set -eu

DUMP="${1:?Usage: ./docker/restore.sh <dump-file>}"

if [ ! -f "$DUMP" ]; then
  echo "File not found: $DUMP"
  exit 1
fi

# Load .env for connection params
if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

DB_USER="${POSTGRES_USER:-autoservice}"
DB_NAME="${POSTGRES_DB:-autoservice}"

case "$DUMP" in
  *.gz) gunzip -c "$DUMP" | docker compose exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" ;;
  *)     cat "$DUMP" | docker compose exec -T postgres psql -U "$DB_USER" -d "$DB_NAME" ;;
esac

echo "Restore complete."
