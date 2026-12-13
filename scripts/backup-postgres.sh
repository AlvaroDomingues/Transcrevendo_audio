#!/usr/bin/env sh
set -eu

ENV_FILE="${1:-.env.production}"
BACKUP_DIR="${2:-backups}"
COMPOSE_FILE="${COMPOSE_FILE:-compose.production.yml}"
BACKUP_KEEP="${BACKUP_KEEP:-7}"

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

# Mantém apenas os últimos BACKUP_KEEP dumps locais
ls -1 "$BACKUP_DIR"/transcreve-*.dump 2>/dev/null | sort -r | tail -n +"$((BACKUP_KEEP + 1))" | while read -r old; do
  rm -f "$old"
done

# Envio opcional para storage externo via rclone (sem credenciais no script)
if [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
  rclone copy "$OUTPUT" "${BACKUP_RCLONE_REMOTE}/backups/" && echo "Backup enviado para rclone: ${BACKUP_RCLONE_REMOTE}"
fi

echo "Backup validado: $OUTPUT"
