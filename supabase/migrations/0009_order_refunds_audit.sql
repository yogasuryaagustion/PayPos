-- Order cancellation reasons, refunds for completed orders, and audit trail

-- ---------------------------------------------------------------------------
-- Permission: refunds are limited to admin and manager.
-- ---------------------------------------------------------------------------

insert into public.permissions (id, name, description) values
  ('orders.refund', 'Refund pesanan', 'Mengembalikan dana pesanan selesai dan mencatat alasannya.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'orders.refund'),
  ('manager', 'orders.refund')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Order statuses and cancellation/refund fields
-- ---------------------------------------------------------------------------

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders
  add constraint orders_status_check
  check (status in ('pending', 'preparing', 'ready', 'completed', 'refunded', 'cancelled'));

alter table public.orders add column if not exists cancel_reason text;
alter table public.orders add column if not exists cancelled_by uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists cancelled_by_name text;

alter table public.orders add column if not exists refund_amount integer not null default 0
  check (refund_amount >= 0);
alter table public.orders add column if not exists refund_reason text;
alter table public.orders add column if not exists refunded_at timestamptz;
alter table public.orders add column if not exists refunded_by uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists refunded_by_name text;

-- ---------------------------------------------------------------------------
-- Audit trail for cancellations and refunds
-- ---------------------------------------------------------------------------

create table if not exists public.order_audit_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  order_number text not null,
  action text not null check (action in ('cancel', 'refund')),
  previous_status text not null,
  new_status text not null,
  amount integer not null default 0 check (amount >= 0),
  reason text not null check (char_length(btrim(reason)) > 0),
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists order_audit_logs_order_created_idx
  on public.order_audit_logs (order_id, created_at desc);

alter table public.order_audit_logs enable row level security;

drop policy if exists "order_audit_logs readable with orders.view" on public.order_audit_logs;
create policy "order_audit_logs readable with orders.view"
  on public.order_audit_logs for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('reports.view')
  );

grant select on public.order_audit_logs to authenticated;
revoke insert, update, delete on public.order_audit_logs from authenticated, anon;
revoke all on public.order_audit_logs from anon;
