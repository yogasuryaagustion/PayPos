#!/usr/bin/env bash
# Restores a PayPos logical backup into a temporary local PostgreSQL database,
# verifies the backup checksums, compares every table row count with the backup
# manifest, then drops the temporary database. It never connects to production.
#
# Usage (WSL Ubuntu or Linux as root):
#   bash scripts/restore-backup-drill.sh [backups/paypos-YYYYMMDD-HHMMSS]
#
# Without an argument, the newest ./backups/paypos-* folder is used.
require_root_note() {
  echo "Jalankan sebagai root agar dapat memakai user postgres lokal (contoh di WSL: wsl -d Ubuntu -u root -- bash $0)." >&2
}

set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_ROOT="${BACKUP_DIR:-$ROOT_DIR/backups}"

if [[ "${1:-}" != "" ]]; then
  BACKUP_PATH="$1"
else
  BACKUP_PATH="$(find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'paypos-*' 2>/dev/null | sort | tail -n 1 || true)"
fi

if [[ -z "$BACKUP_PATH" || ! -d "$BACKUP_PATH" ]]; then
  echo "Folder backup tidak ditemukan. Buat dulu dengan scripts/backup-supabase.sh atau berikan path backup." >&2
  exit 1
fi
if [[ "$BACKUP_PATH" != /* ]]; then
  BACKUP_PATH="$(pwd)/$BACKUP_PATH"
fi

for file in public.dump auth-schema.dump auth-data.dump counts.tsv manifest.json; do
  if [[ ! -f "$BACKUP_PATH/$file" ]]; then
    echo "File backup tidak lengkap: $file" >&2
    exit 1
  fi
done

for bin in psql pg_restore runuser sha256sum; do
  if ! command -v "$bin" >/dev/null 2>&1; then
    echo "Perintah tidak ditemukan: $bin" >&2
    exit 1
  fi
done

if [[ "$(id -u)" -ne 0 ]]; then
  require_root_note
  exit 1
fi

verify_checksum() {
  local file="$1"
  local expected="$2"
  local actual
  actual="$(sha256sum "$BACKUP_PATH/$file" | awk '{ print $1 }')"
  if [[ -z "$expected" || "$actual" != "$expected" ]]; then
    echo "Checksum tidak cocok untuk $file. Backup rusak atau berubah." >&2
    exit 1
  fi
}

echo "Memeriksa checksum backup..."
if [[ -f "$BACKUP_PATH/checksums.sha256" ]]; then
  if ! ( cd "$BACKUP_PATH" && sha256sum -c --status checksums.sha256 ); then
    echo "Checksum backup tidak cocok dengan checksums.sha256. Backup rusak atau berubah." >&2
    exit 1
  fi
else
  for file in public.dump auth-schema.dump auth-data.dump; do
    expected="$(tr -d '\n' < "$BACKUP_PATH/manifest.json" | sed -n "s/.*\"$file\"[[:space:]]*:[[:space:]]*{[[:space:]]*\"sha256\"[[:space:]]*:[[:space:]]*\"\([0-9a-fA-F]\{64\}\)\".*/\1/p")"
    if [[ -z "$expected" ]]; then
      echo "Checksum $file tidak ditemukan di manifest.json." >&2
      exit 1
    fi
    verify_checksum "$file" "$expected"
  done
fi
echo "Checksum backup cocok."

psql_run() {
  runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1 "$@"
}
restore_run() {
  # Root opens the backup file and streams it, because pg_restore runs as
  # postgres and backup files are readable only by the backup user/root.
  local file="$1"
  shift
  runuser -u postgres -- pg_restore --no-owner --no-privileges --exit-on-error "$@" < "$BACKUP_PATH/$file"
}

DB_NAME="paypos_restore_drill"
cleanup() {
  psql_run -d postgres -c "drop database if exists ${DB_NAME} with (force);" >/dev/null 2>&1 || true
}
trap cleanup EXIT

psql_run -d postgres -c "drop database if exists ${DB_NAME} with (force);"
psql_run -d postgres -c "create database ${DB_NAME};"

# Minimal Supabase-compatible stubs needed to recreate the public schema locally.
psql_run -d "$DB_NAME" <<'SQL'
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin noinherit';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin noinherit';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'create role service_role nologin noinherit';
  end if;
end $$;
create schema auth;
create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
SQL

# New databases have a default public schema; the dump creates its own.
psql_run -d "$DB_NAME" -c "drop schema if exists public cascade;"

echo "Memulihkan backup ke database lokal sementara: $DB_NAME"
restore_run auth-schema.dump --section=pre-data --dbname="$DB_NAME"
restore_run public.dump --section=pre-data --dbname="$DB_NAME"
restore_run auth-data.dump --section=data --dbname="$DB_NAME"
restore_run public.dump --section=data --dbname="$DB_NAME"
restore_run auth-schema.dump --section=post-data --dbname="$DB_NAME"
restore_run public.dump --section=post-data --dbname="$DB_NAME"

checked=0
failed=0
total_rows=0
echo "Membandingkan jumlah baris dengan backup..."
while IFS=$'\t' read -r table expected; do
  [[ -z "$table" ]] && continue
  actual="$(psql_run -d "$DB_NAME" -At -c "select count(*) from ${table};")"
  checked=$((checked + 1))
  total_rows=$((total_rows + actual))
  if [[ "$actual" != "$expected" ]]; then
    echo "  BEDA $table: backup=$expected hasil_restore=$actual" >&2
    failed=$((failed + 1))
  fi
done < "$BACKUP_PATH/counts.tsv"

if [[ "$failed" -ne 0 ]]; then
  echo "UJI RESTORE GAGAL: $failed tabel tidak cocok." >&2
  exit 1
fi

echo "UJI RESTORE LULUS: $checked tabel, $total_rows baris cocok dengan backup."
echo "Database sementara akan dihapus otomatis."
