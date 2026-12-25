"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import {
  computeVoucherDiscount,
  isDiscountType,
  type DiscountType,
} from "@/lib/discounts/calc";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { isValidDateStr } from "@/lib/reports/date";
import { createAdminClient } from "@/lib/supabase/admin";

export type VoucherFormState = { error?: string; success?: string };

export type VoucherPreviewResult =
  | {
      error: string;
      voucher?: undefined;
    }
  | {
      error?: undefined;
      voucher: {
        code: string;
        name: string;
        discountType: DiscountType;
        discountValue: number;
        minPurchase: number;
        maxDiscount: number | null;
        discountAmount: number;
      };
    };

const PATH = "/diskon";
const NO_ACCESS = "Anda tidak punya akses untuk mengelola diskon dan voucher.";

function priceFrom(formData: FormData, key: string): number {
  const digits = String(formData.get(key) ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Data tidak valid.";
}

function finish(message: string, key: "ok" | "error" = "ok"): never {
  revalidatePath(PATH);
  redirect(`${PATH}?${key}=${encodeURIComponent(message)}`);
}

async function canManageVouchers() {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.discountsManage)) return null;
  return session;
}

const voucherFields = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{3,24}$/, {
        error: "Kode 3–24 karakter. Pakai huruf, angka, atau tanda minus.",
      }),
    name: z
      .string()
      .trim()
      .min(2, { error: "Nama voucher minimal 2 karakter." })
      .max(80, { error: "Nama voucher terlalu panjang." }),
    description: z
      .string()
      .trim()
      .max(200, { error: "Keterangan terlalu panjang." }),
    discountType: z.enum(["percent", "fixed"], {
      error: "Jenis diskon tidak valid.",
    }),
    discountValue: z
      .number({ error: "Nilai diskon tidak valid." })
      .int({ error: "Nilai diskon tidak valid." })
      .min(1, { error: "Nilai diskon minimal 1." })
      .max(1_000_000_000, { error: "Nilai diskon terlalu besar." }),
    minPurchase: z
      .number({ error: "Minimal pembelian tidak valid." })
      .int({ error: "Minimal pembelian tidak valid." })
      .min(0, { error: "Minimal pembelian tidak boleh negatif." })
      .max(1_000_000_000, { error: "Minimal pembelian terlalu besar." }),
    maxDiscount: z
      .number({ error: "Batas diskon tidak valid." })
      .int({ error: "Batas diskon tidak valid." })
      .min(0, { error: "Batas diskon tidak boleh negatif." })
      .max(1_000_000_000, { error: "Batas diskon terlalu besar." }),
    startsAt: z.string().trim(),
    endsAt: z.string().trim(),
    usageLimit: z
      .number({ error: "Batas pemakaian tidak valid." })
      .int({ error: "Batas pemakaian tidak valid." })
      .min(0, { error: "Batas pemakaian tidak boleh negatif." })
      .max(1_000_000, { error: "Batas pemakaian terlalu besar." }),
    isActive: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.discountType === "percent" && value.discountValue > 100) {
      ctx.addIssue({
        code: "custom",
        path: ["discountValue"],
        message: "Diskon persen maksimal 100%.",
      });
    }
    if (value.startsAt && !isValidDateStr(value.startsAt)) {
      ctx.addIssue({
        code: "custom",
        path: ["startsAt"],
        message: "Tanggal mulai tidak valid.",
      });
    }
    if (value.endsAt && !isValidDateStr(value.endsAt)) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "Tanggal selesai tidak valid.",
      });
    }
    if (
      value.startsAt &&
      value.endsAt &&
      isValidDateStr(value.startsAt) &&
      isValidDateStr(value.endsAt) &&
      value.startsAt > value.endsAt
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "Tanggal selesai tidak boleh sebelum tanggal mulai.",
      });
    }
  });

function voucherFieldsFrom(formData: FormData) {
  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    discountType: String(formData.get("discountType") ?? ""),
    discountValue: priceFrom(formData, "discountValue"),
    minPurchase: priceFrom(formData, "minPurchase"),
    maxDiscount: priceFrom(formData, "maxDiscount"),
    startsAt: String(formData.get("startsAt") ?? ""),
    endsAt: String(formData.get("endsAt") ?? ""),
    usageLimit: priceFrom(formData, "usageLimit"),
    isActive: formData.get("isActive") === "on",
  };
}

