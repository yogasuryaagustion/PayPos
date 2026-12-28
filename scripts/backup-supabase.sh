#!/usr/bin/env bash
# Creates a logical backup of PayPos data from Supabase.
#
# Usage:
#   ENV_FILE=.env.production bash scripts/backup-supabase.sh
#   bash scripts/backup-supabase.sh
#
# Required environment values (from ENV_FILE or the process environment):
#   SUPABASE_DB_URL       Supabase pooler session URL (port 5432) with ?sslmode=require
#   SUPABASE_DB_PASSWORD  Database password (or PGPASSWORD)
#
# Optional:
#   BACKUP_DIR             Backup folder (default: ./backups)
#   BACKUP_RETENTION_DAYS  Delete backups older than N days (default: 14, 0 = keep all)
#   BACKUP_RESULT_FILE     Write the finished backup folder path to this file
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -z "${ENV_FILE:-}" ]]; then
  if [[ -f "$ROOT_DIR/.env.production" ]]; then
    ENV_FILE="$ROOT_DIR/.env.production"
  else
    ENV_FILE="$ROOT_DIR/.env.local"
  fi
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Env file not found: $ENV_FILE" >&2
  exit 1
fi

env_value() {
  local key="$1"
  local value
  value="$(grep -E "^[[:space:]]*${key}=" "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r')"
  value="${value#\"}"
  value="${value%\"}"
  value="${value#\'}"
  value="${value%\'}"
  printf '%s' "$value"
}

DB_URL="${SUPABASE_DB_URL:-$(env_value SUPABASE_DB_URL)}"
if [[ -z "$DB_URL" ]]; then
  echo "SUPABASE_DB_URL is not set. Use the Supabase pooler session URL (port 5432) with ?sslmode=require." >&2
  exit 1
fi
if [[ "$DB_URL" != postgres://* && "$DB_URL" != postgresql://* ]]; then
  echo "SUPABASE_DB_URL must start with postgres:// or postgresql://." >&2
  exit 1
fi
if [[ "$DB_URL" != *"sslmode=require"* ]]; then
  echo "SUPABASE_DB_URL must include sslmode=require." >&2
  exit 1
fi

DB_PASSWORD="${PGPASSWORD:-${SUPABASE_DB_PASSWORD:-$(env_value SUPABASE_DB_PASSWORD)}}"
if [[ -z "$DB_PASSWORD" && "$DB_URL" != *:*@* ]]; then
  echo "SUPABASE_DB_PASSWORD (or PGPASSWORD) is required." >&2
  exit 1
fi
if [[ -n "$DB_PASSWORD" ]]; then
  export PGPASSWORD="$DB_PASSWORD"
fi

for bin in pg_dump pg_restore psql sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Required command not found: $bin" >&2
    echo "Install PostgreSQL client tools (for Windows, run this script inside WSL Ubuntu)." >&2
    exit 1
  fi
done

BACKUP_ROOT="${BACKUP_DIR:-$(env_value BACKUP_DIR)}"
BACKUP_ROOT="${BACKUP_ROOT:-$ROOT_DIR/backups}"
case "$BACKUP_ROOT" in
  /*) ;;
  *) BACKUP_ROOT="$ROOT_DIR/$BACKUP_ROOT" ;;
esac

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DEST="$BACKUP_ROOT/paypos-$STAMP"
mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"
if [[ -e "$DEST" ]]; then
  echo "Folder backup sudah ada: $DEST. Jalankan ulang setelah satu detik." >&2
  exit 1
fi
mkdir "$DEST"
chmod 700 "$DEST"

cleanup_on_error() {
  local status=$?
  if [[ $status -ne 0 && -d "$DEST" ]]; then
    rm -rf "$DEST"
    echo "Backup gagal; folder setengah jadi dihapus: $DEST" >&2
  fi
}
trap cleanup_on_error EXIT

echo "Membuat backup database ke: $DEST"
pg_dump "$DB_URL" \
  --format=custom \
  --schema=public \
  --no-owner \
  --no-privileges \
  --file="$DEST/public.dump"

pg_dump "$DB_URL" \
  --format=custom \
  --schema-only \
  --table=auth.users \
  --table=auth.identities \
  --no-owner \
  --no-privileges \
  --file="$DEST/auth-schema.dump"

pg_dump "$DB_URL" \
  --format=custom \
  --data-only \
  --table=auth.users \
  --table=auth.identities \
  --no-owner \
  --no-privileges \
  --file="$DEST/auth-data.dump"

COUNTS="$DEST/counts.tsv"
: > "$COUNTS"

TABLES="$(psql "$DB_URL" -X -q -At -v ON_ERROR_STOP=1 -c \
  "select format('%I.%I', schemaname, tablename) from pg_tables where schemaname = 'public' order by tablename;")"
while IFS= read -r table; do
  [[ -z "$table" ]] && continue
  count="$(psql "$DB_URL" -X -q -At -v ON_ERROR_STOP=1 -c "select count(*) from ${table};")"
  printf '%s\t%s\n' "$table" "$count" >> "$COUNTS"
done <<< "$TABLES"

for table in auth.users auth.identities; do
  count="$(psql "$DB_URL" -X -q -At -v ON_ERROR_STOP=1 -c "select count(*) from ${table};")"
  printf '%s\t%s\n' "$table" "$count" >> "$COUNTS"
done

TABLES_JSON="$(awk -F '\t' 'BEGIN { printf "{" } { if (NR > 1) printf ", "; printf "\"%s\": %s", $1, $2 } END { printf "}" }' "$COUNTS")"
TOTAL_ROWS="$(awk -F '\t' '{ sum += $2 } END { print sum + 0 }' "$COUNTS")"
PUBLIC_SHA="$(sha256sum "$DEST/public.dump" | awk '{ print $1 }')"
AUTH_SCHEMA_SHA="$(sha256sum "$DEST/auth-schema.dump" | awk '{ print $1 }')"
AUTH_DATA_SHA="$(sha256sum "$DEST/auth-data.dump" | awk '{ print $1 }')"
SOURCE_HOST="$(printf '%s' "$DB_URL" | sed -E 's#(postgres(ql)?://)[^@/]*@#\1***@#')"
PG_DUMP_VERSION="$(pg_dump --version)"

cat > "$DEST/manifest.json" <<EOF
{
  "project": "paypos",
  "createdAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "source": "$SOURCE_HOST",
  "pgDumpVersion": "$PG_DUMP_VERSION",
  "totalRows": $TOTAL_ROWS,
  "tables": $TABLES_JSON,
  "files": {
    "public.dump": { "sha256": "$PUBLIC_SHA" },
    "auth-schema.dump": { "sha256": "$AUTH_SCHEMA_SHA" },
    "auth-data.dump": { "sha256": "$AUTH_DATA_SHA" }
  }
}
EOF

( cd "$DEST" && sha256sum public.dump auth-schema.dump auth-data.dump manifest.json > checksums.sha256 )

RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-$(env_value BACKUP_RETENTION_DAYS)}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( RETENTION_DAYS > 0 )); then
  find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'paypos-*' \
    -mtime +"$((RETENTION_DAYS - 1))" ! -path "$DEST" -exec rm -rf {} + 2>/dev/null || true
fi

if [[ -n "${BACKUP_RESULT_FILE:-}" ]]; then
  printf '%s\n' "$DEST" > "$BACKUP_RESULT_FILE"
fi

trap - EXIT
echo "Backup selesai: $DEST"
echo "Total baris: $TOTAL_ROWS ($(wc -l < "$COUNTS" | tr -d ' ') tabel)"
ls -lh "$DEST"
