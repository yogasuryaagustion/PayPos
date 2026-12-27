"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import {
  computeVoucherDiscount,
  isDiscountType,
  type DiscountType,
} from "@/lib/discounts/calc";
import { applyOrderStock } from "@/lib/inventory/stock";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { getMenuStockAlerts } from "@/lib/menu/stock-alerts";
import {
  cashMovementEffect,
  isCashMovementType,
  summarizeCashMovements,
} from "@/lib/pos/cash";
import { computeOrderCharges } from "@/lib/pos/charges";
import {
  isOrderStatus,
  NEXT_STATUSES,
  PAYMENT_STATUS_LABEL,
  type OrderPaymentMethod,
  type OrderStatus,
  type PaymentMethod,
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

function actorLabel(profile: {
  full_name?: string | null;
  email?: string | null;
}) {
  return profile.full_name || profile.email || "Pengguna";
}

function paymentMethodLabel(method: string) {
  return method === "qris" ? "QRIS" : "Tunai";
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

  const { data: createdSession, error } = await admin
    .from("cash_sessions")
    .insert({
      opened_by: session.user.id,
      opened_by_name: actorLabel(session.profile),
      opening_cash: parsed.data.openingCash,
    })
    .select("id")
    .single();

  if (error || !createdSession) {
    if (error?.code === "23505") {
      return { error: "Masih ada sesi kas yang terbuka. Tutup dulu sebelum membuka sesi baru." };
    }
    return { error: "Gagal membuka sesi kas. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "cash",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Sesi kas dibuka dengan modal awal ${formatRupiah(parsed.data.openingCash)}.`,
    amount: parsed.data.openingCash,
    entityType: "cash_session",
    entityLabel: "Sesi kas",
    details: { sessionId: createdSession.id, openingCash: parsed.data.openingCash },
  });

  revalidatePath("/kasir");
  revalidatePath("/kasir/sesi");
  return { success: "Sesi kas dibuka. Silakan mulai transaksi." };
}

const cashMovementSchema = z.object({
  sessionId: z.string().regex(UUID_RE, { error: "Sesi kas tidak valid." }),
  type: z
    .string()
    .refine(isCashMovementType, { error: "Jenis kas tidak valid." }),
  amount: z
    .number({ error: "Nominal tidak valid." })
    .int({ error: "Nominal tidak valid." })
    .min(1, { error: "Nominal minimal Rp 1." })
    .max(1_000_000_000, { error: "Nominal terlalu besar." }),
  note: z
    .string()
    .trim()
    .min(2, { error: "Catatan wajib diisi (minimal 2 karakter)." })
    .max(200, { error: "Catatan terlalu panjang." }),
});

/** Records cash in, cash out, or a deposit during the open cash session. */
export async function addCashMovement(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.paymentsManage)) {
    return { error: NO_SESSION_ACCESS };
  }

  const parsed = cashMovementSchema.safeParse({
    sessionId: String(formData.get("sessionId") ?? ""),
    type: String(formData.get("type") ?? ""),
    amount: priceFrom(formData, "amount"),
    note: String(formData.get("note") ?? ""),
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
    return { error: "Sesi kas ini sudah ditutup. Kas tidak bisa diubah." };
  }

  const type = parsed.data.type;
  const { error } = await admin.from("cash_movements").insert({
    cash_session_id: parsed.data.sessionId,
    movement_type: type,
    amount: parsed.data.amount,
    note: parsed.data.note,
    created_by: session.user.id,
    created_by_name: actorLabel(session.profile),
  });
  if (error) return { error: "Gagal mencatat pergerakan kas. Coba lagi." };

  const labels = { in: "Kas masuk", out: "Kas keluar", deposit: "Setoran" } as const;
  await writeAuditLog(admin, {
    action: "cash",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `${labels[type]} ${formatRupiah(parsed.data.amount)}: ${parsed.data.note}`,
    amount: parsed.data.amount,
    entityType: "cash_session",
    entityLabel: "Sesi kas",
    details: {
      sessionId: parsed.data.sessionId,
      type,
      effect: cashMovementEffect(type, parsed.data.amount),
      note: parsed.data.note,
    },
  });

  revalidatePath("/kasir/sesi");
  revalidatePath("/laporan");
  revalidatePath("/dashboard");
  return {
    success: `${labels[type]} ${formatRupiah(parsed.data.amount)} dicatat.`,
  };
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
    .select("id, status, opening_cash")
    .eq("id", parsed.data.sessionId)
    .maybeSingle();

  if (!target) return { error: "Sesi kas tidak ditemukan." };
  if (target.status !== "open") {
    return { error: "Sesi kas ini sudah ditutup." };
  }

  // Compute expected drawer cash from cash payments and cash movements.
  const [{ data: sessionOrders }, { data: movements }] = await Promise.all([
    admin
      .from("orders")
      .select("id, status")
      .eq("cash_session_id", parsed.data.sessionId),
    admin
      .from("cash_movements")
      .select("movement_type, amount")
      .eq("cash_session_id", parsed.data.sessionId),
  ]);
  const validOrderIds = (sessionOrders ?? [])
    .filter((row) => row.status !== "cancelled" && row.status !== "refunded")
    .map((row) => row.id as string);
  let cashSales = 0;
  if (validOrderIds.length > 0) {
    const { data: paymentRows } = await admin
      .from("order_payments")
      .select("amount")
      .in("order_id", validOrderIds)
      .eq("payment_method", "cash");
    cashSales = (paymentRows ?? []).reduce(
      (sum, row) => sum + Number(row.amount ?? 0),
      0,
    );
  }
  const movementSummary = summarizeCashMovements(
    (movements ?? []).map((row) => ({
      movement_type: String(row.movement_type ?? ""),
      amount: Number(row.amount ?? 0),
    })),
  );
  const expectedCash =
    Number(target.opening_cash ?? 0) + cashSales + movementSummary.net;
  const closeDifference = parsed.data.closingCash - expectedCash;

  const { data: updated, error } = await admin
    .from("cash_sessions")
    .update({
      status: "closed",
      closed_by: session.user.id,
      closed_by_name: actorLabel(session.profile),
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

  const differenceText =
    closeDifference === 0
      ? "pas"
      : closeDifference > 0
        ? `lebih ${formatRupiah(closeDifference)}`
        : `kurang ${formatRupiah(Math.abs(closeDifference))}`;
  await writeAuditLog(admin, {
    action: "cash",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Sesi kas ditutup. Uang fisik ${formatRupiah(parsed.data.closingCash)}, seharusnya ${formatRupiah(expectedCash)}, selisih ${differenceText}.${parsed.data.notes ? ` Catatan: ${parsed.data.notes}` : ""}`,
    amount: parsed.data.closingCash,
    entityType: "cash_session",
    entityLabel: "Sesi kas",
    details: {
      sessionId: parsed.data.sessionId,
      openingCash: Number(target.opening_cash ?? 0),
      cashSales,
      cashMovementsNet: movementSummary.net,
      cashIn: movementSummary.cashIn,
      cashOut: movementSummary.cashOut,
      deposit: movementSummary.deposit,
      expectedCash,
      closingCash: parsed.data.closingCash,
      difference: closeDifference,
      notes: parsed.data.notes || null,
    },
  });

  revalidatePath("/kasir");
  revalidatePath("/kasir/sesi");
  revalidatePath("/pesanan");
  revalidatePath("/laporan");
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
  /** Split or partial payment parts. When omitted, paymentMethod + paidAmount are used. */
  paymentParts: z
    .array(
      z.object({
        method: z.enum(["cash", "qris"], {
          error: "Metode pembayaran tidak valid.",
        }),
        amount: z
          .number({ error: "Nominal pembayaran tidak valid." })
          .int({ error: "Nominal pembayaran tidak valid." })
          .min(0, { error: "Nominal pembayaran tidak boleh negatif." })
          .max(1_000_000_000, { error: "Nominal pembayaran terlalu besar." }),
      }),
    )
    .max(4)
    .optional(),
  voucherCode: z.string().trim().max(40).optional(),
  manualDiscount: z
    .number({ error: "Diskon manual tidak valid." })
    .int({ error: "Diskon manual tidak valid." })
    .min(0, { error: "Diskon manual tidak boleh negatif." })
    .max(1_000_000_000, { error: "Diskon manual terlalu besar." })
    .optional(),
  discountReason: z.string().trim().max(200).optional(),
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

  const stockAlerts = await getMenuStockAlerts(admin);
  const blockedAlert = stockAlerts.find((alert) =>
    productIds.includes(alert.productId),
  );
  if (blockedAlert) {
    const missing = blockedAlert.ingredients
      .map((ingredient) => ingredient.name)
      .join(", ");
    return {
      error: `Bahan resep habis untuk ${blockedAlert.productName} (${missing}). Isi stok bahan terlebih dahulu atau muat ulang halaman kasir.`,
    };
  }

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
  const actor = actorLabel(session.profile);

  // Discount: voucher code first, otherwise a manual discount with approval.
  let discountAmount = 0;
  let discountType: "manual" | "voucher" | null = null;
  let voucherId: string | null = null;
  let voucherCode: string | null = null;
  let discountReason: string | null = null;
  let discountApprovedBy: string | null = null;
  let discountApprovedByName: string | null = null;

  const requestedVoucher = cleanText(data.voucherCode, 40).toUpperCase();
  if (requestedVoucher) {
    const { data: voucher } = await admin
      .from("vouchers")
      .select(
        "id, code, name, discount_type, discount_value, min_purchase, max_discount, starts_at, ends_at, usage_limit, is_active",
      )
      .ilike("code", requestedVoucher)
      .maybeSingle();

    if (!voucher) return { error: "Kode voucher tidak ditemukan." };
    if (!voucher.is_active) return { error: "Voucher ini sedang nonaktif." };

    const now = Date.now();
    if (
      voucher.starts_at &&
      new Date(voucher.starts_at as string).getTime() > now
    ) {
      return { error: "Voucher ini belum berlaku." };
    }
    if (
      voucher.ends_at &&
      new Date(voucher.ends_at as string).getTime() < now
    ) {
      return { error: "Voucher ini sudah kedaluwarsa." };
    }

    if (voucher.usage_limit !== null && voucher.usage_limit !== undefined) {
      const { data: usedRows } = await admin
        .from("orders")
        .select("status")
        .eq("voucher_id", voucher.id);
      const usageCount = (usedRows ?? []).filter(
        (row) => row.status !== "cancelled" && row.status !== "refunded",
      ).length;
      if (usageCount >= Number(voucher.usage_limit)) {
        return { error: "Kuota pemakaian voucher sudah habis." };
      }
    }

    if (subtotal < Number(voucher.min_purchase ?? 0)) {
      return {
        error: `Voucher ${voucher.code} berlaku untuk pembelian minimal ${formatRupiah(Number(voucher.min_purchase ?? 0))}.`,
      };
    }

    const ruleType: DiscountType = isDiscountType(voucher.discount_type)
      ? voucher.discount_type
      : "fixed";
    const voucherDiscount = computeVoucherDiscount(subtotal, {
      discount_type: ruleType,
      discount_value: Number(voucher.discount_value ?? 0),
      min_purchase: Number(voucher.min_purchase ?? 0),
      max_discount:
        voucher.max_discount === null || voucher.max_discount === undefined
          ? null
          : Number(voucher.max_discount),
    });
    if (voucherDiscount <= 0) {
      return { error: "Voucher tidak menghasilkan diskon untuk pesanan ini." };
    }

    discountAmount = voucherDiscount;
    discountType = "voucher";
    voucherId = voucher.id as string;
    voucherCode = (voucher.code as string) || requestedVoucher;
    discountReason = `Voucher ${voucherCode} — ${voucher.name as string}`;
  } else if (data.manualDiscount && data.manualDiscount > 0) {
    if (!session.permissions.includes(PERMISSIONS.discountsApprove)) {
      return { error: "Anda tidak punya akses untuk memberi diskon manual." };
    }
    if (data.manualDiscount > subtotal) {
      return { error: "Diskon manual tidak boleh melebihi subtotal." };
    }
    const manualReason = cleanText(data.discountReason, 200);
    if (manualReason.length < 3) {
      return {
        error: "Alasan diskon manual wajib diisi (minimal 3 karakter).",
      };
    }
    discountAmount = Math.round(data.manualDiscount);
    discountType = "manual";
    discountReason = manualReason;
    discountApprovedBy = session.user.id;
    discountApprovedByName = actor;
  }

  const charges = computeOrderCharges(
    subtotal,
    {
      taxRate: storeSettings.taxRate,
      serviceRate: storeSettings.serviceRate,
    },
    discountAmount,
  );
  discountAmount = charges.discountAmount;
  const total = charges.total;

  // Payment: full cash/QRIS, split across methods, or a partial payment (deposit).
  const requestedParts = (data.paymentParts ?? []).filter(
    (part) => part.amount > 0,
  );
  const usingParts = requestedParts.length > 0;
  let cashTendered = 0;
  let qrisTendered = 0;
  if (usingParts) {
    for (const part of requestedParts) {
      if (part.method === "cash") cashTendered += part.amount;
      else qrisTendered += part.amount;
    }
  } else if (data.paymentMethod === "qris") {
    qrisTendered = total;
  } else {
    if (data.paidAmount < total) {
      return { error: "Uang dibayar kurang dari total tagihan." };
    }
    cashTendered = data.paidAmount;
  }

  if (qrisTendered > total) {
    return { error: "Nominal QRIS melebihi total tagihan." };
  }
  const qrisApplied = qrisTendered;
  const remainingForCash = Math.max(0, total - qrisApplied);
  if (cashTendered > 0 && remainingForCash === 0) {
    return {
      error: "Total tagihan sudah tertutup QRIS. Kosongkan nominal tunai.",
    };
  }
  const cashApplied = Math.min(cashTendered, remainingForCash);
  const changeAmount = Math.max(0, cashTendered - cashApplied);
  const amountPaid = Math.min(total, qrisApplied + cashApplied);
  const tenderedTotal = qrisTendered + cashTendered;

  if (total > 0 && amountPaid <= 0) {
    return { error: "Masukkan nominal pembayaran tunai atau QRIS." };
  }

  const paymentStatus: "unpaid" | "partial" | "paid" =
    amountPaid >= total ? "paid" : amountPaid > 0 ? "partial" : "unpaid";
  const paymentMethodStored: OrderPaymentMethod =
    qrisApplied > 0 && cashApplied > 0
      ? "split"
      : qrisApplied > 0
        ? "qris"
        : "cash";
  const paymentRows = [
    ...(qrisApplied > 0
      ? [{ method: "qris" as PaymentMethod, amount: qrisApplied }]
      : []),
    ...(cashApplied > 0
      ? [{ method: "cash" as PaymentMethod, amount: cashApplied }]
      : []),
  ];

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
    discount_amount: discountAmount,
    discount_type: discountType,
    voucher_id: voucherId,
    voucher_code: voucherCode,
    discount_reason: discountReason,
    discount_approved_by: discountApprovedBy,
    discount_approved_by_name: discountApprovedByName,
    payment_method: paymentMethodStored,
    paid_amount: tenderedTotal,
    change_amount: changeAmount,
    amount_paid: amountPaid,
    payment_status: paymentStatus,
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

  if (paymentRows.length > 0) {
    const { error: paymentError } = await admin.from("order_payments").insert(
      paymentRows.map((row) => ({
        order_id: orderId,
        amount: row.amount,
        payment_method: row.method,
        paid_at: new Date().toISOString(),
        cashier_id: session.user.id,
        cashier_name: cashierName,
        note: "Pembayaran awal",
      })),
    );
    if (paymentError) {
      await admin.from("orders").delete().eq("id", orderId);
      return { error: "Gagal menyimpan pembayaran pesanan. Coba lagi." };
    }
  }

  if (discountAmount > 0) {
    await writeAuditLog(admin, {
      action: "discount",
      actorId: session.user.id,
      actorName: actor,
      reason: discountReason ?? `Diskon ${formatRupiah(discountAmount)}`,
      amount: discountAmount,
      orderId,
      orderNumber,
      newStatus: "pending",
      entityType: "order",
      entityLabel: orderNumber,
      details: {
        discountType,
        voucherCode,
        approvedBy: discountApprovedByName,
        subtotal,
        discountAmount,
        total,
      },
    });
  }

  if (paymentStatus !== "paid" || paymentMethodStored === "split") {
    await writeAuditLog(admin, {
      action: "payment",
      actorId: session.user.id,
      actorName: actor,
      reason: `Pembayaran awal ${orderNumber}: ${paymentRows
        .map((row) => `${paymentMethodLabel(row.method)} ${formatRupiah(row.amount)}`)
        .join(" + ")}. Status ${PAYMENT_STATUS_LABEL[paymentStatus]}.`,
      amount: amountPaid,
      orderId,
      orderNumber,
      newStatus: "pending",
      entityType: "order",
      entityLabel: orderNumber,
      details: {
        paymentStatus,
        amountPaid,
        total,
        remaining: Math.max(0, total - amountPaid),
        changeAmount,
        payments: paymentRows,
      },
    });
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
  revalidatePath("/dapur");
  revalidatePath("/laporan");
  revalidatePath("/diskon");

  redirect(`/kasir/struk/${orderId}?baru=1`);
}

const addPaymentSchema = z.object({
  orderId: z.string().regex(UUID_RE, { error: "Pesanan tidak valid." }),
  method: z.enum(["cash", "qris"], {
    error: "Metode pembayaran tidak valid.",
  }),
  amount: z
    .number({ error: "Nominal tidak valid." })
    .int({ error: "Nominal tidak valid." })
    .min(1, { error: "Nominal minimal Rp 1." })
    .max(1_000_000_000, { error: "Nominal terlalu besar." }),
});

/** Adds a later payment (settlement or additional split part) to an order. */
export async function addOrderPayment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.paymentsManage)) {
    return { error: "Anda tidak punya akses untuk mencatat pembayaran." };
  }

  const parsed = addPaymentSchema.safeParse({
    orderId: String(formData.get("orderId") ?? ""),
    method: String(formData.get("method") ?? ""),
    amount: priceFrom(formData, "amount"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .select(
      "id, order_number, status, total, amount_paid, change_amount, paid_amount, payment_method",
    )
    .eq("id", parsed.data.orderId)
    .maybeSingle();

  if (!order) return { error: "Pesanan tidak ditemukan." };
  if (order.status === "cancelled" || order.status === "refunded") {
    return { error: "Pesanan yang dibatalkan atau direfund tidak bisa dibayar." };
  }

  const total = Number(order.total ?? 0);
  const alreadyPaid = Number(order.amount_paid ?? 0);
  const remaining = Math.max(0, total - alreadyPaid);
  if (remaining <= 0) return { error: "Pesanan ini sudah lunas." };

  const method = parsed.data.method;
  const tendered = parsed.data.amount;
  if (method === "qris" && tendered > remaining) {
    return {
      error: `Nominal QRIS melebihi sisa tagihan (${formatRupiah(remaining)}).`,
    };
  }
  const applied = method === "cash" ? Math.min(tendered, remaining) : tendered;
  const change = method === "cash" ? tendered - applied : 0;
  const newPaid = alreadyPaid + applied;
  const paymentStatus: "unpaid" | "partial" | "paid" =
    newPaid >= total ? "paid" : newPaid > 0 ? "partial" : "unpaid";
  const actor = actorLabel(session.profile);

  const { data: inserted, error: insertError } = await admin
    .from("order_payments")
    .insert({
      order_id: order.id as string,
      amount: applied,
      payment_method: method,
      paid_at: new Date().toISOString(),
      cashier_id: session.user.id,
      cashier_name: actor,
      note:
        method === "cash" && change > 0
          ? `Kembalian ${formatRupiah(change)}`
          : "Pembayaran lanjutan",
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    return { error: "Gagal menyimpan pembayaran. Coba lagi." };
  }

  const { data: methodRows } = await admin
    .from("order_payments")
    .select("payment_method")
    .eq("order_id", order.id as string);
  const distinctMethods = new Set(
    (methodRows ?? []).map((row) => String(row.payment_method)),
  );
  const nextMethod: OrderPaymentMethod =
    distinctMethods.size > 1
      ? "split"
      : distinctMethods.has("qris")
        ? "qris"
        : "cash";

  const { error: updateError } = await admin
    .from("orders")
    .update({
      amount_paid: newPaid,
      payment_status: paymentStatus,
      payment_method: nextMethod,
      paid_amount: Number(order.paid_amount ?? 0) + tendered,
      change_amount: Number(order.change_amount ?? 0) + change,
    })
    .eq("id", order.id as string);

  if (updateError) {
    await admin
      .from("order_payments")
      .delete()
      .eq("id", inserted.id as string);
    return { error: "Gagal memperbarui status pembayaran. Coba lagi." };
  }

  const orderNumber = (order.order_number as string) || (order.id as string);
  const logReason = `Pembayaran ${paymentMethodLabel(method)} ${formatRupiah(applied)}${change > 0 ? ` (kembalian ${formatRupiah(change)})` : ""} untuk ${orderNumber}.`;
  const auditOk = await writeAuditLog(admin, {
    action: "payment",
    actorId: session.user.id,
    actorName: actor,
    reason: logReason,
    amount: applied,
    orderId: order.id as string,
    orderNumber,
    entityType: "order",
    entityLabel: orderNumber,
    details: {
      method,
      tendered,
      applied,
      change,
      amountPaid: newPaid,
      remaining: Math.max(0, total - newPaid),
      paymentStatus,
    },
  });

  revalidatePath(`/pesanan/${order.id}`);
  revalidatePath("/pesanan");
  revalidatePath("/kasir/sesi");
  revalidatePath("/laporan");
  revalidatePath("/dashboard");
  revalidatePath("/kasir/struk", "layout");

  const success = `Pembayaran ${formatRupiah(applied)} dicatat.${
    change > 0 ? ` Kembalian ${formatRupiah(change)}.` : ""
  } ${
    paymentStatus === "paid"
      ? "Pesanan lunas."
      : `Sisa tagihan ${formatRupiah(total - newPaid)}.`
  }`;
  return auditOk
    ? { success }
    : {
        success: `${success} Namun jejak audit gagal dicatat; hubungi administrator.`,
      };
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
    revalidatePath("/dapur");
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
  revalidatePath("/dapur");
  revalidatePath("/laporan");
  revalidatePath("/dashboard");
  redirect(
    `${path}?ok=${encodeURIComponent(`Status pesanan menjadi ${isCancel ? "dibatalkan" : "diperbarui"}.`)}`,
  );
}
