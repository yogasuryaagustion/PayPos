-- Phase 5: inventory (raw materials, recipes, stock movements) and QRIS payments

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit text not null default 'pcs',
  stock numeric(12,3) not null default 0,
  min_stock numeric(12,3) not null default 0 check (min_stock >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists inventory_items_name_unique
  on public.inventory_items (lower(name));

create table if not exists public.product_recipe_items (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  quantity numeric(12,3) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, inventory_item_id)
);

create index if not exists product_recipe_items_product_id_idx
  on public.product_recipe_items (product_id);
create index if not exists product_recipe_items_inventory_item_id_idx
  on public.product_recipe_items (inventory_item_id);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references public.inventory_items(id) on delete cascade,
  movement_type text not null check (movement_type in ('in', 'out', 'adjustment')),
  quantity numeric(12,3) not null check (quantity <> 0),
  stock_after numeric(12,3) not null,
  note text,
  reference_type text not null default 'manual' check (reference_type in ('manual', 'order')),
  reference_id uuid,
  reference_label text,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists stock_movements_item_created_idx
  on public.stock_movements (inventory_item_id, created_at desc);
create index if not exists stock_movements_created_at_idx
  on public.stock_movements (created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

drop trigger if exists inventory_items_touch_updated_at on public.inventory_items;
create trigger inventory_items_touch_updated_at
before update on public.inventory_items
for each row execute function public.touch_updated_at();

drop trigger if exists product_recipe_items_touch_updated_at on public.product_recipe_items;
create trigger product_recipe_items_touch_updated_at
before update on public.product_recipe_items
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- QRIS payment method
-- ---------------------------------------------------------------------------

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method in ('cash', 'qris'));

-- ---------------------------------------------------------------------------
-- Row level security
-- Reads use the Supabase client + RLS (inventory.view).
-- Writes go through server actions with the service-role client after an
-- explicit inventory.manage permission check.
-- ---------------------------------------------------------------------------

alter table public.inventory_items enable row level security;
alter table public.product_recipe_items enable row level security;
alter table public.stock_movements enable row level security;

drop policy if exists "inventory_items readable with inventory.view" on public.inventory_items;
create policy "inventory_items readable with inventory.view"
  on public.inventory_items for select to authenticated
  using (public.has_permission('inventory.view'));

drop policy if exists "product_recipe_items readable with inventory.view" on public.product_recipe_items;
create policy "product_recipe_items readable with inventory.view"
  on public.product_recipe_items for select to authenticated
  using (public.has_permission('inventory.view'));

drop policy if exists "stock_movements readable with inventory.view" on public.stock_movements;
create policy "stock_movements readable with inventory.view"
  on public.stock_movements for select to authenticated
  using (public.has_permission('inventory.view'));

grant select on public.inventory_items to authenticated;
grant select on public.product_recipe_items to authenticated;
grant select on public.stock_movements to authenticated;

revoke insert, update, delete on public.inventory_items from authenticated, anon;
revoke insert, update, delete on public.product_recipe_items from authenticated, anon;
revoke insert, update, delete on public.stock_movements from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Seed: demo raw materials
-- ---------------------------------------------------------------------------

insert into public.inventory_items (id, name, unit, stock, min_stock) values
  ('e0000000-0000-4000-8000-000000000001', 'Beras', 'gram', 5000, 1000),
  ('e0000000-0000-4000-8000-000000000002', 'Telur', 'butir', 60, 12),
  ('e0000000-0000-4000-8000-000000000003', 'Ayam', 'gram', 3000, 500),
  ('e0000000-0000-4000-8000-000000000004', 'Minyak Goreng', 'ml', 2000, 500),
  ('e0000000-0000-4000-8000-000000000005', 'Mie Kuning', 'bungkus', 40, 10),
  ('e0000000-0000-4000-8000-000000000006', 'Teh', 'gram', 500, 100),
  ('e0000000-0000-4000-8000-000000000007', 'Gula Pasir', 'gram', 1000, 200),
  ('e0000000-0000-4000-8000-000000000008', 'Kopi Bubuk', 'gram', 500, 100),
  ('e0000000-0000-4000-8000-000000000009', 'Susu Segar', 'ml', 2000, 500),
  ('e0000000-0000-4000-8000-000000000010', 'Gula Aren Cair', 'ml', 500, 100),
  ('e0000000-0000-4000-8000-000000000011', 'Air Mineral', 'botol', 48, 12)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Seed: demo recipes for the seed menu
-- ---------------------------------------------------------------------------

insert into public.product_recipe_items (product_id, inventory_item_id, quantity) values
  -- Nasi Goreng Spesial
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 250),
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 1),
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003', 80),
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000004', 20),
  -- Ayam Geprek
  ('a0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000003', 150),
  ('a0000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000004', 30),
  -- Mie Goreng
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000005', 1),
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000002', 1),
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000004', 15),
  -- Es Teh Manis
  ('a0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000006', 5),
  ('a0000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000007', 20),
  -- Kopi Susu Gula Aren
  ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000008', 18),
  ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000009', 150),
  ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000010', 25),
  -- Air Mineral
  ('a0000000-0000-4000-8000-000000000006', 'e0000000-0000-4000-8000-000000000011', 1)
on conflict (product_id, inventory_item_id) do nothing;

-- ---------------------------------------------------------------------------
-- Seed: initial stock movement for items that have no history yet
-- ---------------------------------------------------------------------------

insert into public.stock_movements
  (inventory_item_id, movement_type, quantity, stock_after, note, reference_type, created_by_name)
select
  i.id,
  'in',
  i.stock,
  i.stock,
  'Stok awal',
  'manual',
  'Sistem'
from public.inventory_items i
where i.id in (
    'e0000000-0000-4000-8000-000000000001',
    'e0000000-0000-4000-8000-000000000002',
    'e0000000-0000-4000-8000-000000000003',
    'e0000000-0000-4000-8000-000000000004',
    'e0000000-0000-4000-8000-000000000005',
    'e0000000-0000-4000-8000-000000000006',
    'e0000000-0000-4000-8000-000000000007',
    'e0000000-0000-4000-8000-000000000008',
    'e0000000-0000-4000-8000-000000000009',
    'e0000000-0000-4000-8000-000000000010',
    'e0000000-0000-4000-8000-000000000011'
  )
  and i.stock > 0
  and not exists (
    select 1 from public.stock_movements m where m.inventory_item_id = i.id
  );
