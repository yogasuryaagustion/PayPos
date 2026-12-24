-- Phase 2: sample menu data for testing (products, variants, topping groups).
-- Idempotent: fixed ids with "on conflict do nothing", so re-running is safe.

-- ---------------------------------------------------------------------------
-- Modifier groups (topping)
-- ---------------------------------------------------------------------------

insert into public.modifier_groups
  (id, name, description, is_required, min_select, max_select, sort_order)
values
  ('c0000000-0000-4000-8000-000000000001', 'Level Pedas', 'Tingkat kepedasan pilihan pelanggan.', false, 0, 1, 1),
  ('c0000000-0000-4000-8000-000000000002', 'Extra Topping', 'Tambahan lauk atau isian.', false, 0, 3, 2),
  ('c0000000-0000-4000-8000-000000000003', 'Topping Minuman', 'Tambahan isian untuk minuman.', false, 0, 2, 3)
on conflict (id) do nothing;

insert into public.modifiers (id, group_id, name, price, sort_order)
values
  ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Original', 0, 1),
  ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Sedang', 0, 2),
  ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Pedas', 2000, 3),
  ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Extra Pedas', 4000, 4),
  ('d0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', 'Keju', 5000, 1),
  ('d0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000002', 'Telur Ceplok', 4000, 2),
  ('d0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000002', 'Sosis', 6000, 3),
  ('d0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000002', 'Bakso Sapi', 5000, 4),
  ('d0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000003', 'Es Batu', 0, 1),
  ('d0000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000003', 'Jelly', 3000, 2),
  ('d0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000003', 'Boba', 4000, 3)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------

insert into public.products
  (id, category_id, name, description, base_price, sort_order)
values
  (
    'a0000000-0000-4000-8000-000000000001',
    (select id from public.categories where lower(name) = lower('Makanan') limit 1),
    'Nasi Goreng Spesial',
    'Nasi goreng dengan telur dan ayam suwir.',
    25000, 1
  ),
  (
    'a0000000-0000-4000-8000-000000000002',
    (select id from public.categories where lower(name) = lower('Makanan') limit 1),
    'Ayam Geprek',
    'Ayam goreng tepung dengan sambal bawang.',
    22000, 2
  ),
  (
    'a0000000-0000-4000-8000-000000000003',
    (select id from public.categories where lower(name) = lower('Makanan') limit 1),
    'Mie Goreng',
    'Mie goreng dengan sayuran dan telur.',
    20000, 3
  ),
  (
    'a0000000-0000-4000-8000-000000000004',
    (select id from public.categories where lower(name) = lower('Minuman') limit 1),
    'Es Teh Manis',
    'Teh manis dingin dengan es batu.',
    8000, 4
  ),
  (
    'a0000000-0000-4000-8000-000000000005',
    (select id from public.categories where lower(name) = lower('Minuman') limit 1),
    'Kopi Susu Gula Aren',
    'Espresso dengan susu segar dan gula aren.',
    18000, 5
  ),
  (
    'a0000000-0000-4000-8000-000000000006',
    (select id from public.categories where lower(name) = lower('Minuman') limit 1),
    'Air Mineral',
    'Air mineral botol dingin.',
    5000, 6
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Variants
-- ---------------------------------------------------------------------------

insert into public.product_variants (id, product_id, name, price, sort_order)
values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Regular', 25000, 1),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'Jumbo', 32000, 2),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000002', 'Original', 22000, 1),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'Keju', 27000, 2),
  ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000004', 'Regular', 8000, 1),
  ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000004', 'Jumbo', 12000, 2),
  ('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000005', 'Regular', 18000, 1),
  ('b0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000005', 'Large', 23000, 2)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Product <-> modifier groups
-- ---------------------------------------------------------------------------

insert into public.product_modifier_groups (product_id, group_id, sort_order)
values
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 1),
  ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 2),
  ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 1),
  ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 2),
  ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 1),
  ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 2),
  ('a0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000003', 1),
  ('a0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000003', 1)
on conflict (product_id, group_id) do nothing;
