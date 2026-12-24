"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { applyOrderStock } from "@/lib/inventory/stock";
import { UUID_RE } from "@/lib/menu/format";
import { computeOrderCharges } from "@/lib/pos/charges";
import {
  isOrderStatus,
  NEXT_STATUSES,
  type OrderStatus,
} from "@/lib/pos/order";
import { getStoreSettings } from "@/lib/settings/store";
import { createAdminClient } from "@/lib/supabase/admin";

export type FormState = { error?: string; success?: string };

const NO_POS_ACCESS = "Anda tidak punya akses ke halaman kasir.";
const NO_ORDER_ACCESS = "Anda tidak punya akses untuk mengubah pesanan.";
const NO_SESSION_ACCESS = "Anda tidak punya akses untuk mengelola sesi kas.";

function priceFrom(formData: FormData, key: string): number {
  const digits = String(formData.get(key) ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Data tidak valid.";
}

function cleanText(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// Cash sessions
// ---------------------------------------------------------------------------

const openingSchema = z.object({
  openingCash: z
    .number({ error: "Modal awal tidak valid." })
    .int({ error: "Modal awal tidak valid." })
    .min(0, { error: "Modal awal tidak boleh negatif." })
    .max(1_000_000_000, { error: "Modal awal terlalu besar." }),
});

export async function openCashSession(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.paymentsManage)) {
    return { error: NO_SESSION_ACCESS };
  }

  const parsed = openingSchema.safeParse({
    openingCash: priceFrom(formData, "openingCash"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("cash_sessions")
    .select("id")
    .eq("status", "open")
    .maybeSingle();

  if (existing) {
    return { error: "Masih ada sesi kas yang terbuka. Tutup dulu sebelum membuka sesi baru." };
  }

  const { error } = await admin.from("cash_sessions").insert({
    opened_by: session.user.id,
    opened_by_name: session.profile.full_name || session.profile.email || "Kasir",
    opening_cash: parsed.data.openingCash,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Masih ada sesi kas yang terbuka. Tutup dulu sebelum membuka sesi baru." };
    }
    return { error: "Gagal membuka sesi kas. Coba lagi." };
  }

  revalidatePath("/kasir");
  revalidatePath("/kasir/sesi");
  return { success: "Sesi kas dibuka. Silakan mulai transaksi." };
}

const closeSchema = z.object({
  sessionId: z.string().regex(UUID_RE, { error: "Sesi kas tidak valid." }),
  closingCash: z
    .number({ error: "Uang fisik tidak valid." })
    .int({ error: "Uang fisik tidak valid." })
    .min(0, { error: "Uang fisik tidak boleh negatif." })
    .max(1_000_000_000, { error: "Uang fisik terlalu besar." }),
  notes: z
    .string()
    .trim()
    .max(300, { error: "Catatan terlalu panjang." }),
});

export async function closeCashSession(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.paymentsManage)) {
    return { error: NO_SESSION_ACCESS };
  }

  const parsed = closeSchema.safeParse({
    sessionId: String(formData.get("sessionId") ?? ""),
    closingCash: priceFrom(formData, "closingCash"),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("cash_sessions")
    .select("id, status")
    .eq("id", parsed.data.sessionId)
    .maybeSingle();

  if (!target) return { error: "Sesi kas tidak ditemukan." };
  if (target.status !== "open") {
    return { error: "Sesi kas ini sudah ditutup." };
  }

  const { data: updated, error } = await admin
    .from("cash_sessions")
    .update({
      status: "closed",
      closed_by: session.user.id,
      closed_by_name:
        session.profile.full_name || session.profile.email || "Kasir",
      closed_at: new Date().toISOString(),
      closing_cash: parsed.data.closingCash,
      notes: parsed.data.notes || null,
    })
    .eq("id", parsed.data.sessionId)
    .eq("status", "open")
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    return { error: "Gagal menutup sesi kas. Coba lagi." };
  }

  revalidatePath("/kasir");
  revalidatePath("/kasir/sesi");
  revalidatePath("/pesanan");
  redirect(
    `/kasir/sesi?ok=${encodeURIComponent("Sesi kas ditutup.")}`,
  );
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

const orderItemSchema = z.object({
  productId: z.string().regex(UUID_RE, { error: "Produk tidak valid." }),
  variantId: z.string().regex(UUID_RE).nullable(),
  modifierIds: z.array(z.string().regex(UUID_RE)).max(30),
  quantity: z
    .number({ error: "Jumlah tidak valid." })
    .int({ error: "Jumlah tidak valid." })
    .min(1, { error: "Jumlah minimal 1." })
    .max(99, { error: "Jumlah maksimal 99." }),
  note: z.string().trim().max(200).optional(),
});

const orderSchema = z.object({
  items: z
    .array(orderItemSchema)
    .min(1, { error: "Keranjang masih kosong." })
    .max(50, { error: "Terlalu banyak item dalam satu pesanan." }),
  orderType: z.enum(["dine_in", "takeaway"], {
    error: "Jenis pesanan tidak valid.",
  }),
  paymentMethod: z
    .enum(["cash", "qris"], { error: "Metode pembayaran tidak valid." })
    .default("cash"),
  tableNumber: z.string().trim().max(20).optional(),
  customerName: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
  paidAmount: z
    .number({ error: "Uang dibayar tidak valid." })
    .int({ error: "Uang dibayar tidak valid." })
    .min(0, { error: "Uang dibayar tidak boleh negatif." })
    .max(1_000_000_000, { error: "Uang dibayar terlalu besar." }),
});

export type CreateOrderInput = z.input<typeof orderSchema>;
export type CreateOrderResult = { error: string };

type ProductRow = {
  id: string;
  name: string;
  base_price: number;
  is_active: boolean;
  category_id: string | null;
};
type VariantRow = { id: string; product_id: string; name: string; price: number; is_active: boolean };
type GroupRow = {
  id: string;
  name: string;
  is_required: boolean;
  min_select: number;
  max_select: number;
  is_active: boolean;
};
type ModifierRow = { id: string; group_id: string; name: string; price: number; is_active: boolean };
type LinkRow = { product_id: string; group_id: string };

/**
 * Creates a paid cash order for the open cash session.
 * Prices, variants and toppings are re-read from the database so the client
 * cannot send its own prices.
 */
export async function createOrder(
  input: CreateOrderInput,
): Promise<CreateOrderResult> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.posUse)) {
    return { error: NO_POS_ACCESS };
  }

  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const data = parsed.data;

  const admin = createAdminClient();

  const { data: cashSession } = await admin
    .from("cash_sessions")
    .select("id")
    .eq("status", "open")
    .maybeSingle();

  if (!cashSession) {
    return { error: "Sesi kas belum dibuka. Buka sesi kas terlebih dahulu." };
  }

  const productIds = Array.from(new Set(data.items.map((item) => item.productId)));

  const [
    { data: productsData },
    { data: variantsData },
    { data: linksData },
    { data: groupsData },
    { data: modifiersData },
    { data: categoriesData },
    storeSettings,
  ] = await Promise.all([
    admin
      .from("products")
      .select("id, name, base_price, is_active, category_id")
      .in("id", productIds),
    admin
      .from("product_variants")
      .select("id, product_id, name, price, is_active")
      .in("product_id", productIds),
    admin
      .from("product_modifier_groups")
      .select("product_id, group_id")
      .in("product_id", productIds),
    admin
      .from("modifier_groups")
      .select("id, name, is_required, min_select, max_select, is_active"),
    admin
      .from("modifiers")
      .select("id, group_id, name, price, is_active"),
    admin.from("categories").select("id, name"),
    getStoreSettings(admin),
  ]);

  const products = new Map(
    ((productsData ?? []) as ProductRow[]).map((row) => [row.id, row]),
  );

  const categoryNames = new Map(
    ((categoriesData ?? []) as { id: string; name: string }[]).map((row) => [
      row.id,
      row.name,
    ]),
  );
  const variantsByProduct = new Map<string, VariantRow[]>();
  for (const row of (variantsData ?? []) as VariantRow[]) {
    if (!row.is_active) continue;
    const list = variantsByProduct.get(row.product_id) ?? [];
    list.push(row);
    variantsByProduct.set(row.product_id, list);
  }

  const groupsById = new Map<string, GroupRow>();
  for (const row of (groupsData ?? []) as GroupRow[]) {
    if (row.is_active) groupsById.set(row.id, row);
  }

  const modifiersByGroup = new Map<string, ModifierRow[]>();
  for (const row of (modifiersData ?? []) as ModifierRow[]) {
    if (!row.is_active) continue;
    const list = modifiersByGroup.get(row.group_id) ?? [];
    list.push(row);
    modifiersByGroup.set(row.group_id, list);
  }

  const linksByProduct = new Map<string, string[]>();
  for (const row of (linksData ?? []) as LinkRow[]) {
    const list = linksByProduct.get(row.product_id) ?? [];
    list.push(row.group_id);
    linksByProduct.set(row.product_id, list);
  }

  type PricedModifier = { id: string; groupName: string; name: string; price: number };
  type PricedItem = {
    productId: string;
    productName: string;
    categoryName: string | null;
    itemType: "food" | "drink";
    variantId: string | null;
    variantName: string | null;
    unitPrice: number;
    quantity: number;
    modifiersTotal: number;
    lineTotal: number;
    note: string | null;
    modifiers: PricedModifier[];
  };

  const pricedItems: PricedItem[] = [];

  for (const item of data.items) {
    const product = products.get(item.productId);
    if (!product || !product.is_active) {
      return { error: "Ada produk yang tidak tersedia. Muat ulang halaman kasir." };
    }

    const activeVariants = variantsByProduct.get(product.id) ?? [];
    let variantName: string | null = null;
    let unitPrice = Number(product.base_price ?? 0);

    if (activeVariants.length > 0) {
      const variant = activeVariants.find((v) => v.id === item.variantId);
      if (!variant) {
        return { error: `Pilih variasi untuk ${product.name}.` };
      }
      variantName = variant.name;
      unitPrice = Number(variant.price ?? 0);
    } else if (item.variantId) {
      return { error: `Variasi untuk ${product.name} tidak valid.` };
    }

    const linkedGroupIds = linksByProduct.get(product.id) ?? [];
    const allowedModifiers = new Map<string, { row: ModifierRow; group: GroupRow }>();
    for (const groupId of linkedGroupIds) {
      const group = groupsById.get(groupId);
      if (!group) continue;
      const options = modifiersByGroup.get(groupId) ?? [];
      if (options.length === 0) continue;
      for (const option of options) {
        allowedModifiers.set(option.id, { row: option, group });
      }
    }

    const selectedIds = Array.from(new Set(item.modifierIds));
    const chosen: { row: ModifierRow; group: GroupRow }[] = [];
    for (const id of selectedIds) {
      const match = allowedModifiers.get(id);
      if (!match) {
        return { error: `Topping tidak tersedia untuk ${product.name}.` };
      }
      chosen.push(match);
    }

    for (const groupId of linkedGroupIds) {
      const group = groupsById.get(groupId);
      if (!group) continue;
      if ((modifiersByGroup.get(groupId) ?? []).length === 0) continue;
      const count = chosen.filter((entry) => entry.group.id === group.id).length;
      const min = group.is_required
        ? Math.max(1, Number(group.min_select ?? 0))
        : Number(group.min_select ?? 0);
      const max = Number(group.max_select ?? 1);
      if (count < min) {
        return {
          error: `Pilih minimal ${min} pilihan untuk ${group.name} pada ${product.name}.`,
        };
      }
      if (count > max) {
        return {
          error: `Maksimal ${max} pilihan untuk ${group.name} pada ${product.name}.`,
        };
      }
    }

    const modifiers: PricedModifier[] = chosen.map(({ row, group }) => ({
      id: row.id,
      groupName: group.name,
      name: row.name,
      price: Number(row.price ?? 0),
    }));
    const modifiersTotal = modifiers.reduce((sum, entry) => sum + entry.price, 0);
    const quantity = item.quantity;
    const categoryName = product.category_id
      ? categoryNames.get(product.category_id) ?? null
      : null;

    pricedItems.push({
      productId: product.id,
      productName: product.name,
      categoryName,
      itemType:
        categoryName && categoryName.toLowerCase() === "minuman"
          ? "drink"
          : "food",
      variantId: item.variantId,
      variantName,
      unitPrice,
      quantity,
      modifiersTotal,
      lineTotal: (unitPrice + modifiersTotal) * quantity,
      note: cleanText(item.note, 200) || null,
      modifiers,
    });
  }

  const subtotal = pricedItems.reduce((sum, item) => sum + item.lineTotal, 0);
  const charges = computeOrderCharges(subtotal, {
    taxRate: storeSettings.taxRate,
    serviceRate: storeSettings.serviceRate,
  });
  const total = charges.total;
  const paymentMethod = data.paymentMethod;

  if (paymentMethod === "cash" && data.paidAmount < total) {
    return { error: "Uang dibayar kurang dari total tagihan." };
  }

  const paidAmount = paymentMethod === "qris" ? total : data.paidAmount;
  const changeAmount = paymentMethod === "qris" ? 0 : paidAmount - total;

  const { data: orderNumber, error: numberError } = await admin.rpc(
    "next_order_number",
  );
  if (numberError || typeof orderNumber !== "string") {
    return { error: "Gagal membuat nomor pesanan. Coba lagi." };
  }

  const orderId = crypto.randomUUID();
  const cashierName =
    session.profile.full_name || session.profile.email || "Kasir";
  const itemRows = pricedItems.map((item, index) => ({
    id: crypto.randomUUID(),
    order_id: orderId,
    product_id: item.productId,
    product_name: item.productName,
    category_name: item.categoryName,
    item_type: item.itemType,
    variant_id: item.variantId,
    variant_name: item.variantName,
    unit_price: item.unitPrice,
    quantity: item.quantity,
    modifiers_total: item.modifiersTotal,
    line_total: item.lineTotal,
    note: item.note,
    sort_order: index,
  }));

  const modifierRows = pricedItems.flatMap((item, index) =>
    item.modifiers.map((modifier) => ({
      id: crypto.randomUUID(),
      order_item_id: itemRows[index].id,
      modifier_id: modifier.id,
      group_name: modifier.groupName,
      modifier_name: modifier.name,
      price: modifier.price,
    })),
  );

  const { error: orderError } = await admin.from("orders").insert({
    id: orderId,
    order_number: orderNumber,
    cash_session_id: cashSession.id,
    cashier_id: session.user.id,
    cashier_name: cashierName,
    order_type: data.orderType,
    table_number:
      data.orderType === "dine_in" ? cleanText(data.tableNumber, 20) || null : null,
    customer_name: cleanText(data.customerName, 80) || null,
    notes: cleanText(data.notes, 300) || null,
    status: "pending",
    subtotal,
    service_amount: charges.serviceAmount,
    tax_amount: charges.taxAmount,
    total,
    payment_method: paymentMethod,
    paid_amount: paidAmount,
    change_amount: changeAmount,
  });

  if (orderError) {
    return { error: "Gagal menyimpan pesanan. Coba lagi." };
  }

  const { error: itemsError } = await admin.from("order_items").insert(itemRows);
  if (itemsError) {
    await admin.from("orders").delete().eq("id", orderId);
    return { error: "Gagal menyimpan item pesanan. Coba lagi." };
  }

  if (modifierRows.length > 0) {
    const { error: modifiersError } = await admin
      .from("order_item_modifiers")
      .insert(modifierRows);
    if (modifiersError) {
      await admin.from("orders").delete().eq("id", orderId);
      return { error: "Gagal menyimpan topping pesanan. Coba lagi." };
    }
  }

  await applyOrderStock(admin, {
    orderId,
    orderNumber,
    direction: "deduct",
    userId: session.user.id,
    userName: cashierName,
  });

  revalidatePath("/kasir");
  revalidatePath("/kasir/sesi");
  revalidatePath("/pesanan");
  revalidatePath("/dashboard");
  revalidatePath("/inventaris");

  redirect(`/kasir/struk/${orderId}?baru=1`);
}

