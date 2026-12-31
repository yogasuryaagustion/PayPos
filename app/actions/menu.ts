"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/menu/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type FormState = { error?: string; success?: string };

const NO_ACCESS = "Anda tidak punya akses untuk mengubah menu.";

const nameSchema = z
  .string()
  .trim()
  .min(1, { error: "Nama wajib diisi." })
  .max(80, { error: "Nama terlalu panjang." });

const descriptionSchema = z
  .string()
  .trim()
  .max(300, { error: "Deskripsi terlalu panjang." });

const priceSchema = z
  .number({ error: "Harga tidak valid." })
  .int({ error: "Harga tidak valid." })
  .min(0, { error: "Harga tidak boleh negatif." })
  .max(100_000_000, { error: "Harga terlalu besar." });

const groupFieldsSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema,
    isRequired: z.boolean(),
    minSelect: z
      .number({ error: "Batas pilihan tidak valid." })
      .int({ error: "Batas pilihan tidak valid." })
      .min(0, { error: "Batas minimum minimal 0." })
      .max(20, { error: "Batas maksimum 20 pilihan." }),
    maxSelect: z
      .number({ error: "Batas pilihan tidak valid." })
      .int({ error: "Batas pilihan tidak valid." })
      .min(1, { error: "Batas maksimum minimal 1." })
      .max(20, { error: "Batas maksimum 20 pilihan." }),
  })
  .refine((value) => value.minSelect <= value.maxSelect, {
    error: "Batas minimum tidak boleh lebih besar dari maksimum.",
    path: ["minSelect"],
  });

async function canManageMenu() {
  const session = await getSession();
  return session?.permissions.includes(PERMISSIONS.productsManage)
    ? session
    : null;
}

function priceFrom(formData: FormData, key: string): number {
  const digits = String(formData.get(key) ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function intFrom(formData: FormData, key: string): number {
  const raw = String(formData.get(key) ?? "").trim();
  return raw === "" ? Number.NaN : Number(raw);
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Data tidak valid.";
}

function finish(
  path: string,
  message: string,
  key: "ok" | "error" = "ok",
): never {
  revalidatePath("/menu");
  if (path !== "/menu") revalidatePath(path);
  updateTag("kasir-menu");
  redirect(`${path}?${key}=${encodeURIComponent(message)}`);
}

function groupFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    isRequired: formData.get("isRequired") === "on",
    minSelect: intFrom(formData, "minSelect"),
    maxSelect: intFrom(formData, "maxSelect"),
  };
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------

export async function createCategory(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManageMenu();
  if (!session) return { error: NO_ACCESS };

  const parsed = z
    .object({ name: nameSchema, description: descriptionSchema })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
    });

  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { error } = await admin.from("categories").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "Nama kategori sudah dipakai." };
    }
    return { error: "Gagal menambah kategori. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Kategori ${parsed.data.name} ditambahkan.`,
    entityType: "category",
    entityLabel: parsed.data.name,
    details: { description: parsed.data.description || null },
  });

  revalidatePath("/menu");
  updateTag("kasir-menu");
  return { success: `Kategori ${parsed.data.name} ditambahkan.` };
}

