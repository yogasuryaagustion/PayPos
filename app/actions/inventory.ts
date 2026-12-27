"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import {
  formatQuantity,
  isMovementType,
  roundQuantity,
  type MovementType,
} from "@/lib/inventory/format";
import { isWasteReason, WASTE_REASON_LABEL } from "@/lib/inventory/waste";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type FormState = { error?: string; success?: string };

const NO_ACCESS = "Anda tidak punya akses untuk mengelola stok.";
const PATH = "/inventaris";

function finish(message: string, key: "ok" | "error" = "ok"): never {
  revalidatePath(PATH);
  redirect(`${PATH}?${key}=${encodeURIComponent(message)}`);
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Data tidak valid.";
}

function quantityFrom(formData: FormData, key: string): number {
  const raw = String(formData.get(key) ?? "").trim().replace(",", ".");
  if (raw === "") return Number.NaN;
  return Number(raw);
}

function stockFrom(formData: FormData, key: string): number {
  const raw = String(formData.get(key) ?? "").trim().replace(",", ".");
  if (raw === "") return 0;
  return Number(raw);
}

function priceFrom(formData: FormData, key: string): number {
  const digits = String(formData.get(key) ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

const unitCostSchema = z
  .number({ error: "Harga per satuan tidak valid." })
  .int({ error: "Harga per satuan tidak valid." })
  .min(0, { error: "Harga per satuan tidak boleh negatif." })
  .max(1_000_000_000, { error: "Harga per satuan terlalu besar." });

const nameSchema = z
  .string()
  .trim()
  .min(1, { error: "Nama wajib diisi." })
  .max(80, { error: "Nama terlalu panjang." });

const unitSchema = z
  .string()
  .trim()
  .min(1, { error: "Satuan wajib diisi." })
  .max(20, { error: "Satuan terlalu panjang." });

const stockSchema = z
  .number({ error: "Stok tidak valid." })
  .min(0, { error: "Stok tidak boleh negatif." })
  .max(1_000_000, { error: "Stok terlalu besar." });

const quantitySchema = z
  .number({ error: "Jumlah tidak valid." })
  .min(0.001, { error: "Jumlah minimal 0,001." })
  .max(1_000_000, { error: "Jumlah terlalu besar." });

const noteSchema = z
  .string()
  .trim()
  .max(200, { error: "Catatan terlalu panjang." });

function actorName(session: NonNullable<Awaited<ReturnType<typeof getSession>>>) {
  return session.profile.full_name || session.profile.email || "Pengguna";
}

async function canManage() {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.inventoryManage)) return null;
  return session;
}

// ---------------------------------------------------------------------------
// Raw materials (bahan baku)
// ---------------------------------------------------------------------------

