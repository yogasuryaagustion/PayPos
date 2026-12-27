-- Automatic menu warnings when a recipe ingredient runs out of stock.
-- Exposes only active menu names and out-of-stock ingredient names through a
-- narrow read-only RPC so POS, kitchen, and dashboard users can see warnings.

create or replace function public.menu_stock_alerts()
returns table (
  product_id uuid,
  product_name text,
  ingredient_id uuid,
  ingredient_name text,
  unit text,
  stock numeric
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id as product_id,
    p.name as product_name,
    i.id as ingredient_id,
    i.name as ingredient_name,
    i.unit,
    i.stock
  from public.product_recipe_items pr
  join public.products p
    on p.id = pr.product_id
   and p.is_active = true
  join public.inventory_items i
    on i.id = pr.inventory_item_id
   and i.is_active = true
   and i.stock <= 0
  order by p.name, i.name;
$$;

revoke all on function public.menu_stock_alerts() from public;
revoke all on function public.menu_stock_alerts() from anon;
grant execute on function public.menu_stock_alerts() to authenticated, service_role;
