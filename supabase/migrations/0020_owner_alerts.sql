-- Owner alert log: deduplicates Telegram alerts sent by scripts/owner-alerts.mjs.
-- Rollback:
--   drop table if exists public.owner_alert_log;

create table if not exists public.owner_alert_log (
  id uuid primary key default gen_random_uuid(),
  alert_type text not null check (alert_type in (
    'cash_close', 'cash_variance', 'refund', 'refund_count',
    'discount', 'low_stock'
  )),
  dedupe_key text not null unique,
  reference_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists owner_alert_log_created_at_idx
  on public.owner_alert_log (created_at desc);

alter table public.owner_alert_log enable row level security;

-- Only the service-role alert script may read or write this table.
revoke all on public.owner_alert_log from authenticated, anon;
grant select, insert, update, delete on public.owner_alert_log to service_role;
