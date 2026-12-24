-- Phase 6: report access (RLS), performance indexes for reports

-- ---------------------------------------------------------------------------
-- Reports need read access to orders, order items, and cash sessions.
-- Keep the existing permissions and add reports.view.
-- ---------------------------------------------------------------------------

drop policy if exists "cash_sessions readable with payments or orders" on public.cash_sessions;
create policy "cash_sessions readable with payments or orders"
  on public.cash_sessions for select to authenticated
  using (
    public.has_permission('payments.manage')
    or public.has_permission('orders.view')
    or public.has_permission('reports.view')
  );

drop policy if exists "orders readable with orders.view or pos.use" on public.orders;
create policy "orders readable with orders.view or pos.use"
  on public.orders for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
    or public.has_permission('reports.view')
  );

drop policy if exists "order_items readable with orders.view or pos.use" on public.order_items;
create policy "order_items readable with orders.view or pos.use"
  on public.order_items for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
    or public.has_permission('reports.view')
  );

drop policy if exists "order_item_modifiers readable with orders.view or pos.use" on public.order_item_modifiers;
create policy "order_item_modifiers readable with orders.view or pos.use"
  on public.order_item_modifiers for select to authenticated
  using (
    public.has_permission('orders.view')
    or public.has_permission('pos.use')
    or public.has_permission('reports.view')
  );

-- ---------------------------------------------------------------------------
-- Covering indexes for report range queries and aggregations.
-- ---------------------------------------------------------------------------

create index if not exists orders_report_idx
  on public.orders (created_at desc)
  include (status, total, payment_method, cash_session_id);

create index if not exists order_items_report_idx
  on public.order_items (order_id)
  include (product_name, category_name, item_type, quantity, line_total);

create index if not exists cash_sessions_report_idx
  on public.cash_sessions (opened_at desc)
  include (status, opening_cash, closing_cash);

create index if not exists stock_movements_reference_id_idx
  on public.stock_movements (reference_id)
  where reference_id is not null;
