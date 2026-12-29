-- Realtime for the menu product list: publish categories and product variants.
-- products was already published in 0015_quick_availability.sql.
-- Rollback:
--   alter publication supabase_realtime drop table public.categories;
--   alter publication supabase_realtime drop table public.product_variants;

do $$
declare
  t text;
begin
  foreach t in array array['products', 'categories', 'product_variants']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
    execute format('alter table public.%I replica identity full', t);
  end loop;
end
$$;