export async function updateCategory(formData: FormData) {
  const session = await canManageMenu();
  if (!session) finish("/menu", NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("/menu", "Kategori tidak valid.", "error");

  const parsed = z
    .object({ name: nameSchema, description: descriptionSchema })
    .safeParse({
      name: String(formData.get("name") ?? ""),
      description: String(formData.get("description") ?? ""),
    });

  if (!parsed.success) finish("/menu", firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { error } = await admin
    .from("categories")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
    })
    .eq("id", id);

  if (error) {
    finish(
      "/menu",
      error.code === "23505"
        ? "Nama kategori sudah dipakai."
        : "Gagal menyimpan kategori.",
      "error",
    );
  }

  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Kategori ${parsed.data.name} diperbarui.`,
    entityType: "category",
    entityLabel: parsed.data.name,
    details: { categoryId: id, description: parsed.data.description || null },
  });

  finish("/menu", "Kategori diperbarui.");
}

export async function toggleCategoryActive(formData: FormData) {
  const session = await canManageMenu();
  if (!session) finish("/menu", NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (!UUID_RE.test(id)) finish("/menu", "Kategori tidak valid.", "error");

  const admin = createAdminClient();
  const { data: category } = await admin
    .from("categories")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin
    .from("categories")
    .update({ is_active: active })
    .eq("id", id);

  if (error) finish("/menu", "Gagal mengubah status kategori.", "error");

  const label = (category?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Kategori ${label} ${active ? "diaktifkan" : "dinonaktifkan"}.`,
    entityType: "category",
    entityLabel: label,
    details: { categoryId: id, isActive: active },
  });
  finish("/menu", active ? "Kategori diaktifkan." : "Kategori dinonaktifkan.");
}

export async function deleteCategory(formData: FormData) {
  const session = await canManageMenu();
  if (!session) finish("/menu", NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("/menu", "Kategori tidak valid.", "error");

  const admin = createAdminClient();
  const { data: category } = await admin
    .from("categories")
    .select("name")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin.from("categories").delete().eq("id", id);

  if (error) finish("/menu", "Gagal menghapus kategori.", "error");

  const label = (category?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Kategori ${label} dihapus. Produk di dalamnya menjadi tanpa kategori.`,
    entityType: "category",
    entityLabel: label,
    details: { categoryId: id },
  });
  finish("/menu", "Kategori dihapus. Produk di dalamnya menjadi tanpa kategori.");
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

const productSchema = z.object({
  name: nameSchema,
  description: descriptionSchema,
  basePrice: priceSchema,
  categoryId: z.string().nullable(),
});

function productFields(formData: FormData) {
  const categoryRaw = String(formData.get("categoryId") ?? "");
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    basePrice: priceFrom(formData, "basePrice"),
    categoryId: UUID_RE.test(categoryRaw) ? categoryRaw : null,
  };
}

export async function createProduct(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManageMenu();
  if (!session) return { error: NO_ACCESS };

  const parsed = productSchema.safeParse(productFields(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("products")
    .insert({
      name: parsed.data.name,
      description: parsed.data.description || null,
      base_price: parsed.data.basePrice,
      category_id: parsed.data.categoryId,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: "Gagal menambah produk. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "price",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Produk ${parsed.data.name} ditambahkan dengan harga Rp ${parsed.data.basePrice.toLocaleString("id-ID")}.`,
    amount: parsed.data.basePrice,
    entityType: "product",
    entityLabel: parsed.data.name,
    details: {
      productId: data.id,
      basePrice: parsed.data.basePrice,
      categoryId: parsed.data.categoryId,
      description: parsed.data.description || null,
    },
  });

  revalidatePath("/menu");
  updateTag("kasir-menu");
  redirect(
    `/menu/${data.id}?ok=${encodeURIComponent(
      "Produk ditambahkan. Atur variasi dan topping di halaman ini.",
    )}`,
  );
}

