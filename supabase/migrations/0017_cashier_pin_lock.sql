-- PIN lock screen and quick cashier switching.
-- Rollback:
--   drop function if exists public.get_cashier_switch_targets();
--   drop function if exists public.has_cashier_pin();
--   drop table if exists public.cashier_pins;

create table if not exists public.cashier_pins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.cashier_pins enable row level security;

-- No client policies: only server actions through the service-role client
-- may read or write PIN hashes.
revoke all on public.cashier_pins from authenticated, anon;
grant select, insert, update, delete on public.cashier_pins to service_role;

drop trigger if exists cashier_pins_touch_updated_at on public.cashier_pins;
create trigger cashier_pins_touch_updated_at
before update on public.cashier_pins
for each row execute function public.touch_updated_at();

create or replace function public.has_cashier_pin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.cashier_pins
    where user_id = auth.uid()
  );
$$;

create or replace function public.get_cashier_switch_targets()
returns table (user_id uuid, full_name text)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id as user_id,
    coalesce(nullif(btrim(p.full_name), ''), nullif(p.email, ''), 'Kasir') as full_name
  from public.profiles p
  join public.cashier_pins cp on cp.user_id = p.id
  where public.has_permission('pos.use')
    and p.id <> auth.uid()
    and p.is_active = true
    and coalesce(p.must_change_password, false) = false
    and exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      where ur.user_id = p.id
        and rp.permission_id = 'pos.use'
    )
  order by full_name;
$$;

revoke all on function public.has_cashier_pin() from public, anon;
revoke all on function public.get_cashier_switch_targets() from public, anon;
grant execute on function public.has_cashier_pin() to authenticated;
grant execute on function public.get_cashier_switch_targets() to authenticated;
