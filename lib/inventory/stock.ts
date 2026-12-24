import type { SupabaseClient } from "@supabase/supabase-js";
import { roundQuantity } from "./format";

export type StockDirection = "deduct" | "restore";

/**
 * Deducts ingredient usage for a new order, or restores it when the order is
 * cancelled or refunded. Usage comes from the product recipes and the order
 * quantities. Restoring is skipped if the order already has a restore
 * movement, so retries do not add stock twice.
 * Best-effort: callers ignore failures so the order itself is not lost.
 */
export async function applyOrderStock(
  admin: SupabaseClient,
  input: {
    orderId: string;
    orderNumber: string;
    direction: StockDirection;
    userId: string;
    userName: string;
    note?: string;
  },
) {
  const { orderId, orderNumber, direction, userId, userName, note } = input;

  const { data: itemRows } = await admin
    .from("order_items")
    .select("product_id, quantity")
    .eq("order_id", orderId);

  if (direction === "restore") {
    const { data: existingRestore } = await admin
      .from("stock_movements")
      .select("id")
      .eq("reference_type", "order")
      .eq("reference_id", orderId)
      .eq("movement_type", "in")
      .limit(1);
    if (existingRestore && existingRestore.length > 0) return;
  }

  const quantityByProduct = new Map<string, number>();
  for (const row of itemRows ?? []) {
    const productId = row.product_id as string | null;
    if (!productId) continue;
    quantityByProduct.set(
      productId,
      (quantityByProduct.get(productId) ?? 0) + Number(row.quantity ?? 0),
    );
  }

  const productIds = Array.from(quantityByProduct.keys());
  if (productIds.length === 0) return;

  const { data: recipeRows } = await admin
    .from("product_recipe_items")
    .select("product_id, inventory_item_id, quantity")
    .in("product_id", productIds);

  const usage = new Map<string, number>();
  for (const row of recipeRows ?? []) {
    const portions = quantityByProduct.get(row.product_id as string) ?? 0;
    const amount = Number(row.quantity ?? 0) * portions;
    if (amount <= 0) continue;
    const itemId = row.inventory_item_id as string;
    usage.set(itemId, (usage.get(itemId) ?? 0) + amount);
  }
  if (usage.size === 0) return;

  const itemIds = Array.from(usage.keys());
  const { data: inventoryRows } = await admin
    .from("inventory_items")
    .select("id, stock")
    .in("id", itemIds);

  const movements: Record<string, unknown>[] = [];
  for (const row of inventoryRows ?? []) {
    const itemId = row.id as string;
    const amount = roundQuantity(usage.get(itemId) ?? 0);
    if (amount <= 0) continue;

    const delta = direction === "deduct" ? -amount : amount;
    const stockAfter = roundQuantity(Number(row.stock ?? 0) + delta);

    await admin
      .from("inventory_items")
      .update({ stock: stockAfter })
      .eq("id", itemId);

    movements.push({
      inventory_item_id: itemId,
      movement_type: direction === "deduct" ? "out" : "in",
      quantity: delta,
      stock_after: stockAfter,
      note:
        direction === "deduct"
          ? `Pemakaian resep pesanan ${orderNumber}`
          : note ?? `Pembatalan pesanan ${orderNumber}`,
      reference_type: "order",
      reference_id: orderId,
      reference_label: orderNumber,
      created_by: userId,
      created_by_name: userName,
    });
  }

  if (movements.length > 0) {
    await admin.from("stock_movements").insert(movements);
  }
}