export async function updateOrderStatus(formData: FormData) {
  const session = await getSession();
  const orderId = String(formData.get("orderId") ?? "");
  const path = UUID_RE.test(orderId) ? `/pesanan/${orderId}` : "/pesanan";
  if (!UUID_RE.test(orderId)) {
    redirect(`/pesanan?error=${encodeURIComponent("Pesanan tidak valid.")}`);
  }

  const next = String(formData.get("status") ?? "");
  if (!isOrderStatus(next)) {
    redirect(`${path}?error=${encodeURIComponent("Status tidak valid.")}`);
  }

  const isRefund = next === "refunded";
  const isCancel = next === "cancelled";
  const requiredPermission = isRefund
    ? PERMISSIONS.ordersRefund
    : PERMISSIONS.ordersManage;

  if (!session?.permissions.includes(requiredPermission)) {
    redirect(
      `${path}?error=${encodeURIComponent(
        isRefund
          ? "Anda tidak punya akses untuk merefund pesanan."
          : NO_ORDER_ACCESS,
      )}`,
    );
  }

  const reason = String(formData.get("reason") ?? "").trim();
  if (isRefund || isCancel) {
    if (reason.length < 3 || reason.length > 300) {
      redirect(
        `${path}?error=${encodeURIComponent("Alasan wajib diisi (3–300 karakter).")}`,
      );
    }
  }

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select("id, status, order_number, total")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) {
    redirect(`/pesanan?error=${encodeURIComponent("Pesanan tidak ditemukan.")}`);
  }

  const current = order.status as OrderStatus;
  const orderNumber = (order.order_number as string) || orderId;
  const actorName =
    session.profile.full_name || session.profile.email || "Pengguna";

  if (isRefund) {
    if (current !== "completed") {
      redirect(
        `${path}?error=${encodeURIComponent("Hanya pesanan yang sudah selesai yang dapat direfund.")}`,
      );
    }

    const refundAmount = Number(order.total ?? 0);
    const now = new Date().toISOString();
    const { data: updated, error } = await admin
      .from("orders")
      .update({
        status: "refunded",
        refund_amount: refundAmount,
        refund_reason: reason,
        refunded_at: now,
        refunded_by: session.user.id,
        refunded_by_name: actorName,
      })
      .eq("id", orderId)
      .eq("status", current)
      .select("id")
      .maybeSingle();

    if (error || !updated) {
      redirect(
        `${path}?error=${encodeURIComponent("Gagal memproses refund. Muat ulang halaman lalu coba lagi.")}`,
      );
    }

    const { error: auditError } = await admin.from("order_audit_logs").insert({
      order_id: orderId,
      order_number: orderNumber,
      action: "refund",
      previous_status: current,
      new_status: "refunded",
      amount: refundAmount,
      reason,
      actor_id: session.user.id,
      actor_name: actorName,
    });
    if (auditError) {
      redirect(
        `${path}?error=${encodeURIComponent("Refund tersimpan, tetapi jejak audit gagal dicatat.")}`,
      );
    }

    await applyOrderStock(admin, {
      orderId,
      orderNumber,
      direction: "restore",
      userId: session.user.id,
      userName: actorName,
      note: `Refund pesanan ${orderNumber}`,
    });

    revalidatePath("/inventaris");
    revalidatePath("/pesanan");
    revalidatePath(path);
    revalidatePath("/kasir/sesi");
    revalidatePath("/kasir/struk", "layout");
    revalidatePath("/laporan");
    revalidatePath("/dashboard");
    redirect(
      `${path}?ok=${encodeURIComponent(`Pesanan ${orderNumber} berhasil direfund dan stok bahan dikembalikan.`)}`,
    );
  }

  if (!NEXT_STATUSES[current].includes(next)) {
    redirect(
      `${path}?error=${encodeURIComponent("Status pesanan ini tidak bisa diubah ke status tersebut.")}`,
    );
  }

  const now = new Date().toISOString();
  const update: Record<string, unknown> = { status: next };
  if (isCancel) {
    update.cancelled_at = now;
    update.cancel_reason = reason;
    update.cancelled_by = session.user.id;
    update.cancelled_by_name = actorName;
  }

  const { data: updated, error } = await admin
    .from("orders")
    .update(update)
    .eq("id", orderId)
    .eq("status", current)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    redirect(
      `${path}?error=${encodeURIComponent("Gagal mengubah status pesanan. Coba lagi.")}`,
    );
  }

  if (isCancel) {
    const { error: auditError } = await admin.from("order_audit_logs").insert({
      order_id: orderId,
      order_number: orderNumber,
      action: "cancel",
      previous_status: current,
      new_status: "cancelled",
      amount: 0,
      reason,
      actor_id: session.user.id,
      actor_name: actorName,
    });
    if (auditError) {
      redirect(
        `${path}?error=${encodeURIComponent("Pembatalan tersimpan, tetapi jejak audit gagal dicatat.")}`,
      );
    }

    await applyOrderStock(admin, {
      orderId,
      orderNumber,
      direction: "restore",
      userId: session.user.id,
      userName: actorName,
      note: `Pembatalan pesanan ${orderNumber}`,
    });
    revalidatePath("/inventaris");
  }

  revalidatePath("/pesanan");
  revalidatePath(path);
  revalidatePath("/kasir/sesi");
  revalidatePath("/laporan");
  revalidatePath("/dashboard");
  redirect(
    `${path}?ok=${encodeURIComponent(`Status pesanan menjadi ${isCancel ? "dibatalkan" : "diperbarui"}.`)}`,
  );
}
