-- Waste tracking and actual food cost report.

alter table public.stock_movements drop constraint if exists stock_movements_reference_type_check;
alter table public.stock_movements
  add constraint stock_movements_reference_type_check
  check (reference_type in ('manual', 'order', 'purchase', 'opname', 'waste'));

create table if not exists public.inventory_waste (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  reason text not null check (reason in ('spoiled', 'expired', 'spilled', 'overportion', 'other')),
  note text check (note is null or char_length(btrim(note)) <= 200),
  unit_cost integer not null default 0 check (unit_cost >= 0),
  total_cost integer not null default 0 check (total_cost >= 0),
  stock_before numeric(12,3) not null check (stock_before >= 0),
  stock_after numeric(12,3) not null check (stock_after >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  check (stock_after = stock_before - quantity)
);

create index if not exists inventory_waste_created_at_idx
  on public.inventory_waste (created_at desc);
create index if not exists inventory_waste_item_created_idx
  on public.inventory_waste (inventory_item_id, created_at desc);

alter table public.inventory_waste enable row level security;

drop policy if exists "inventory_waste readable with inventory or report access" on public.inventory_waste;
create policy "inventory_waste readable with inventory or report access"
  on public.inventory_waste for select to authenticated
  using (
    public.has_permission('inventory.view')
    or public.has_permission('reports.view')
  );

grant select on public.inventory_waste to authenticated;
revoke insert, update, delete on public.inventory_waste from authenticated, anon;
revoke all on public.inventory_waste from anon;
