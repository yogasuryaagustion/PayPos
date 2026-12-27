import type { SupabaseClient } from "@supabase/supabase-js";

export type AuditAction =
  | "cancel"
  | "refund"
  | "menu"
  | "price"
  | "stock"
  | "cash"
  | "discount"
  | "voucher"
  | "payment"
  | "user"
  | "settings"
  | "expense";

export type AuditInput = {
  action: AuditAction;
  actorId?: string | null;
  actorName: string;
  reason: string;
  amount?: number;
  orderId?: string | null;
  orderNumber?: string | null;
  previousStatus?: string | null;
  newStatus?: string | null;
  entityType?: string | null;
  entityLabel?: string | null;
  details?: Record<string, unknown> | null;
};

/**
 * Writes one audit row for a sensitive action. Logging failures never throw:
 * the action has already succeeded, so the caller may report a warning.
 */
export async function writeAuditLog(client: SupabaseClient, input: AuditInput) {
  const { error } = await client.from("order_audit_logs").insert({
    action: input.action,
    order_id: input.orderId ?? null,
    order_number: input.orderNumber ?? null,
    previous_status: input.previousStatus ?? null,
    new_status: input.newStatus ?? null,
    amount: Math.round(Number(input.amount ?? 0)),
    reason: input.reason.slice(0, 300),
    actor_id: input.actorId ?? null,
    actor_name: input.actorName.slice(0, 120),
    entity_type: input.entityType ?? null,
    entity_label: input.entityLabel ? input.entityLabel.slice(0, 160) : null,
    details: input.details ?? null,
  });
  if (error) {
    console.error("Gagal menulis jejak audit:", error.message);
  }
  return !error;
}

export function actorLabel(profile: {
  full_name?: string | null;
  email?: string | null;
}) {
  return profile.full_name || profile.email || "Pengguna";
}
