-- Phase 2: menu management (categories, products, variants, modifiers/toppings, prices)

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists categories_name_unique
  on public.categories (lower(name));

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.categories(id) on delete set null,
  name text not null,
  description text,
  base_price integer not null default 0 check (base_price >= 0),
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists products_category_id_idx on public.products (category_id);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  name text not null,
  price integer not null check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists product_variants_product_name_unique
  on public.product_variants (product_id, lower(name));

create table if not exists public.modifier_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  is_required boolean not null default false,
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null default 1 check (max_select >= 1),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint modifier_groups_selection_range check (min_select <= max_select)
);

create unique index if not exists modifier_groups_name_unique
  on public.modifier_groups (lower(name));

create table if not exists public.modifiers (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.modifier_groups(id) on delete cascade,
  name text not null,
  price integer not null default 0 check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists modifiers_group_name_unique
  on public.modifiers (group_id, lower(name));

create table if not exists public.product_modifier_groups (
  product_id uuid not null references public.products(id) on delete cascade,
  group_id uuid not null references public.modifier_groups(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (product_id, group_id)
);

create index if not exists product_modifier_groups_group_id_idx
  on public.product_modifier_groups (group_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

drop trigger if exists categories_touch_updated_at on public.categories;
create trigger categories_touch_updated_at
before update on public.categories
for each row execute function public.touch_updated_at();

drop trigger if exists products_touch_updated_at on public.products;
create trigger products_touch_updated_at
before update on public.products
for each row execute function public.touch_updated_at();

drop trigger if exists product_variants_touch_updated_at on public.product_variants;
create trigger product_variants_touch_updated_at
before update on public.product_variants
for each row execute function public.touch_updated_at();

drop trigger if exists modifier_groups_touch_updated_at on public.modifier_groups;
create trigger modifier_groups_touch_updated_at
before update on public.modifier_groups
for each row execute function public.touch_updated_at();

drop trigger if exists modifiers_touch_updated_at on public.modifiers;
create trigger modifiers_touch_updated_at
before update on public.modifiers
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- Writes go through server actions with the service-role client after an
-- explicit products.manage permission check.
-- ---------------------------------------------------------------------------

alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.modifier_groups enable row level security;
alter table public.modifiers enable row level security;
alter table public.product_modifier_groups enable row level security;

drop policy if exists "categories readable with products.view" on public.categories;
create policy "categories readable with products.view"
  on public.categories for select to authenticated
  using (public.has_permission('products.view'));

drop policy if exists "products readable with products.view" on public.products;
create policy "products readable with products.view"
  on public.products for select to authenticated
  using (public.has_permission('products.view'));

drop policy if exists "product_variants readable with products.view" on public.product_variants;
create policy "product_variants readable with products.view"
  on public.product_variants for select to authenticated
  using (public.has_permission('products.view'));

drop policy if exists "modifier_groups readable with products.view" on public.modifier_groups;
create policy "modifier_groups readable with products.view"
  on public.modifier_groups for select to authenticated
  using (public.has_permission('products.view'));

drop policy if exists "modifiers readable with products.view" on public.modifiers;
create policy "modifiers readable with products.view"
  on public.modifiers for select to authenticated
  using (public.has_permission('products.view'));

drop policy if exists "product_modifier_groups readable with products.view" on public.product_modifier_groups;
create policy "product_modifier_groups readable with products.view"
  on public.product_modifier_groups for select to authenticated
  using (public.has_permission('products.view'));

grant select on public.categories to authenticated;
grant select on public.products to authenticated;
grant select on public.product_variants to authenticated;
grant select on public.modifier_groups to authenticated;
grant select on public.modifiers to authenticated;
grant select on public.product_modifier_groups to authenticated;

-- Menu tables are read-only for signed-in users; writes go through server actions.
revoke insert, update, delete on public.categories from authenticated, anon;
revoke insert, update, delete on public.products from authenticated, anon;
revoke insert, update, delete on public.product_variants from authenticated, anon;
revoke insert, update, delete on public.modifier_groups from authenticated, anon;
revoke insert, update, delete on public.modifiers from authenticated, anon;
revoke insert, update, delete on public.product_modifier_groups from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Seed: a few starter categories
-- ---------------------------------------------------------------------------

insert into public.categories (name, description, sort_order) values
  ('Makanan', 'Menu makanan utama dan camilan.', 1),
  ('Minuman', 'Minuman dingin, panas, dan kopi.', 2)
on conflict do nothing;
