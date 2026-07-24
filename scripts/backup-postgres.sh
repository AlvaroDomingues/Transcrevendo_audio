#!/usr/bin/env sh
set -eu

ENV_FILE="${1:-.env.production}"
BACKUP_DIR="${2:-backups}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.production.yml}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Arquivo de ambiente não encontrado: $ENV_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUTPUT="$BACKUP_DIR/transcreve-$TIMESTAMP.dump"
PARTIAL="$OUTPUT.partial"
trap 'rm -f "$PARTIAL"' EXIT

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  sh -c 'pg_dump --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --format=custom' \
  > "$PARTIAL"

docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" exec -T db \
  sh -c 'pg_restore --list' < "$PARTIAL" > /dev/null

mv "$PARTIAL" "$OUTPUT"
trap - EXIT
echo "Backup validado: $OUTPUT"
