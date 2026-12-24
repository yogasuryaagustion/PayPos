"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/menu/format";
import {
  isOrderStatus,
  NEXT_STATUSES,
  type OrderStatus,
} from "@/lib/pos/order";
import { createAdminClient } from "@/lib/supabase/admin";

export type KitchenFormState = { error?: string; success?: string };

const NO_KITCHEN_ACCESS = "Anda tidak punya akses untuk memproses pesanan dapur.";
const NO_ORDER_ACCESS = "Anda tidak punya akses untuk mengubah status pesanan.";

/** Statuses the kitchen screen may move an order to. */
const KITCHEN_NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending: ["preparing"],
  preparing: ["ready"],
  ready: ["completed"],
  completed: [],
  refunded: [],
  cancelled: [],
};

const statusSchema = z.object({
  orderId: z.string().regex(UUID_RE, { error: "Pesanan tidak valid." }),
  status: z.string(),
});

/**
 * Moves an order to the next preparation step.
 * Allowed for kitchen staff (kitchen.view) or order managers (orders.manage).
 */
export async function updateKitchenStatus(
  _prev: KitchenFormState,
  formData: FormData,
): Promise<KitchenFormState> {
  const session = await getSession();
  const canKitchen = Boolean(
    session?.permissions.includes(PERMISSIONS.kitchenView),
  );
  const canManageOrders = Boolean(
    session?.permissions.includes(PERMISSIONS.ordersManage),
  );
  if (!session || (!canKitchen && !canManageOrders)) {
    return { error: canKitchen ? NO_KITCHEN_ACCESS : NO_ORDER_ACCESS };
  }

  const parsed = statusSchema.safeParse({
    orderId: String(formData.get("orderId") ?? ""),
    status: String(formData.get("status") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }
  if (!isOrderStatus(parsed.data.status)) {
    return { error: "Status tidak valid." };
  }

  const next = parsed.data.status;
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, status")
    .eq("id", parsed.data.orderId)
    .maybeSingle();

  if (!order) return { error: "Pesanan tidak ditemukan." };

  const current = order.status as OrderStatus;
  if (
    current === "cancelled" ||
    current === "refunded" ||
    !KITCHEN_NEXT[current].includes(next)
  ) {
    return {
      error: "Status pesanan ini sudah berubah. Muat ulang layar dapur.",
    };
  }
  if (!NEXT_STATUSES[current].includes(next)) {
    return { error: "Status pesanan ini tidak bisa diubah ke status tersebut." };
  }

  const { error } = await admin
    .from("orders")
    .update({ status: next })
    .eq("id", order.id)
    .eq("status", current);

  if (error) return { error: "Gagal mengubah status pesanan. Coba lagi." };

  revalidatePath("/dapur");
  revalidatePath("/pesanan");
  revalidatePath(`/pesanan/${order.id}`);
  revalidatePath("/kasir/sesi");
  revalidatePath("/dashboard");

  const messages: Record<OrderStatus, string> = {
    pending: "Pesanan menunggu.",
    preparing: "Pesanan mulai diproses.",
    ready: "Pesanan siap disajikan.",
    completed: "Pesanan selesai.",
    refunded: "Pesanan direfund.",
    cancelled: "Pesanan dibatalkan.",
  };
  return { success: messages[next] };
}
