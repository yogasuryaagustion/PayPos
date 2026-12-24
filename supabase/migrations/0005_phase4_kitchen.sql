-- Phase 4: kitchen display (food/drink split snapshot + realtime for orders)

-- Snapshot menu category on each order item so the kitchen can split food and drinks
-- even after a product changes category or is deleted.
alter table public.order_items
  add column if not exists category_name text;

alter table public.order_items
  add column if not exists item_type text not null default 'food';

alter table public.order_items
  drop constraint if exists order_items_item_type_check;
alter table public.order_items
  add constraint order_items_item_type_check check (item_type in ('food', 'drink'));

-- Backfill existing order items from the current product category.
update public.order_items i
set
  category_name = c.name,
  item_type = case when lower(c.name) = 'minuman' then 'drink' else 'food' end
from public.products p
join public.categories c on c.id = p.category_id
where i.product_id = p.id
  and i.category_name is null;

create index if not exists order_items_item_type_idx on public.order_items (order_id, item_type);

-- Realtime: publish order tables so the kitchen screen receives changes.
-- RLS select policies on these tables already allow kitchen users (orders.view).
do $$
declare
  t text;
begin
  foreach t in array array['orders', 'order_items', 'order_item_modifiers']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('alter table public.%I replica identity full', t);
  end loop;
end;
$$;