export async function updateProduct(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const path = UUID_RE.test(id) ? `/menu/${id}` : "/menu";
  const session = await canManageMenu();
  if (!session) finish(path, NO_ACCESS, "error");
  if (!UUID_RE.test(id)) finish("/menu", "Produk tidak valid.", "error");

  const parsed = productSchema.safeParse(productFields(formData));
  if (!parsed.success) finish(path, firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("products")
    .select("name, base_price, description, category_id")
    .eq("id", id)
    .maybeSingle();

  const { error } = await admin
    .from("products")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      base_price: parsed.data.basePrice,
      category_id: parsed.data.categoryId,
    })
    .eq("id", id);

  if (error) finish(path, "Gagal menyimpan produk.", "error");

  const oldPrice = Number(before?.base_price ?? 0);
  const oldName = (before?.name as string) || "Produk";
  const priceChanged = Boolean(before) && oldPrice !== parsed.data.basePrice;
  const changes: string[] = [];
  if (before && oldName !== parsed.data.name) {
    changes.push(`nama ${oldName} → ${parsed.data.name}`);
  }
  if (priceChanged) {
    changes.push(
      `harga Rp ${oldPrice.toLocaleString("id-ID")} → Rp ${parsed.data.basePrice.toLocaleString("id-ID")}`,
    );
  }
  if (before && parsed.data.description !== ((before.description as string | null) ?? "")) {
    changes.push("deskripsi diubah");
  }
  if (before && parsed.data.categoryId !== ((before.category_id as string | null) ?? null)) {
    changes.push("kategori diubah");
  }

  await writeAuditLog(admin, {
    action: priceChanged ? "price" : "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: priceChanged
      ? `Harga ${parsed.data.name} diubah Rp ${oldPrice.toLocaleString("id-ID")} → Rp ${parsed.data.basePrice.toLocaleString("id-ID")}.${changes.length > 1 ? ` ${changes.join("; ")}.` : ""}`
      : `Produk ${parsed.data.name} diperbarui${changes.length > 0 ? `: ${changes.join("; ")}` : ""}.`,
    amount: parsed.data.basePrice,
    entityType: "product",
    entityLabel: parsed.data.name,
    details: {
      productId: id,
      oldName,
      newName: parsed.data.name,
      oldPrice,
      newPrice: parsed.data.basePrice,
      oldDescription: before?.description ?? null,
      newDescription: parsed.data.description || null,
      oldCategoryId: before?.category_id ?? null,
      newCategoryId: parsed.data.categoryId,
    },
  });
  finish(path, "Produk diperbarui.");
}

export async function toggleProductActive(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const path = UUID_RE.test(id) ? `/menu/${id}` : "/menu";
  const session = await canManageMenu();
  if (!session) finish(path, NO_ACCESS, "error");
  if (!UUID_RE.test(id)) finish("/menu", "Produk tidak valid.", "error");

  const active = formData.get("active") === "true";
  const admin = createAdminClient();
  const { data: product } = await admin
    .from("products")
    .select("name, base_price")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin
    .from("products")
    .update({ is_active: active })
    .eq("id", id);

  if (error) finish(path, "Gagal mengubah status produk.", "error");

  const label = (product?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Produk ${label} ${active ? "diaktifkan" : "dinonaktifkan"}.`,
    amount: Number(product?.base_price ?? 0),
    entityType: "product",
    entityLabel: label,
    details: { productId: id, isActive: active },
  });
  finish(path, active ? "Produk diaktifkan." : "Produk dinonaktifkan.");
}

export async function deleteProduct(formData: FormData) {
  const session = await canManageMenu();
  if (!session) finish("/menu", NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("/menu", "Produk tidak valid.", "error");

  const admin = createAdminClient();
  const { data: product } = await admin
    .from("products")
    .select("name, base_price")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin.from("products").delete().eq("id", id);

  if (error) finish(`/menu/${id}`, "Gagal menghapus produk.", "error");

  const label = (product?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Produk ${label} dihapus.`,
    amount: Number(product?.base_price ?? 0),
    entityType: "product",
    entityLabel: label,
    details: { productId: id },
  });
  finish("/menu", "Produk dihapus.");
}

// ---------------------------------------------------------------------------
// Variants
// ---------------------------------------------------------------------------

const variantSchema = z.object({ name: nameSchema, price: priceSchema });