export async function createInventoryItem(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const parsed = z
    .object({
      name: nameSchema,
      unit: unitSchema,
      stock: stockSchema,
      minStock: stockSchema,
      unitCost: unitCostSchema,
    })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      unit: String(formData.get("unit") ?? ""),
      stock: stockFrom(formData, "stock"),
      minStock: stockFrom(formData, "minStock"),
      unitCost: priceFrom(formData, "unitCost"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const stock = roundQuantity(parsed.data.stock);
  const minStock = roundQuantity(parsed.data.minStock);
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("inventory_items")
    .insert({
      name: parsed.data.name,
      unit: parsed.data.unit,
      stock,
      min_stock: minStock,
      unit_cost: parsed.data.unitCost,
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      error:
        error?.code === "23505"
          ? "Nama bahan sudah dipakai."
          : "Gagal menambah bahan. Coba lagi.",
    };
  }

  if (stock > 0) {
    await admin.from("stock_movements").insert({
      inventory_item_id: data.id,
      movement_type: "in",
      quantity: stock,
      stock_after: stock,
      note: "Stok awal",
      reference_type: "manual",
      created_by: session.user.id,
      created_by_name: actorName(session),
    });
  }

  await writeAuditLog(admin, {
    action: "stock",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Bahan ${parsed.data.name} ditambahkan: stok awal ${formatQuantity(stock)} ${parsed.data.unit}, minimum ${formatQuantity(minStock)} ${parsed.data.unit}, HPP Rp ${parsed.data.unitCost.toLocaleString("id-ID")}/${parsed.data.unit}.`,
    entityType: "inventory_item",
    entityLabel: parsed.data.name,
    details: {
      itemId: data.id,
      stock,
      minStock,
      unitCost: parsed.data.unitCost,
    },
  });

  revalidatePath(PATH);
  revalidatePath("/inventaris/belanja");
  return { success: `Bahan ${parsed.data.name} ditambahkan.` };
}

export async function updateInventoryItem(formData: FormData) {
  const session = await canManage();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Bahan tidak valid.", "error");

  const parsed = z
    .object({
      name: nameSchema,
      unit: unitSchema,
      minStock: stockSchema,
      unitCost: unitCostSchema,
    })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      unit: String(formData.get("unit") ?? ""),
      minStock: quantityFrom(formData, "minStock"),
      unitCost: priceFrom(formData, "unitCost"),
    });
  if (!parsed.success) finish(firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("inventory_items")
    .select("name, unit, min_stock, unit_cost")
    .eq("id", id)
    .maybeSingle();
  if (!before) finish("Bahan tidak ditemukan.", "error");

  const { error } = await admin
    .from("inventory_items")
    .update({
      name: parsed.data.name,
      unit: parsed.data.unit,
      min_stock: roundQuantity(parsed.data.minStock),
      unit_cost: parsed.data.unitCost,
    })
    .eq("id", id);

  if (error) {
    finish(
      error.code === "23505"
        ? "Nama bahan sudah dipakai."
        : "Gagal menyimpan bahan.",
      "error",
    );
  }

  const oldCost = Number(before.unit_cost ?? 0);
  const changes: string[] = [];
  if (before.name !== parsed.data.name) {
    changes.push(`nama ${before.name} → ${parsed.data.name}`);
  }
  if (before.unit !== parsed.data.unit) {
    changes.push(`satuan ${before.unit} → ${parsed.data.unit}`);
  }
  if (Number(before.min_stock ?? 0) !== roundQuantity(parsed.data.minStock)) {
    changes.push(`minimum ${formatQuantity(Number(before.min_stock ?? 0))} → ${formatQuantity(parsed.data.minStock)}`);
  }
  if (oldCost !== parsed.data.unitCost) {
    changes.push(`HPP Rp ${oldCost.toLocaleString("id-ID")} → Rp ${parsed.data.unitCost.toLocaleString("id-ID")}`);
  }

  if (changes.length > 0) {
    await writeAuditLog(admin, {
      action: oldCost !== parsed.data.unitCost ? "price" : "stock",
      actorId: session.user.id,
      actorName: actorName(session),
      reason: `Bahan ${parsed.data.name} diperbarui: ${changes.join("; ")}.`,
      entityType: "inventory_item",
      entityLabel: parsed.data.name,
      details: {
        itemId: id,
        oldName: before.name,
        newName: parsed.data.name,
        oldUnit: before.unit,
        newUnit: parsed.data.unit,
        oldMinStock: Number(before.min_stock ?? 0),
        newMinStock: roundQuantity(parsed.data.minStock),
        oldUnitCost: oldCost,
        newUnitCost: parsed.data.unitCost,
      },
    });
  }

  revalidatePath("/inventaris/opname");
  revalidatePath("/inventaris/belanja");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  finish("Bahan diperbarui.");
}

// ---------------------------------------------------------------------------
// Stock movements (pergerakan stok)
// ---------------------------------------------------------------------------

export async function recordStockMovement(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const parsed = z
    .object({
      itemId: z.string().regex(UUID_RE, { error: "Pilih bahan terlebih dahulu." }),
      type: z
        .string()
        .refine(isMovementType, { error: "Jenis pergerakan tidak valid." }),
      quantity: quantitySchema,
      note: noteSchema,
    })
    .safeParse({
      itemId: String(formData.get("itemId") ?? ""),
      type: String(formData.get("type") ?? ""),
      quantity: quantityFrom(formData, "quantity"),
      note: String(formData.get("note") ?? ""),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const itemId = parsed.data.itemId;
  const type = parsed.data.type as MovementType;
  const qty = roundQuantity(parsed.data.quantity);

  const admin = createAdminClient();
  const { data: item } = await admin
    .from("inventory_items")
    .select("id, name, unit, stock, is_active")
    .eq("id", itemId)
    .maybeSingle();

  if (!item) return { error: "Bahan tidak ditemukan." };
  if (!item.is_active) {
    return { error: "Bahan ini nonaktif. Tidak bisa dicatat pergerakannya." };
  }

  const current = roundQuantity(Number(item.stock ?? 0));
  let next = current;

  if (type === "in") {
    next = roundQuantity(current + qty);
  } else if (type === "out") {
    if (qty > current + 0.0001) {
      return {
        error: `Stok ${item.name} tidak cukup. Tersisa ${formatQuantity(current)} ${item.unit}.`,
      };
    }
    next = roundQuantity(current - qty);
  } else {
    // Adjustment sets the stock to the counted amount.
    next = qty;
  }

  const delta = roundQuantity(next - current);
  if (delta === 0) return { success: "Stok tidak berubah." };

  const { data: updated, error: updateError } = await admin
    .from("inventory_items")
    .update({ stock: next })
    .eq("id", itemId)
    .eq("stock", item.stock)
    .select("id")
    .maybeSingle();

  if (updateError || !updated) {
    return {
      error: "Stok bahan ini baru berubah. Muat ulang halaman lalu coba lagi.",
    };
  }

  const { error: movementError } = await admin.from("stock_movements").insert({
    inventory_item_id: itemId,
    movement_type: type,
    quantity: delta,
    stock_after: next,
    note: parsed.data.note || null,
    reference_type: "manual",
    created_by: session.user.id,
    created_by_name: actorName(session),
  });

  if (movementError) {
    // Roll back the stock change when the movement cannot be logged.
    await admin.from("inventory_items").update({ stock: current }).eq("id", itemId);
    return { error: "Gagal mencatat pergerakan stok. Coba lagi." };
  }

  const labels: Record<MovementType, string> = {
    in: "Stok masuk",
    out: "Stok keluar",
    adjustment: "Stok disesuaikan",
  };
  await writeAuditLog(admin, {
    action: "stock",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `${labels[type]} ${item.name}: ${formatQuantity(delta)} ${item.unit} (stok ${formatQuantity(current)} → ${formatQuantity(next)} ${item.unit})${parsed.data.note ? `. Catatan: ${parsed.data.note}` : ""}`,
    entityType: "inventory_item",
    entityLabel: item.name as string,
    details: {
      itemId,
      type,
      quantity: delta,
      stockBefore: current,
      stockAfter: next,
      note: parsed.data.note || null,
    },
  });

  revalidatePath(PATH);
  revalidatePath("/inventaris/belanja");
  revalidatePath("/inventaris/opname");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  return {
    success: `${labels[type]} untuk ${item.name}. Stok sekarang ${formatQuantity(next)} ${item.unit}.`,
  };
}

const wasteSchema = z.object({
  itemId: z.string().regex(UUID_RE, { error: "Pilih bahan terlebih dahulu." }),
  quantity: quantitySchema,
  reason: z
    .string()
    .refine(isWasteReason, { error: "Alasan bahan terbuang tidak valid." }),
  note: noteSchema,
});

/** Records wasted stock: reduces stock, stores the waste row, and logs the movement. */
export async function recordStockWaste(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const parsed = wasteSchema.safeParse({
    itemId: String(formData.get("itemId") ?? ""),
    quantity: quantityFrom(formData, "quantity"),
    reason: String(formData.get("reason") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  if (!isWasteReason(parsed.data.reason)) {
    return { error: "Alasan bahan terbuang tidak valid." };
  }
  const reason = parsed.data.reason;
  const note = parsed.data.note.trim();
  if (reason === "other" && note.length < 2) {
    return { error: "Isi catatan singkat untuk alasan lainnya." };
  }

  const itemId = parsed.data.itemId;
  const qty = roundQuantity(parsed.data.quantity);
  const admin = createAdminClient();
  const { data: item } = await admin
    .from("inventory_items")
    .select("id, name, unit, stock, unit_cost, is_active")
    .eq("id", itemId)
    .maybeSingle();

  if (!item) return { error: "Bahan tidak ditemukan." };
  if (!item.is_active) {
    return {
      error: "Bahan ini nonaktif. Tidak bisa dicatat sebagai bahan terbuang.",
    };
  }

  const current = roundQuantity(Number(item.stock ?? 0));
  if (qty > current + 0.0001) {
    return {
      error: `Stok ${item.name} tidak cukup. Tersisa ${formatQuantity(current)} ${item.unit}.`,
    };
  }
  const next = roundQuantity(current - qty);
  const unitCost = Math.max(0, Math.round(Number(item.unit_cost ?? 0)));
  const totalCost = Math.round(qty * unitCost);
  if (totalCost > 2_000_000_000) {
    return { error: "Nilai bahan terbuang terlalu besar." };
  }
  const reasonLabel = WASTE_REASON_LABEL[reason];

  const { data: updated, error: updateError } = await admin
    .from("inventory_items")
    .update({ stock: next })
    .eq("id", itemId)
    .eq("stock", item.stock)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return {
      error: "Stok bahan ini baru berubah. Muat ulang halaman lalu coba lagi.",
    };
  }

  const restoreStock = async () => {
    await admin
      .from("inventory_items")
      .update({ stock: current })
      .eq("id", itemId);
  };

  const { data: waste, error: wasteError } = await admin
    .from("inventory_waste")
    .insert({
      inventory_item_id: itemId,
      quantity: qty,
      reason,
      note: note || null,
      unit_cost: unitCost,
      total_cost: totalCost,
      stock_before: current,
      stock_after: next,
      created_by: session.user.id,
      created_by_name: actorName(session),
    })
    .select("id")
    .single();
  if (wasteError || !waste) {
    await restoreStock();
    return { error: "Gagal mencatat bahan terbuang. Coba lagi." };
  }

  const { error: movementError } = await admin.from("stock_movements").insert({
    inventory_item_id: itemId,
    movement_type: "out",
    quantity: -qty,
    stock_after: next,
    note: `Bahan terbuang (${reasonLabel})${note ? `: ${note}` : ""}`,
    reference_type: "waste",
    reference_id: waste.id,
    created_by: session.user.id,
    created_by_name: actorName(session),
  });
  if (movementError) {
    await admin.from("inventory_waste").delete().eq("id", waste.id);
    await restoreStock();
    return {
      error: "Gagal mencatat pergerakan stok bahan terbuang. Coba lagi.",
    };
  }

  await writeAuditLog(admin, {
    action: "stock",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Bahan terbuang: ${item.name} ${formatQuantity(qty)} ${item.unit} (${reasonLabel})${note ? `. Catatan: ${note}` : ""}. Nilai ${formatRupiah(totalCost)}, stok ${formatQuantity(current)} → ${formatQuantity(next)} ${item.unit}.`,
    amount: totalCost,
    entityType: "waste",
    entityLabel: item.name as string,
    details: {
      wasteId: waste.id as string,
      itemId,
      quantity: qty,
      unit: item.unit,
      reason,
      unitCost,
      totalCost,
      stockBefore: current,
      stockAfter: next,
      note: note || null,
    },
  });

  revalidatePath("/inventaris/terbuang");
  revalidatePath(PATH);
  revalidatePath("/inventaris/belanja");
  revalidatePath("/inventaris/opname");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  return {
    success: `Bahan terbuang tercatat: ${formatQuantity(qty)} ${item.unit} ${item.name} (${reasonLabel}) senilai ${formatRupiah(totalCost)}. Stok sekarang ${formatQuantity(next)} ${item.unit}.`,
  };
}

const purchaseSchema = z.object({
  itemId: z.string().regex(UUID_RE, { error: "Pilih bahan terlebih dahulu." }),
  quantity: quantitySchema,
  unitCost: unitCostSchema,
  note: noteSchema,
});

/** Records a purchase: adds stock and updates the unit cost (HPP). */
export async function recordStockPurchase(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const parsed = purchaseSchema.safeParse({
    itemId: String(formData.get("itemId") ?? ""),
    quantity: quantityFrom(formData, "quantity"),
    unitCost: priceFrom(formData, "unitCost"),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const itemId = parsed.data.itemId;
  const qty = roundQuantity(parsed.data.quantity);
  const admin = createAdminClient();
  const { data: item } = await admin
    .from("inventory_items")
    .select("id, name, unit, stock, unit_cost, is_active")
    .eq("id", itemId)
    .maybeSingle();

  if (!item) return { error: "Bahan tidak ditemukan." };
  if (!item.is_active) return { error: "Bahan ini nonaktif." };

  const current = roundQuantity(Number(item.stock ?? 0));
  const next = roundQuantity(current + qty);
  const oldCost = Number(item.unit_cost ?? 0);
  const update: Record<string, unknown> = { stock: next };
  if (parsed.data.unitCost > 0) update.unit_cost = parsed.data.unitCost;

  const { data: updated, error: updateError } = await admin
    .from("inventory_items")
    .update(update)
    .eq("id", itemId)
    .eq("stock", item.stock)
    .select("id")
    .maybeSingle();
  if (updateError || !updated) {
    return {
      error: "Stok bahan ini baru berubah. Muat ulang halaman lalu coba lagi.",
    };
  }

  const totalCost = Math.round(qty * parsed.data.unitCost);
  const note = `Pembelian${parsed.data.note ? `: ${parsed.data.note}` : " bahan"}`;
  const { data: movement, error: movementError } = await admin
    .from("stock_movements")
    .insert({
      inventory_item_id: itemId,
      movement_type: "in",
      quantity: qty,
      stock_after: next,
      note,
      reference_type: "purchase",
      created_by: session.user.id,
      created_by_name: actorName(session),
    })
    .select("id")
    .single();

  if (movementError || !movement) {
    await admin
      .from("inventory_items")
      .update({ stock: current, unit_cost: oldCost })
      .eq("id", itemId);
    return { error: "Gagal mencatat pembelian stok. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "stock",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Pembelian ${item.name}: +${formatQuantity(qty)} ${item.unit}, harga Rp ${parsed.data.unitCost.toLocaleString("id-ID")}/${item.unit}, total Rp ${totalCost.toLocaleString("id-ID")}.${parsed.data.note ? ` Catatan: ${parsed.data.note}` : ""}`,
    amount: totalCost,
    entityType: "inventory_item",
    entityLabel: item.name as string,
    details: {
      itemId,
      quantity: qty,
      unitCost: parsed.data.unitCost,
      oldUnitCost: oldCost,
      totalCost,
      stockBefore: current,
      stockAfter: next,
      note: parsed.data.note || null,
    },
  });

  revalidatePath(PATH);
  revalidatePath("/inventaris/belanja");
  revalidatePath("/inventaris/opname");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  revalidatePath("/laporan");
  return {
    success: `Pembelian ${item.name} dicatat. Stok sekarang ${formatQuantity(next)} ${item.unit}${
      parsed.data.unitCost > 0
        ? `, HPP Rp ${parsed.data.unitCost.toLocaleString("id-ID")}/${item.unit}`
        : ""
    }.`,
  };
}

/** Saves a stock opname: sets counted stock for changed items and logs adjustments. */
export async function saveStockOpname(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const note = String(formData.get("note") ?? "").trim().slice(0, 200);
  const admin = createAdminClient();
  const { data: items, error: itemsError } = await admin
    .from("inventory_items")
    .select("id, name, unit, stock, is_active")
    .eq("is_active", true)
    .order("name");
  if (itemsError) return { error: "Gagal memuat bahan. Coba lagi." };

  type Change = {
    id: string;
    name: string;
    unit: string;
    current: number;
    counted: number;
    delta: number;
    rawStock: unknown;
  };
  const changes: Change[] = [];

  for (const item of items ?? []) {
    const id = item.id as string;
    const raw = formData.get(`count_${id}`);
    if (raw === null) continue;
    const text = String(raw).trim().replace(",", ".");
    if (text === "") continue;
    const countedRaw = Number(text);
    if (!Number.isFinite(countedRaw) || countedRaw < 0) {
      return { error: `Jumlah hitung ${item.name} tidak valid.` };
    }
    if (countedRaw > 1_000_000) {
      return { error: `Jumlah hitung ${item.name} terlalu besar.` };
    }
    const current = roundQuantity(Number(item.stock ?? 0));
    const counted = roundQuantity(countedRaw);
    const delta = roundQuantity(counted - current);
    if (delta === 0) continue;
    changes.push({
      id,
      name: item.name as string,
      unit: item.unit as string,
      current,
      counted,
      delta,
      rawStock: item.stock,
    });
  }

  if (changes.length === 0) {
    return {
      success: "Tidak ada selisih stok. Tidak ada perubahan yang disimpan.",
    };
  }

  const applied: Change[] = [];
  const movementIds: string[] = [];

  const rollback = async () => {
    if (movementIds.length > 0) {
      await admin.from("stock_movements").delete().in("id", movementIds);
    }
    await Promise.all(
      applied.map((change) =>
        admin
          .from("inventory_items")
          .update({ stock: change.current })
          .eq("id", change.id),
      ),
    );
  };

  for (const change of changes) {
    const { data: updated, error: updateError } = await admin
      .from("inventory_items")
      .update({ stock: change.counted })
      .eq("id", change.id)
      .eq("stock", change.rawStock)
      .select("id")
      .maybeSingle();
    if (updateError || !updated) {
      await rollback();
      return {
        error: `Stok ${change.name} baru berubah. Muat ulang halaman opname lalu coba lagi.`,
      };
    }
    applied.push(change);

    const { data: movement, error: movementError } = await admin
      .from("stock_movements")
      .insert({
        inventory_item_id: change.id,
        movement_type: "adjustment",
        quantity: change.delta,
        stock_after: change.counted,
        note: `Stok opname${note ? `: ${note}` : ""}`,
        reference_type: "opname",
        created_by: session.user.id,
        created_by_name: actorName(session),
      })
      .select("id")
      .single();
    if (movementError || !movement) {
      await rollback();
      return {
        error: `Gagal mencatat penyesuaian ${change.name}. Tidak ada perubahan yang disimpan.`,
      };
    }
    movementIds.push(movement.id as string);
  }

  await writeAuditLog(admin, {
    action: "stock",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Stok opname: ${changes.length} bahan disesuaikan${note ? ` (${note})` : ""}.`,
    entityType: "stock",
    entityLabel: "Stok opname",
    details: {
      note: note || null,
      changes: changes.map((change) => ({
        itemId: change.id,
        name: change.name,
        unit: change.unit,
        before: change.current,
        after: change.counted,
        delta: change.delta,
      })),
    },
  });

  revalidatePath(PATH);
  revalidatePath("/inventaris/opname");
  revalidatePath("/inventaris/belanja");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  return {
    success: `Stok opname disimpan. ${changes.length} bahan disesuaikan.`,
  };
}

// ---------------------------------------------------------------------------
// Recipes (resep produk)
// ---------------------------------------------------------------------------

export async function addRecipeItem(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManage();
  if (!session) return { error: NO_ACCESS };

  const parsed = z
    .object({
      productId: z.string().regex(UUID_RE, { error: "Produk tidak valid." }),
      inventoryItemId: z
        .string()
        .regex(UUID_RE, { error: "Pilih bahan terlebih dahulu." }),
      quantity: quantitySchema,
    })
    .safeParse({
      productId: String(formData.get("productId") ?? ""),
      inventoryItemId: String(formData.get("inventoryItemId") ?? ""),
      quantity: quantityFrom(formData, "quantity"),
    });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const [{ data: product }, { data: recipeItem }] = await Promise.all([
    admin
      .from("products")
      .select("name")
      .eq("id", parsed.data.productId)
      .maybeSingle(),
    admin
      .from("inventory_items")
      .select("name, unit")
      .eq("id", parsed.data.inventoryItemId)
      .maybeSingle(),
  ]);
  const quantity = roundQuantity(parsed.data.quantity);
  const { error } = await admin.from("product_recipe_items").insert({
    product_id: parsed.data.productId,
    inventory_item_id: parsed.data.inventoryItemId,
    quantity,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Bahan ini sudah ada di resep. Ubah jumlahnya di daftar." };
    }
    if (error.code === "23503") {
      return { error: "Produk atau bahan tidak ditemukan." };
    }
    return { error: "Gagal menambah bahan ke resep. Coba lagi." };
  }

  const productName = (product?.name as string) || "produk";
  const itemName = (recipeItem?.name as string) || "bahan";
  const unit = (recipeItem?.unit as string) || "";
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Resep ${productName} ditambah bahan ${itemName} ${formatQuantity(quantity)} ${unit}.`,
    entityType: "recipe",
    entityLabel: productName,
    details: {
      productId: parsed.data.productId,
      inventoryItemId: parsed.data.inventoryItemId,
      quantity,
      unit,
    },
  });

  revalidatePath(PATH);
  revalidatePath("/laporan");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  return { success: "Bahan ditambahkan ke resep." };
}

export async function updateRecipeItem(formData: FormData) {
  const session = await canManage();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Bahan resep tidak valid.", "error");

  const parsed = quantitySchema.safeParse(quantityFrom(formData, "quantity"));
  if (!parsed.success) finish(firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("product_recipe_items")
    .select("quantity, product_id, inventory_item_id")
    .eq("id", id)
    .maybeSingle();
  if (!before) finish("Bahan resep tidak ditemukan.", "error");

  const nextQuantity = roundQuantity(parsed.data);
  const { error } = await admin
    .from("product_recipe_items")
    .update({ quantity: nextQuantity })
    .eq("id", id);

  if (error) finish("Gagal menyimpan jumlah bahan.", "error");

  const [{ data: product }, { data: recipeItem }] = await Promise.all([
    admin
      .from("products")
      .select("name")
      .eq("id", before.product_id as string)
      .maybeSingle(),
    admin
      .from("inventory_items")
      .select("name, unit")
      .eq("id", before.inventory_item_id as string)
      .maybeSingle(),
  ]);
  const productName = (product?.name as string) || "produk";
  const itemName = (recipeItem?.name as string) || "bahan";
  const unit = (recipeItem?.unit as string) || "";
  const previousQty = roundQuantity(Number(before.quantity ?? 0));
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Resep ${productName}: jumlah ${itemName} diubah ${formatQuantity(previousQty)} → ${formatQuantity(nextQuantity)} ${unit}.`,
    entityType: "recipe",
    entityLabel: productName,
    details: {
      recipeItemId: id,
      productId: before.product_id,
      inventoryItemId: before.inventory_item_id,
      previousQuantity: previousQty,
      newQuantity: nextQuantity,
      unit,
    },
  });

  revalidatePath("/laporan");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  finish("Jumlah bahan resep diperbarui.");
}

export async function deleteRecipeItem(formData: FormData) {
  const session = await canManage();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Bahan resep tidak valid.", "error");

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("product_recipe_items")
    .select("quantity, product_id, inventory_item_id")
    .eq("id", id)
    .maybeSingle();
  if (!before) finish("Bahan resep tidak ditemukan.", "error");

  const { error } = await admin
    .from("product_recipe_items")
    .delete()
    .eq("id", id);

  if (error) finish("Gagal menghapus bahan resep.", "error");

  const [{ data: product }, { data: recipeItem }] = await Promise.all([
    admin
      .from("products")
      .select("name")
      .eq("id", before.product_id as string)
      .maybeSingle(),
    admin
      .from("inventory_items")
      .select("name, unit")
      .eq("id", before.inventory_item_id as string)
      .maybeSingle(),
  ]);
  const productName = (product?.name as string) || "produk";
  const itemName = (recipeItem?.name as string) || "bahan";
  const unit = (recipeItem?.unit as string) || "";
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorName(session),
    reason: `Resep ${productName}: bahan ${itemName} (${formatQuantity(Number(before.quantity ?? 0))} ${unit}) dihapus.`,
    entityType: "recipe",
    entityLabel: productName,
    details: {
      recipeItemId: id,
      productId: before.product_id,
      inventoryItemId: before.inventory_item_id,
      quantity: Number(before.quantity ?? 0),
      unit,
    },
  });

  revalidatePath("/laporan");
  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/dashboard");
  finish("Bahan resep dihapus.");
}