function voucherRow(data: z.infer<typeof voucherFields>) {
  return {
    code: data.code,
    name: data.name,
    description: data.description || null,
    discount_type: data.discountType,
    discount_value: data.discountValue,
    min_purchase: data.minPurchase,
    max_discount:
      data.discountType === "percent" && data.maxDiscount > 0
        ? data.maxDiscount
        : null,
    starts_at: data.startsAt ? `${data.startsAt}T00:00:00+07:00` : null,
    ends_at: data.endsAt ? `${data.endsAt}T23:59:59.999+07:00` : null,
    usage_limit: data.usageLimit > 0 ? data.usageLimit : null,
    is_active: data.isActive,
  };
}

export async function createVoucher(
  _prev: VoucherFormState,
  formData: FormData,
): Promise<VoucherFormState> {
  const session = await canManageVouchers();
  if (!session) return { error: NO_ACCESS };

  const parsed = voucherFields.safeParse(voucherFieldsFrom(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const admin = createAdminClient();
  const actor = actorLabel(session.profile);
  const { data, error } = await admin
    .from("vouchers")
    .insert({
      ...voucherRow(parsed.data),
      created_by: session.user.id,
      created_by_name: actor,
    })
    .select("id, code, name")
    .single();

  if (error || !data) {
    return {
      error:
        error?.code === "23505"
          ? "Kode voucher sudah dipakai."
          : "Gagal menyimpan voucher. Coba lagi.",
    };
  }

  await writeAuditLog(admin, {
    action: "voucher",
    actorId: session.user.id,
    actorName: actor,
    reason: `Voucher ${data.code} (${data.name}) dibuat.`,
    entityType: "voucher",
    entityLabel: data.code as string,
    details: {
      voucherId: data.id,
      discountType: parsed.data.discountType,
      discountValue: parsed.data.discountValue,
      minPurchase: parsed.data.minPurchase,
      maxDiscount:
        parsed.data.discountType === "percent" ? parsed.data.maxDiscount : null,
      startsAt: parsed.data.startsAt || null,
      endsAt: parsed.data.endsAt || null,
      usageLimit: parsed.data.usageLimit || null,
      isActive: parsed.data.isActive,
    },
  });

  revalidatePath(PATH);
  return { success: `Voucher ${data.code} dibuat.` };
}

export async function updateVoucher(formData: FormData) {
  const session = await canManageVouchers();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Voucher tidak valid.", "error");

  const parsed = voucherFields.safeParse(voucherFieldsFrom(formData));
  if (!parsed.success) finish(firstIssue(parsed.error), "error");

  const admin = createAdminClient();
  const { error } = await admin
    .from("vouchers")
    .update(voucherRow(parsed.data))
    .eq("id", id);

  if (error) {
    finish(
      error.code === "23505"
        ? "Kode voucher sudah dipakai."
        : "Gagal menyimpan voucher. Coba lagi.",
      "error",
    );
  }

  await writeAuditLog(admin, {
    action: "voucher",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Voucher ${parsed.data.code} diperbarui.`,
    entityType: "voucher",
    entityLabel: parsed.data.code,
    details: {
      voucherId: id,
      discountType: parsed.data.discountType,
      discountValue: parsed.data.discountValue,
      minPurchase: parsed.data.minPurchase,
      maxDiscount:
        parsed.data.discountType === "percent" ? parsed.data.maxDiscount : null,
      startsAt: parsed.data.startsAt || null,
      endsAt: parsed.data.endsAt || null,
      usageLimit: parsed.data.usageLimit || null,
      isActive: parsed.data.isActive,
    },
  });

  finish(`Voucher ${parsed.data.code} diperbarui.`);
}

export async function toggleVoucherActive(formData: FormData) {
  const session = await canManageVouchers();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") === "true";
  if (!UUID_RE.test(id)) finish("Voucher tidak valid.", "error");

  const admin = createAdminClient();
  const { data: voucher } = await admin
    .from("vouchers")
    .select("id, code, name")
    .eq("id", id)
    .maybeSingle();
  if (!voucher) finish("Voucher tidak ditemukan.", "error");

  const { error } = await admin
    .from("vouchers")
    .update({ is_active: active })
    .eq("id", id);
  if (error) finish("Gagal mengubah status voucher.", "error");

  await writeAuditLog(admin, {
    action: "voucher",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Voucher ${voucher.code} ${active ? "diaktifkan" : "dinonaktifkan"}.`,
    entityType: "voucher",
    entityLabel: voucher.code as string,
    details: { voucherId: id, isActive: active },
  });

  finish(
    active
      ? `Voucher ${voucher.code} diaktifkan.`
      : `Voucher ${voucher.code} dinonaktifkan.`,
  );
}

export async function deleteVoucher(formData: FormData) {
  const session = await canManageVouchers();
  if (!session) finish(NO_ACCESS, "error");

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) finish("Voucher tidak valid.", "error");

  const admin = createAdminClient();
  const { data: voucher } = await admin
    .from("vouchers")
    .select("id, code, name")
    .eq("id", id)
    .maybeSingle();
  if (!voucher) finish("Voucher tidak ditemukan.", "error");

  const { error } = await admin.from("vouchers").delete().eq("id", id);
  if (error) finish("Gagal menghapus voucher. Coba lagi.", "error");

  await writeAuditLog(admin, {
    action: "voucher",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Voucher ${voucher.code} (${voucher.name}) dihapus.`,
    entityType: "voucher",
    entityLabel: voucher.code as string,
    details: { voucherId: id },
  });

  finish(`Voucher ${voucher.code} dihapus.`);
}

const previewSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, { error: "Masukkan kode voucher." })
    .max(40, { error: "Kode voucher terlalu panjang." }),
  subtotal: z
    .number({ error: "Subtotal tidak valid." })
    .int({ error: "Subtotal tidak valid." })
    .min(0, { error: "Subtotal tidak valid." })
    .max(1_000_000_000, { error: "Subtotal terlalu besar." }),
});

/** Validates a voucher code for the POS and returns its discount. */
export async function previewVoucher(input: {
  code: string;
  subtotal: number;
}): Promise<VoucherPreviewResult> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.posUse)) {
    return { error: "Anda tidak punya akses ke halaman kasir." };
  }

  const parsed = previewSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const code = parsed.data.code.toUpperCase();
  const subtotal = parsed.data.subtotal;

  const admin = createAdminClient();
  const { data: voucher } = await admin
    .from("vouchers")
    .select(
      "id, code, name, discount_type, discount_value, min_purchase, max_discount, starts_at, ends_at, usage_limit, is_active",
    )
    .ilike("code", code)
    .maybeSingle();

  if (!voucher) return { error: "Kode voucher tidak ditemukan." };
  if (!voucher.is_active) return { error: "Voucher ini sedang nonaktif." };

  const now = Date.now();
  if (voucher.starts_at && new Date(voucher.starts_at as string).getTime() > now) {
    return { error: "Voucher ini belum berlaku." };
  }
  if (voucher.ends_at && new Date(voucher.ends_at as string).getTime() < now) {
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
      error: `Voucher berlaku untuk pembelian minimal ${formatRupiah(Number(voucher.min_purchase ?? 0))}.`,
    };
  }

  const discountType: DiscountType = isDiscountType(voucher.discount_type)
    ? voucher.discount_type
    : "fixed";
  const discountValue = Number(voucher.discount_value ?? 0);
  const maxDiscount =
    voucher.max_discount === null || voucher.max_discount === undefined
      ? null
      : Number(voucher.max_discount);

  const discountAmount = computeVoucherDiscount(subtotal, {
    discount_type: discountType,
    discount_value: discountValue,
    min_purchase: Number(voucher.min_purchase ?? 0),
    max_discount: maxDiscount,
  });

  if (discountAmount <= 0) {
    return { error: "Voucher tidak menghasilkan diskon untuk pesanan ini." };
  }

  return {
    voucher: {
      code: (voucher.code as string) || code,
      name: voucher.name as string,
      discountType,
      discountValue,
      minPurchase: Number(voucher.min_purchase ?? 0),
      maxDiscount,
      discountAmount,
    },
  };
}