export async function createVariant(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManageMenu();
  if (!session) return { error: NO_ACCESS };

  const productId = String(formData.get("productId") ?? "");
  if (!UUID_RE.test(productId)) return { error: "Produk tidak valid." };

  const parsed = variantSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    price: priceFrom(formData, "price"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { error } = await admin.from("product_variants").insert({
    product_id: productId,
    name: parsed.data.name,
    price: parsed.data.price,
  });

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Nama variasi sudah ada di produk ini."
          : "Gagal menambah variasi. Coba lagi.",
    };
  }

  await writeAuditLog(admin, {
    action: "price",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Variasi ${parsed.data.name} ditambahkan dengan harga Rp ${parsed.data.price.toLocaleString("id-ID")} pada produk ${productId}.`,
    amount: parsed.data.price,
    entityType: "variant",
    entityLabel: parsed.data.name,
    details: {
      productId,
      name: parsed.data.name,
      price: parsed.data.price,
    },
  });

  revalidatePath(`/menu/${productId}`);
  updateTag("kasir-menu");
  return { success: `Variasi ${parsed.data.name} ditambahkan.` };
}

export async function updateVariant(formData: FormData) {
  const productId = String(formData.get("productId") ?? "");
  const path = UUID_RE.test(productId) ? `/menu/${productId}` : "/menu";
  const session = await canManageMenu();
  if (!session) finish(path, NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id) || !UUID_RE.test(productId)) {
    finish("/menu", "Variasi tidak valid.", "error");
  }

  const parsed = variantSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    price: priceFrom(formData, "price"),
  });
  if (!parsed.success) finish(path, firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("product_variants")
    .select("name, price")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin
    .from("product_variants")
    .update({ name: parsed.data.name, price: parsed.data.price })
    .eq("id", id)
    .eq("product_id", productId);

  if (error) {
    finish(
      path,
      error.code === "23505"
        ? "Nama variasi sudah ada di produk ini."
        : "Gagal menyimpan variasi.",
      "error",
    );
  }

  const oldPrice = Number(before?.price ?? 0);
  const oldName = (before?.name as string) || "Variasi";
  const priceChanged = Boolean(before) && oldPrice !== parsed.data.price;
  await writeAuditLog(admin, {
    action: priceChanged ? "price" : "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: priceChanged
      ? `Harga variasi ${parsed.data.name} diubah Rp ${oldPrice.toLocaleString("id-ID")} → Rp ${parsed.data.price.toLocaleString("id-ID")}.`
      : `Variasi ${parsed.data.name} diperbarui${oldName !== parsed.data.name ? ` (sebelumnya ${oldName})` : ""}.`,
    amount: parsed.data.price,
    entityType: "variant",
    entityLabel: parsed.data.name,
    details: {
      variantId: id,
      productId,
      oldName,
      newName: parsed.data.name,
      oldPrice,
      newPrice: parsed.data.price,
    },
  });
  finish(path, "Variasi diperbarui.");
}

export async function deleteVariant(formData: FormData) {
  const productId = String(formData.get("productId") ?? "");
  const path = UUID_RE.test(productId) ? `/menu/${productId}` : "/menu";
  const session = await canManageMenu();
  if (!session) finish(path, NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id) || !UUID_RE.test(productId)) {
    finish("/menu", "Variasi tidak valid.", "error");
  }

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("product_variants")
    .select("name, price")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin
    .from("product_variants")
    .delete()
    .eq("id", id)
    .eq("product_id", productId);

  if (error) finish(path, "Gagal menghapus variasi.", "error");

  const label = (before?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Variasi ${label} (Rp ${Number(before?.price ?? 0).toLocaleString("id-ID")}) dihapus.`,
    amount: Number(before?.price ?? 0),
    entityType: "variant",
    entityLabel: label,
    details: { variantId: id, productId, price: Number(before?.price ?? 0) },
  });
  finish(path, "Variasi dihapus.");
}

// ---------------------------------------------------------------------------
// Modifier groups (topping)
// ---------------------------------------------------------------------------

