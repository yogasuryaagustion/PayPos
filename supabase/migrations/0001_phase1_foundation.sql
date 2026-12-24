-- Phase 1: base schema, roles and permissions for PayPos

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.roles (
  id text primary key,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.permissions (
  id text primary key,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id text not null references public.roles(id) on delete cascade,
  permission_id text not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id text not null references public.roles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create index if not exists user_roles_role_id_idx on public.user_roles (role_id);

-- ---------------------------------------------------------------------------
-- Helper functions (security definer to avoid RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function public.get_my_roles()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(role_id order by role_id), '{}')
  from public.user_roles
  where user_id = auth.uid();
$$;

create or replace function public.has_permission(perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    where ur.user_id = auth.uid()
      and rp.permission_id = perm
  );
$$;

create or replace function public.get_my_access()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'roles', coalesce((
      select jsonb_agg(role_id order by role_id)
      from public.user_roles
      where user_id = auth.uid()
    ), '[]'::jsonb),
    'permissions', coalesce((
      select jsonb_agg(distinct rp.permission_id order by rp.permission_id)
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      where ur.user_id = auth.uid()
    ), '[]'::jsonb)
  );
$$;

grant execute on function public.get_my_roles() to authenticated;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.get_my_access() to authenticated;

-- ---------------------------------------------------------------------------
-- New auth user -> profile + default role
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(coalesce(new.email, ''), '@', 1)),
    new.email
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role_id)
  values (new.id, 'kasir')
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- keep profiles.updated_at fresh
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;

drop policy if exists "roles readable by authenticated" on public.roles;
create policy "roles readable by authenticated"
  on public.roles for select to authenticated using (true);

drop policy if exists "permissions readable by authenticated" on public.permissions;
create policy "permissions readable by authenticated"
  on public.permissions for select to authenticated using (true);

drop policy if exists "role_permissions readable by authenticated" on public.role_permissions;
create policy "role_permissions readable by authenticated"
  on public.role_permissions for select to authenticated using (true);

drop policy if exists "profiles select own or managers" on public.profiles;
create policy "profiles select own or managers"
  on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_permission('users.manage'));

drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Signed-in users may only edit their own name and avatar through the API.
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url) on public.profiles to authenticated;

drop policy if exists "user_roles select own or managers" on public.user_roles;
create policy "user_roles select own or managers"
  on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_permission('users.manage'));

-- ---------------------------------------------------------------------------
-- Seed: roles, permissions, mapping
-- ---------------------------------------------------------------------------

insert into public.roles (id, name, description) values
  ('admin', 'Administrator', 'Akses penuh ke semua modul dan pengaturan.'),
  ('manager', 'Manajer', 'Mengelola menu, stok, penjualan, dan laporan.'),
  ('kasir', 'Kasir', 'Menggunakan halaman kasir dan mengelola pesanan.'),
  ('kitchen', 'Dapur', 'Melihat dan memproses pesanan di layar dapur.')
on conflict (id) do update set name = excluded.name, description = excluded.description;

insert into public.permissions (id, name, description) values
  ('dashboard.view', 'Lihat dasbor', 'Melihat halaman ringkasan.'),
  ('users.manage', 'Kelola pengguna', 'Menambah pengguna dan mengatur peran.'),
  ('products.view', 'Lihat menu', 'Melihat daftar produk.'),
  ('products.manage', 'Kelola menu', 'Menambah dan mengubah produk, kategori, variasi, dan topping.'),
  ('pos.use', 'Pakai kasir', 'Membuat pesanan di halaman kasir.'),
  ('orders.view', 'Lihat pesanan', 'Melihat daftar pesanan.'),
  ('orders.manage', 'Kelola pesanan', 'Mengubah status dan membatalkan pesanan.'),
  ('kitchen.view', 'Lihat layar dapur', 'Melihat dan memproses pesanan di dapur.'),
  ('inventory.view', 'Lihat stok', 'Melihat bahan baku dan pergerakan stok.'),
  ('inventory.manage', 'Kelola stok', 'Mengubah bahan baku, resep, dan stok.'),
  ('payments.manage', 'Kelola pembayaran', 'Memproses pembayaran dan sesi kas.'),
  ('reports.view', 'Lihat laporan', 'Melihat laporan penjualan dan keuangan.'),
  ('settings.manage', 'Kelola pengaturan', 'Mengubah pengaturan toko dan sistem.')
on conflict (id) do update set name = excluded.name, description = excluded.description;

-- Administrator gets every permission.
insert into public.role_permissions (role_id, permission_id)
select 'admin', id from public.permissions
on conflict do nothing;

-- Manajer gets everything except user and system settings management.
insert into public.role_permissions (role_id, permission_id)
select 'manager', id from public.permissions
where id not in ('users.manage', 'settings.manage')
on conflict do nothing;

-- Kasir runs the register and payments.
insert into public.role_permissions (role_id, permission_id) values
  ('kasir', 'dashboard.view'),
  ('kasir', 'products.view'),
  ('kasir', 'pos.use'),
  ('kasir', 'orders.view'),
  ('kasir', 'orders.manage'),
  ('kasir', 'payments.manage')
on conflict do nothing;

-- Dapur sees the kitchen screen.
insert into public.role_permissions (role_id, permission_id) values
  ('kitchen', 'dashboard.view'),
  ('kitchen', 'products.view'),
  ('kitchen', 'orders.view'),
  ('kitchen', 'kitchen.view')
on conflict do nothing;
