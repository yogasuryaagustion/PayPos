-- Phase 3: POS (cash sessions, orders, order items, item modifiers, order numbers)

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  opened_by uuid not null references auth.users(id) on delete restrict,
  opened_by_name text not null default '',
  opened_at timestamptz not null default now(),
  opening_cash integer not null default 0 check (opening_cash >= 0),
  closed_by uuid references auth.users(id) on delete set null,
  closed_by_name text,
  closed_at timestamptz,
  closing_cash integer check (closing_cash >= 0),
  notes text,
  status text not null default 'open' check (status in ('open', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cash_sessions_closed_fields check (
    (status = 'open' and closed_at is null)
    or (status = 'closed' and closed_at is not null and closing_cash is not null)
  )
);

-- Only one cash session may be open at a time.
create unique index if not exists cash_sessions_single_open
  on public.cash_sessions (status)
  where status = 'open';

create index if not exists cash_sessions_opened_at_idx
  on public.cash_sessions (opened_at desc);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  cash_session_id uuid not null references public.cash_sessions(id) on delete restrict,
  cashier_id uuid not null references auth.users(id) on delete restrict,
  cashier_name text not null default '',
  order_type text not null check (order_type in ('dine_in', 'takeaway')),
  table_number text,
  customer_name text,
  notes text,
  status text not null default 'pending'
    check (status in ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  subtotal integer not null default 0 check (subtotal >= 0),
  total integer not null default 0 check (total >= 0),
  payment_method text not null default 'cash' check (payment_method in ('cash')),
  paid_amount integer not null default 0 check (paid_amount >= 0),
  change_amount integer not null default 0 check (change_amount >= 0),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists orders_cash_session_id_idx on public.orders (cash_session_id);
create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  variant_id uuid references public.product_variants(id) on delete set null,
  variant_name text,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  modifiers_total integer not null default 0 check (modifiers_total >= 0),
  line_total integer not null check (line_total >= 0),
  note text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx on public.order_items (order_id);

create table if not exists public.order_item_modifiers (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  modifier_id uuid references public.modifiers(id) on delete set null,
  group_name text,
  modifier_name text not null,
  price integer not null default 0 check (price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists order_item_modifiers_order_item_id_idx
  on public.order_item_modifiers (order_item_id);

-- Daily order number counter: ORD-YYYYMMDD-0001
create table if not exists public.order_counters (
  day date primary key,
  last_number integer not null default 0
);

-- ---------------------------------------------------------------------------
-- Order number generator (atomic increment per day, Asia/Jakarta date)
-- ---------------------------------------------------------------------------

create or replace function public.next_order_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Asia/Jakarta')::date;
  next_number integer;
begin
  insert into public.order_counters (day, last_number)
  values (today, 1)
  on conflict (day) do update
    set last_number = public.order_counters.last_number + 1
  returning last_number into next_number;

  return 'ORD-' || to_char(today, 'YYYYMMDD') || '-' || lpad(next_number::text, 4, '0');
end;
$$;

revoke all on function public.next_order_number() from public, anon, authenticated;
grant execute on function public.next_order_number() to service_role;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

drop trigger if exists cash_sessions_touch_updated_at on public.cash_sessions;
create trigger cash_sessions_touch_updated_at
before update on public.cash_sessions
for each row execute function public.touch_updated_at();

drop trigger if exists orders_touch_updated_at on public.orders;
create trigger orders_touch_updated_at
before update on public.orders
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- Writes go through server actions with the service-role client after an
-- explicit permission check.
-- ---------------------------------------------------------------------------

alter table public.cash_sessions enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_item_modifiers enable row level security;
alter table public.order_counters enable row level security;

drop policy if exists "cash_sessions readable with payments or orders" on public.cash_sessions;
create policy "cash_sessions readable with payments or orders"
  on public.cash_sessions for select to authenticated
  using (
    public.has_permission('payments.manage')
    or public.has_permission('orders.view')
  );

drop policy if exists "orders readable with orders.view or pos.use" on public.orders;
create policy "orders readable with orders.view or pos.use"
  on public.orders for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
  );

drop policy if exists "order_items readable with orders.view or pos.use" on public.order_items;
create policy "order_items readable with orders.view or pos.use"
  on public.order_items for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
  );

drop policy if exists "order_item_modifiers readable with orders.view or pos.use" on public.order_item_modifiers;
create policy "order_item_modifiers readable with orders.view or pos.use"
  on public.order_item_modifiers for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
  );

grant select on public.cash_sessions to authenticated;
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.order_item_modifiers to authenticated;

-- POS tables are read-only for signed-in users; writes go through server actions.
revoke insert, update, delete on public.cash_sessions from authenticated, anon;
revoke insert, update, delete on public.orders from authenticated, anon;
revoke insert, update, delete on public.order_items from authenticated, anon;
revoke insert, update, delete on public.order_item_modifiers from authenticated, anon;
revoke all on public.order_counters from authenticated, anon;
