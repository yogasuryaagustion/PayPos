"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import {
  formatQuantity,
  isMovementType,
  roundQuantity,
  type MovementType,
} from "@/lib/inventory/format";
import { UUID_RE } from "@/lib/menu/format";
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
    })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      unit: String(formData.get("unit") ?? ""),
      stock: stockFrom(formData, "stock"),
      minStock: stockFrom(formData, "minStock"),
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

  revalidatePath(PATH);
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
    })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      unit: String(formData.get("unit") ?? ""),
      minStock: quantityFrom(formData, "minStock"),
    });
  if (!parsed.success) finish(firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { error } = await admin
    .from("inventory_items")
    .update({
      name: parsed.data.name,
      unit: parsed.data.unit,
      min_stock: roundQuantity(parsed.data.minStock),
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

  revalidatePath(PATH);
  const labels: Record<MovementType, string> = {
    in: "Stok masuk",
    out: "Stok keluar",
    adjustment: "Stok disesuaikan",
  };
  return {
    success: `${labels[type]} untuk ${item.name}. Stok sekarang ${formatQuantity(next)} ${item.unit}.`,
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
  const { error } = await admin.from("product_recipe_items").insert({
    product_id: parsed.data.productId,
    inventory_item_id: parsed.data.inventoryItemId,
    quantity: roundQuantity(parsed.data.quantity),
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

  revalidatePath(PATH);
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
  const { error } = await admin
    .from("product_recipe_items")
    .update({ quantity: roundQuantity(parsed.data) })
    .eq("id", id);

  if (error) finish("Gagal menyimpan jumlah bahan.", "error");
  finish("Jumlah bahan resep diperbarui.");
}

export async function deleteRecipeItem(formData: FormData) {
  const session = await canManage();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Bahan resep tidak valid.", "error");

  const admin = createAdminClient();
  const { error } = await admin
    .from("product_recipe_items")
    .delete()
    .eq("id", id);

  if (error) finish("Gagal menghapus bahan resep.", "error");
  finish("Bahan resep dihapus.");
}
