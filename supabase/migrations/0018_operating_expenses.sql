-- Operating expenses and simple net profit report.
-- Rollback:
--   drop table if exists public.operating_expenses;
--   delete from public.role_permissions where permission_id = 'expenses.manage';
--   delete from public.permissions where id = 'expenses.manage';
--   restore order_audit_logs_action_check from migration 0012 without 'expense';

insert into public.permissions (id, name, description) values
  ('expenses.manage', 'Kelola biaya operasional', 'Mencatat dan menghapus biaya operasional toko.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'expenses.manage'),
  ('manager', 'expenses.manage')
on conflict do nothing;

create table if not exists public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  category text not null check (category in (
    'rent', 'salary', 'utilities', 'gas', 'packaging',
    'supplies', 'maintenance', 'marketing', 'other'
  )),
  amount integer not null check (amount > 0 and amount <= 1000000000),
  note text check (note is null or char_length(btrim(note)) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists operating_expenses_date_idx
  on public.operating_expenses (expense_date desc);
create index if not exists operating_expenses_category_date_idx
  on public.operating_expenses (category, expense_date desc);

drop trigger if exists operating_expenses_touch_updated_at on public.operating_expenses;
create trigger operating_expenses_touch_updated_at
before update on public.operating_expenses
for each row execute function public.touch_updated_at();

alter table public.operating_expenses enable row level security;

drop policy if exists "operating_expenses readable with report or expense access" on public.operating_expenses;
create policy "operating_expenses readable with report or expense access"
  on public.operating_expenses for select to authenticated
  using (
    public.has_permission('reports.view')
    or public.has_permission('expenses.manage')
  );

grant select on public.operating_expenses to authenticated;
revoke insert, update, delete on public.operating_expenses from authenticated, anon;
revoke all on public.operating_expenses from anon;
grant select, insert, update, delete on public.operating_expenses to service_role;

alter table public.order_audit_logs drop constraint if exists order_audit_logs_action_check;
alter table public.order_audit_logs
  add constraint order_audit_logs_action_check
  check (action in (
    'cancel', 'refund', 'menu', 'price', 'stock', 'cash',
    'discount', 'voucher', 'payment', 'user', 'settings', 'expense'
  ));
