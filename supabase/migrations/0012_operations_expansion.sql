-- Operations expansion: broader audit, cash movements, discounts/vouchers,
-- split and partial payments, and HPP (unit cost) for inventory items.

-- ---------------------------------------------------------------------------
-- Permissions: discounts
-- ---------------------------------------------------------------------------

insert into public.permissions (id, name, description) values
  ('discounts.manage', 'Kelola diskon & voucher', 'Membuat, mengubah, dan menonaktifkan voucher atau promo.'),
  ('discounts.approve', 'Setujui diskon manual', 'Memberi diskon manual pada pesanan di kasir.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'discounts.manage'),
  ('admin', 'discounts.approve'),
  ('manager', 'discounts.manage'),
  ('manager', 'discounts.approve')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Cost per unit for margin reports
-- ---------------------------------------------------------------------------

alter table public.inventory_items
  add column if not exists unit_cost integer not null default 0 check (unit_cost >= 0);

-- ---------------------------------------------------------------------------
-- Audit trail: allow non-order sensitive actions
-- ---------------------------------------------------------------------------

alter table public.order_audit_logs alter column order_id drop not null;
alter table public.order_audit_logs alter column order_number drop not null;
alter table public.order_audit_logs alter column previous_status drop not null;
alter table public.order_audit_logs alter column new_status drop not null;
alter table public.order_audit_logs add column if not exists entity_type text;
alter table public.order_audit_logs add column if not exists entity_label text;
alter table public.order_audit_logs add column if not exists details jsonb;

alter table public.order_audit_logs drop constraint if exists order_audit_logs_action_check;
alter table public.order_audit_logs
  add constraint order_audit_logs_action_check
  check (action in (
    'cancel', 'refund', 'menu', 'price', 'stock', 'cash',
    'discount', 'voucher', 'payment', 'user', 'settings'
  ));

create index if not exists order_audit_logs_entity_created_idx
  on public.order_audit_logs (entity_type, entity_label, created_at desc);

-- ---------------------------------------------------------------------------
-- Cash in / out / deposit during an open cash session
-- ---------------------------------------------------------------------------

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_session_id uuid not null references public.cash_sessions(id) on delete cascade,
  movement_type text not null check (movement_type in ('in', 'out', 'deposit')),
  amount integer not null check (amount > 0),
  note text not null check (char_length(btrim(note)) >= 2),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists cash_movements_session_created_idx
  on public.cash_movements (cash_session_id, created_at desc);
create index if not exists cash_movements_created_at_idx
  on public.cash_movements (created_at desc);

alter table public.cash_movements enable row level security;

drop policy if exists "cash_movements readable with payments or reports" on public.cash_movements;
create policy "cash_movements readable with payments or reports"
  on public.cash_movements for select to authenticated
  using (public.has_permission('payments.manage') or public.has_permission('reports.view'));

grant select on public.cash_movements to authenticated;
revoke insert, update, delete on public.cash_movements from authenticated, anon;
revoke all on public.cash_movements from anon;

-- ---------------------------------------------------------------------------
-- Vouchers / promos
-- ---------------------------------------------------------------------------

create table if not exists public.vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  description text,
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value integer not null check (discount_value > 0),
  min_purchase integer not null default 0 check (min_purchase >= 0),
  max_discount integer check (max_discount is null or max_discount > 0),
  starts_at timestamptz,
  ends_at timestamptz,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vouchers_code_unique
  on public.vouchers (upper(code));
create index if not exists vouchers_active_idx
  on public.vouchers (is_active, starts_at, ends_at);

drop trigger if exists vouchers_touch_updated_at on public.vouchers;
create trigger vouchers_touch_updated_at
before update on public.vouchers
for each row execute function public.touch_updated_at();

alter table public.vouchers enable row level security;

drop policy if exists "vouchers readable with discounts.manage" on public.vouchers;
create policy "vouchers readable with discounts.manage"
  on public.vouchers for select to authenticated
  using (public.has_permission('discounts.manage'));

grant select on public.vouchers to authenticated;
revoke insert, update, delete on public.vouchers from authenticated, anon;
revoke all on public.vouchers from anon;

-- ---------------------------------------------------------------------------
-- Order discounts and payment state
-- ---------------------------------------------------------------------------

alter table public.orders add column if not exists discount_amount integer not null default 0
  check (discount_amount >= 0);
alter table public.orders add column if not exists discount_type text;
alter table public.orders add column if not exists voucher_id uuid references public.vouchers(id) on delete set null;
alter table public.orders add column if not exists voucher_code text;
alter table public.orders add column if not exists discount_reason text;
alter table public.orders add column if not exists discount_approved_by uuid references auth.users(id) on delete set null;
alter table public.orders add column if not exists discount_approved_by_name text;
alter table public.orders add column if not exists amount_paid integer not null default 0
  check (amount_paid >= 0);
alter table public.orders add column if not exists payment_status text not null default 'paid';

alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in ('unpaid', 'partial', 'paid'));

alter table public.orders drop constraint if exists orders_discount_type_check;
alter table public.orders
  add constraint orders_discount_type_check
  check (discount_type is null or discount_type in ('manual', 'voucher'));

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method in ('cash', 'qris', 'split'));

-- ---------------------------------------------------------------------------
-- Order payments (initial payment, split bill, and later payments)
-- ---------------------------------------------------------------------------

create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount integer not null check (amount > 0),
  payment_method text not null check (payment_method in ('cash', 'qris')),
  paid_at timestamptz not null default now(),
  cashier_id uuid references auth.users(id) on delete set null,
  cashier_name text not null default '',
  note text,
  created_at timestamptz not null default now()
);

create index if not exists order_payments_order_paid_idx
  on public.order_payments (order_id, paid_at);
create index if not exists order_payments_paid_at_idx
  on public.order_payments (paid_at desc);

alter table public.order_payments enable row level security;

drop policy if exists "order_payments readable with order or report access" on public.order_payments;
create policy "order_payments readable with order or report access"
  on public.order_payments for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
    or public.has_permission('reports.view')
    or public.has_permission('payments.manage')
  );

grant select on public.order_payments to authenticated;
revoke insert, update, delete on public.order_payments from authenticated, anon;
revoke all on public.order_payments from anon;

-- Existing orders were paid in full at checkout. Backfill amount_paid and one payment row.
update public.orders
set amount_paid = total
where amount_paid = 0 and total > 0;

insert into public.order_payments
  (order_id, amount, payment_method, paid_at, cashier_id, cashier_name, note)
select
  o.id, o.total, o.payment_method, o.created_at, o.cashier_id, o.cashier_name, 'Pembayaran awal'
from public.orders o
where o.total > 0
  and o.status not in ('cancelled', 'refunded')
  and not exists (
    select 1 from public.order_payments p where p.order_id = o.id
  );
