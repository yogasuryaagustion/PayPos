#!/usr/bin/env bash
# Runs the restore drill against the newest local backup and sends a webhook
# alarm when the backup is missing, too old, or fails to restore.
#
# Usage (as root, on the backup host with local PostgreSQL):
#   ENV_FILE=/etc/paypos/backup.env bash scripts/restore-drill-job.sh [backup-folder]
set -euo pipefail
umask 077

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
# shellcheck source=lib/backup-common.sh
source "$SCRIPT_DIR/lib/backup-common.sh"

default_env_file

BACKUP_ROOT="$(setting BACKUP_DIR)"
BACKUP_ROOT="${BACKUP_ROOT:-$ROOT_DIR/backups}"
case "$BACKUP_ROOT" in
  /*) ;;
  *) BACKUP_ROOT="$ROOT_DIR/$BACKUP_ROOT" ;;
esac
export BACKUP_DIR="$BACKUP_ROOT"

if [[ "${1:-}" != "" ]]; then
  BACKUP_PATH="$1"
else
  BACKUP_PATH="$(find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name 'paypos-*' 2>/dev/null | sort | tail -n 1 || true)"
fi

if [[ -z "$BACKUP_PATH" || ! -d "$BACKUP_PATH" ]]; then
  echo "Folder backup tidak ditemukan di: $BACKUP_ROOT" >&2
  notify_failure "restore-drill" "find-latest" 1 "Tidak ada folder backup paypos-* yang ditemukan."
  exit 1
fi

MAX_AGE_HOURS="$(setting RESTORE_MAX_BACKUP_AGE_HOURS)"
MAX_AGE_HOURS="${MAX_AGE_HOURS:-36}"
if [[ "$MAX_AGE_HOURS" =~ ^[0-9]+$ ]] && (( MAX_AGE_HOURS > 0 )); then
  NOW="$(date +%s)"
  BACKUP_MTIME="$(stat -c %Y "$BACKUP_PATH")"
  AGE_SECONDS=$((NOW - BACKUP_MTIME))
  if (( AGE_SECONDS > MAX_AGE_HOURS * 3600 )); then
    echo "Backup terbaru terlalu lama: $(basename "$BACKUP_PATH") (lebih dari $MAX_AGE_HOURS jam)." >&2
    notify_failure "restore-drill" "stale-backup" 1 \
      "Backup terbaru $(basename "$BACKUP_PATH") lebih tua dari $MAX_AGE_HOURS jam; periksa job backup harian."
    exit 1
  fi
fi

set +e
bash "$SCRIPT_DIR/restore-backup-drill.sh" "$BACKUP_PATH"
STATUS=$?
set -e
if [[ $STATUS -ne 0 ]]; then
  echo "Uji restore gagal untuk backup: $(basename "$BACKUP_PATH")" >&2
  notify_failure "restore-drill" "restore" "$STATUS" "Backup $(basename "$BACKUP_PATH") gagal dipulihkan atau jumlah barisnya tidak cocok."
  exit "$STATUS"
fi

echo "Uji restore otomatis lulus untuk backup: $(basename "$BACKUP_PATH")"
