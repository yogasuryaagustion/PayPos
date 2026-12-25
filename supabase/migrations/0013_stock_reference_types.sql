-- Allow stock movements from purchases and stock opname.
alter table public.stock_movements drop constraint if exists stock_movements_reference_type_check;
alter table public.stock_movements
  add constraint stock_movements_reference_type_check
  check (reference_type in ('manual', 'order', 'purchase', 'opname'));
