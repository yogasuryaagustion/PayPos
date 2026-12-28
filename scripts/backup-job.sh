#!/usr/bin/env bash
# Runs a PayPos logical backup, copies it to an off-site rclone remote when
# configured, and sends a webhook alarm when any step fails.
#
# Usage:
#   ENV_FILE=/etc/paypos/backup.env bash scripts/backup-job.sh
#
# Settings:
#   SUPABASE_DB_URL, SUPABASE_DB_PASSWORD  Database connection (see backup-supabase.sh)
#   BACKUP_DIR, BACKUP_RETENTION_DAYS      Local staging folder and retention
#   BACKUP_OFFSITE_REMOTE                  Optional dedicated rclone path, e.g. s3:paypos-backups
#   BACKUP_ALERT_WEBHOOK_FORMAT            telegram, json (default), slack, discord, or ntfy
#   BACKUP_ALERT_WEBHOOK_URL               Failure alarm webhook (not used for telegram)
#   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID   Telegram owner chat (format telegram)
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

for key in RCLONE_CONFIG RCLONE_CACHE_DIR; do
  value="$(setting "$key")"
  if [[ -n "$value" ]]; then
    export "$key=$value"
  fi
done

RESULT_FILE="$(mktemp)"
cleanup() {
  rm -f "$RESULT_FILE"
}
trap cleanup EXIT

STAGE="backup"
set +e
BACKUP_RESULT_FILE="$RESULT_FILE" bash "$SCRIPT_DIR/backup-supabase.sh"
STATUS=$?
set -e
if [[ $STATUS -ne 0 ]]; then
  notify_failure "backup" "$STAGE" "$STATUS"
  exit "$STATUS"
fi

DEST="$(head -n 1 "$RESULT_FILE" 2>/dev/null || true)"
if [[ -z "$DEST" || ! -d "$DEST" ]]; then
  echo "Backup selesai tanpa folder hasil yang dapat dibaca." >&2
  notify_failure "backup" "result" 1 "Folder backup hasil tidak ditemukan."
  exit 1
fi

OFFSITE_REMOTE="$(setting BACKUP_OFFSITE_REMOTE)"
if [[ -n "$OFFSITE_REMOTE" ]]; then
  STAGE="offsite"
  if ! command -v rclone >/dev/null 2>&1; then
    echo "rclone tidak ditemukan, tetapi BACKUP_OFFSITE_REMOTE diatur." >&2
    notify_failure "backup" "$STAGE" 1 "Perintah rclone tidak ditemukan."
    exit 1
  fi

  RETENTION_DAYS="$(setting BACKUP_RETENTION_DAYS)"
  RETENTION_DAYS="${RETENTION_DAYS:-14}"
  REMOTE_BASE="${OFFSITE_REMOTE%/}"
  REMOTE_DEST="$REMOTE_BASE/$(basename "$DEST")"

  echo "Menyalin backup ke lokasi luar: $REMOTE_DEST"
  set +e
  rclone copy "$DEST" "$REMOTE_DEST"
  STATUS=$?
  if [[ $STATUS -eq 0 ]]; then
    rclone check "$DEST" "$REMOTE_DEST"
    STATUS=$?
  fi
  set -e
  if [[ $STATUS -ne 0 ]]; then
    echo "Gagal menyalin atau memeriksa salinan luar." >&2
    notify_failure "backup" "$STAGE" "$STATUS" "Penyalinan atau verifikasi salinan luar gagal."
    exit "$STATUS"
  fi

  if [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( RETENTION_DAYS > 0 )); then
    set +e
    rclone delete "$REMOTE_BASE" --min-age "${RETENTION_DAYS}d" --include "paypos-*/**"
    STATUS=$?
    set -e
    if [[ $STATUS -ne 0 ]]; then
      echo "Gagal menghapus salinan luar yang kedaluwarsa." >&2
      notify_failure "backup" "offsite-retention" "$STATUS" "Pembersihan salinan luar yang lama gagal."
      exit "$STATUS"
    fi
    rclone rmdirs "$REMOTE_BASE" --leave-root >/dev/null 2>&1 || true
  fi
fi

echo "Backup otomatis selesai: $DEST${OFFSITE_REMOTE:+ (disalin ke $REMOTE_BASE)}"
