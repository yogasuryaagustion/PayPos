#!/usr/bin/env bash
# Shared helpers for backup job wrappers. Source this file; do not run it directly.
#
# Alert settings:
#   BACKUP_ALERT_WEBHOOK_FORMAT  json (default), slack, discord, ntfy, or telegram
#   BACKUP_ALERT_WEBHOOK_URL     Webhook URL (not used for telegram)
#   TELEGRAM_BOT_TOKEN           Telegram bot token (format telegram)
#   TELEGRAM_CHAT_ID             Telegram owner chat id (format telegram)
#
# Settings are read from the environment first, then from ENV_FILE when set.

env_value_from_file() {
  local key="$1"
  local file="$2"
  local value
  [[ -f "$file" ]] || return 0
  value="$(grep -E "^[[:space:]]*${key}=" "$file" | tail -n 1 | cut -d= -f2- | tr -d '\r')"
  value="${value#\"}"
  value="${value%\"}"
  value="${value#\'}"
  value="${value%\'}"
  printf '%s' "$value"
}

setting() {
  local key="$1"
  local value="${!key:-}"
  if [[ -z "$value" && -n "${ENV_FILE:-}" && -f "$ENV_FILE" ]]; then
    value="$(env_value_from_file "$key" "$ENV_FILE")"
  fi
  printf '%s' "$value"
}

default_env_file() {
  if [[ -n "${ENV_FILE:-}" ]]; then
    export ENV_FILE
    return 0
  fi
  if [[ -f "$ROOT_DIR/.env.production" ]]; then
    export ENV_FILE="$ROOT_DIR/.env.production"
  elif [[ -f "$ROOT_DIR/.env.local" ]]; then
    export ENV_FILE="$ROOT_DIR/.env.local"
  fi
}

json_escape() {
  printf '%s' "$1" | tr '\n\r\t' '   ' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

send_alert() {
  local event="$1"
  local title="$2"
  local message="$3"
  local url format payload_file host now status telegram_token telegram_chat_id
  local -a headers

  url="$(setting BACKUP_ALERT_WEBHOOK_URL)"
  format="$(setting BACKUP_ALERT_WEBHOOK_FORMAT)"
  format="${format:-json}"
  telegram_token="$(setting TELEGRAM_BOT_TOKEN)"
  telegram_chat_id="$(setting TELEGRAM_CHAT_ID)"

  if [[ "$format" == "telegram" ]]; then
    if [[ -z "$telegram_token" || -z "$telegram_chat_id" ]]; then
      echo "Peringatan: TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID belum diatur; alarm tidak dikirim." >&2
      return 1
    fi
    url="https://api.telegram.org/bot${telegram_token}/sendMessage"
  elif [[ -z "$url" ]]; then
    echo "Peringatan: BACKUP_ALERT_WEBHOOK_URL belum diatur; alarm tidak dikirim ke webhook." >&2
    return 0
  fi
  if ! command -v curl >/dev/null 2>&1; then
    echo "Peringatan: curl tidak ditemukan; alarm tidak dikirim ke webhook." >&2
    return 1
  fi

  host="$(hostname 2>/dev/null || printf 'unknown')"
  now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  payload_file="$(mktemp)"

  case "$format" in
    json)
      printf '{"event":"%s","title":"%s","message":"%s","host":"%s","time":"%s"}' \
        "$(json_escape "$event")" "$(json_escape "$title")" "$(json_escape "$message")" \
        "$(json_escape "$host")" "$now" > "$payload_file"
      headers=(-H "Content-Type: application/json")
      ;;
    slack)
      printf '{"text":"%s: %s\\n%s"}' \
        "$(json_escape "$title")" "$(json_escape "$host")" "$(json_escape "$message")" > "$payload_file"
      headers=(-H "Content-Type: application/json")
      ;;
    discord)
      printf '{"content":"%s: %s\\n%s"}' \
        "$(json_escape "$title")" "$(json_escape "$host")" "$(json_escape "$message")" > "$payload_file"
      headers=(-H "Content-Type: application/json")
      ;;
    ntfy)
      printf '%s' "$message" > "$payload_file"
      headers=(-H "Title: $title" -H "Priority: high" -H "Tags: warning" -H "Content-Type: text/plain; charset=utf-8")
      ;;
    telegram)
      printf '{"chat_id":"%s","text":"%s\\n%s","disable_web_page_preview":true}' \
        "$(json_escape "$telegram_chat_id")" "$(json_escape "$title")" "$(json_escape "$message")" > "$payload_file"
      headers=(-H "Content-Type: application/json")
      ;;
    *)
      echo "BACKUP_ALERT_WEBHOOK_FORMAT tidak dikenal: $format (pakai json, slack, discord, ntfy, atau telegram)." >&2
      rm -f "$payload_file"
      return 1
      ;;
  esac

  curl --silent --show-error --fail --max-time 15 --retry 2 --retry-delay 2 \
    -X POST "${headers[@]}" --data-binary "@$payload_file" "$url" >/dev/null 2>&1
  status=$?
  rm -f "$payload_file"
  if [[ $status -ne 0 ]]; then
    echo "Peringatan: pengiriman alarm gagal (kode curl $status)." >&2
    return 1
  fi
}

notify_failure() {
  local job="$1"
  local stage="$2"
  local status="$3"
  local detail="${4:-}"
  local host now message

  host="$(hostname 2>/dev/null || printf 'unknown')"
  now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  message="Job $job gagal pada tahap $stage (kode keluar $status) di host $host pada $now."
  if [[ -n "$detail" ]]; then
    message="$message $detail"
  fi
  message="$message Periksa journalctl -u paypos-${job}.service, lalu jalankan ulang setelah masalah diperbaiki."

  echo "ALARM: $message" >&2
  send_alert "paypos.${job}.failed" "PayPos: $job gagal" "$message" || true
}
