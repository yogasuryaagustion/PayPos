-- Audit history page permission and read access

insert into public.permissions (id, name, description) values
  ('audit.view', 'Lihat riwayat audit', 'Melihat semua pembatalan dan refund pesanan.')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description;

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'audit.view'),
  ('manager', 'audit.view')
on conflict do nothing;

-- Only roles with audit.view may read the audit trail. Writes stay restricted
-- to server actions using the service-role client.
drop policy if exists "order_audit_logs readable with orders.view" on public.order_audit_logs;
drop policy if exists "order_audit_logs readable with audit.view" on public.order_audit_logs;
create policy "order_audit_logs readable with audit.view"
  on public.order_audit_logs for select to authenticated
  using (public.has_permission('audit.view'));

grant select on public.order_audit_logs to authenticated;
revoke insert, update, delete on public.order_audit_logs from authenticated, anon;
revoke all on public.order_audit_logs from anon;
