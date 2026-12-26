-- Quick menu availability toggle for kasir and dapur + realtime product status.

insert into public.permissions (id, name, description) values
  ('products.availability', 'Atur ketersediaan menu', 'Menandai menu habis atau tersedia kembali dengan cepat.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'products.availability'),
  ('manager', 'products.availability'),
  ('kasir', 'products.availability'),
  ('kitchen', 'products.availability')
on conflict do nothing;

-- Realtime: publish products so quick availability panels update across screens.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'products'
  ) then
    execute 'alter publication supabase_realtime add table public.products';
  end if;
  execute 'alter table public.products replica identity full';
end
$$;
