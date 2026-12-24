-- Store settings: store name, tax, service charge, and receipt text

create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null default 'PayPos'
    check (char_length(btrim(store_name)) between 1 and 80),
  tax_rate numeric(5,2) not null default 0
    check (tax_rate >= 0 and tax_rate <= 100),
  service_rate numeric(5,2) not null default 0
    check (service_rate >= 0 and service_rate <= 100),
  receipt_text text not null default 'Terima kasih telah berkunjung.'
    check (char_length(receipt_text) <= 300),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.store_settings (id)
values (1)
on conflict (id) do nothing;

drop trigger if exists store_settings_touch_updated_at on public.store_settings;
create trigger store_settings_touch_updated_at
before update on public.store_settings
for each row execute function public.touch_updated_at();

alter table public.store_settings enable row level security;

-- Every signed-in user can read the store settings (needed by the POS and
-- receipts). Writes go through a server action after checking settings.manage.
drop policy if exists "store_settings readable by authenticated" on public.store_settings;
create policy "store_settings readable by authenticated"
  on public.store_settings for select to authenticated
  using (true);

grant select on public.store_settings to authenticated;
revoke insert, update, delete on public.store_settings from authenticated, anon;
revoke all on public.store_settings from anon;

-- Snapshot of the charges applied to each order.
alter table public.orders
  add column if not exists service_amount integer not null default 0
    check (service_amount >= 0);
alter table public.orders
  add column if not exists tax_amount integer not null default 0
    check (tax_amount >= 0);