export async function createModifierGroup(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageMenu())) return { error: NO_ACCESS };

  const parsed = groupFieldsSchema.safeParse(groupFields(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { error } = await admin.from("modifier_groups").insert({
    name: parsed.data.name,
    description: parsed.data.description || null,
    is_required: parsed.data.isRequired,
    min_select: parsed.data.minSelect,
    max_select: parsed.data.maxSelect,
  });

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Nama grup topping sudah dipakai."
          : "Gagal menambah grup topping. Coba lagi.",
    };
  }

  revalidatePath("/menu/topping");
  updateTag("kasir-menu");
  return { success: `Grup topping ${parsed.data.name} ditambahkan.` };
}

export async function updateModifierGroup(formData: FormData) {
  if (!(await canManageMenu())) {
    finish("/menu/topping", NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) {
    finish("/menu/topping", "Grup topping tidak valid.", "error");
  }

  const parsed = groupFieldsSchema.safeParse(groupFields(formData));
  if (!parsed.success) {
    finish("/menu/topping", firstIssue(parsed.error), "error");
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("modifier_groups")
    .update({
      name: parsed.data.name,
      description: parsed.data.description || null,
      is_required: parsed.data.isRequired,
      min_select: parsed.data.minSelect,
      max_select: parsed.data.maxSelect,
    })
    .eq("id", id);

  if (error) {
    finish(
      "/menu/topping",
      error.code === "23505"
        ? "Nama grup topping sudah dipakai."
        : "Gagal menyimpan grup topping.",
      "error",
    );
  }
  finish("/menu/topping", "Grup topping diperbarui.");
}

export async function toggleModifierGroupActive(formData: FormData) {
  if (!(await canManageMenu())) {
    finish("/menu/topping", NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (!UUID_RE.test(id)) {
    finish("/menu/topping", "Grup topping tidak valid.", "error");
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("modifier_groups")
    .update({ is_active: active })
    .eq("id", id);

  if (error) {
    finish("/menu/topping", "Gagal mengubah status grup topping.", "error");
  }
  finish(
    "/menu/topping",
    active ? "Grup topping diaktifkan." : "Grup topping dinonaktifkan.",
  );
}

export async function deleteModifierGroup(formData: FormData) {
  if (!(await canManageMenu())) {
    finish("/menu/topping", NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) {
    finish("/menu/topping", "Grup topping tidak valid.", "error");
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("modifier_groups")
    .delete()
    .eq("id", id);

  if (error) finish("/menu/topping", "Gagal menghapus grup topping.", "error");
  finish("/menu/topping", "Grup topping beserta pilihannya dihapus.");
}

// ---------------------------------------------------------------------------
// Modifier options (topping)
// ---------------------------------------------------------------------------

export async function createModifier(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await canManageMenu();
  if (!session) return { error: NO_ACCESS };

  const groupId = String(formData.get("groupId") ?? "");
  if (!UUID_RE.test(groupId)) return { error: "Grup topping tidak valid." };

  const parsed = variantSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    price: priceFrom(formData, "price"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const { error } = await admin.from("modifiers").insert({
    group_id: groupId,
    name: parsed.data.name,
    price: parsed.data.price,
  });

  if (error) {
    return {
      error:
        error.code === "23505"
          ? "Nama pilihan sudah ada di grup ini."
          : "Gagal menambah pilihan. Coba lagi.",
    };
  }

  await writeAuditLog(admin, {
    action: "price",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Pilihan topping ${parsed.data.name} ditambahkan dengan harga Rp ${parsed.data.price.toLocaleString("id-ID")}.`,
    amount: parsed.data.price,
    entityType: "modifier",
    entityLabel: parsed.data.name,
    details: { groupId, name: parsed.data.name, price: parsed.data.price },
  });

  revalidatePath("/menu/topping");
  updateTag("kasir-menu");
  return { success: `Pilihan ${parsed.data.name} ditambahkan.` };
}

export async function updateModifier(formData: FormData) {
  const session = await canManageMenu();
  if (!session) {
    finish("/menu/topping", NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) {
    finish("/menu/topping", "Pilihan tidak valid.", "error");
  }

  const parsed = variantSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    price: priceFrom(formData, "price"),
  });
  if (!parsed.success) {
    finish("/menu/topping", firstIssue(parsed.error), "error");
  }

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("modifiers")
    .select("name, price, group_id")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin
    .from("modifiers")
    .update({ name: parsed.data.name, price: parsed.data.price })
    .eq("id", id);

  if (error) {
    finish(
      "/menu/topping",
      error.code === "23505"
        ? "Nama pilihan sudah ada di grup ini."
        : "Gagal menyimpan pilihan.",
      "error",
    );
  }

  const oldPrice = Number(before?.price ?? 0);
  const oldName = (before?.name as string) || "Pilihan";
  const priceChanged = Boolean(before) && oldPrice !== parsed.data.price;
  await writeAuditLog(admin, {
    action: priceChanged ? "price" : "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: priceChanged
      ? `Harga topping ${parsed.data.name} diubah Rp ${oldPrice.toLocaleString("id-ID")} → Rp ${parsed.data.price.toLocaleString("id-ID")}.`
      : `Pilihan topping ${parsed.data.name} diperbarui${oldName !== parsed.data.name ? ` (sebelumnya ${oldName})` : ""}.`,
    amount: parsed.data.price,
    entityType: "modifier",
    entityLabel: parsed.data.name,
    details: {
      modifierId: id,
      groupId: before?.group_id ?? null,
      oldName,
      newName: parsed.data.name,
      oldPrice,
      newPrice: parsed.data.price,
    },
  });
  finish("/menu/topping", "Pilihan topping diperbarui.");
}

export async function deleteModifier(formData: FormData) {
  const session = await canManageMenu();
  if (!session) {
    finish("/menu/topping", NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) {
    finish("/menu/topping", "Pilihan tidak valid.", "error");
  }

  const admin = createAdminClient();
  const { data: before } = await admin
    .from("modifiers")
    .select("name, price, group_id")
    .eq("id", id)
    .maybeSingle();
  const { error } = await admin.from("modifiers").delete().eq("id", id);

  if (error) finish("/menu/topping", "Gagal menghapus pilihan.", "error");

  const label = (before?.name as string) || id;
  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Pilihan topping ${label} dihapus.`,
    amount: Number(before?.price ?? 0),
    entityType: "modifier",
    entityLabel: label,
    details: {
      modifierId: id,
      groupId: before?.group_id ?? null,
      price: Number(before?.price ?? 0),
    },
  });
  finish("/menu/topping", "Pilihan topping dihapus.");
}

// ---------------------------------------------------------------------------
// Product <-> modifier groups
// ---------------------------------------------------------------------------

export async function setProductModifierGroups(formData: FormData) {
  const productId = String(formData.get("productId") ?? "");
  const path = UUID_RE.test(productId) ? `/menu/${productId}` : "/menu";
  if (!(await canManageMenu())) finish(path, NO_ACCESS, "error");
  if (!UUID_RE.test(productId)) finish("/menu", "Produk tidak valid.", "error");

  const groupIds = Array.from(
    new Set(
      formData
        .getAll("groupIds")
        .map((value) => String(value))
        .filter((value) => UUID_RE.test(value)),
    ),
  );

  const admin = createAdminClient();
  const { error: deleteError } = await admin
    .from("product_modifier_groups")
    .delete()
    .eq("product_id", productId);

  if (deleteError) finish(path, "Gagal menyimpan topping produk.", "error");

  if (groupIds.length > 0) {
    const { error: insertError } = await admin
      .from("product_modifier_groups")
      .insert(groupIds.map((groupId) => ({ product_id: productId, group_id: groupId })));

    if (insertError) finish(path, "Gagal menyimpan topping produk.", "error");
  }

  finish(path, "Topping produk diperbarui.");
}
