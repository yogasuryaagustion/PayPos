"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/menu/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type AvailabilityResult = {
  error?: string;
  success?: string;
};

const inputSchema = z.object({
  productId: z.string().regex(UUID_RE, { error: "Produk tidak valid." }),
  available: z.boolean({ error: "Status ketersediaan tidak valid." }),
});

/**
 * Quickly marks a menu as habis (inactive) or available again.
 * Allowed for roles with products.availability, and for menu managers.
 */
export async function setProductAvailability(input: {
  productId: string;
  available: boolean;
}): Promise<AvailabilityResult> {
  const session = await getSession();
  const canSetAvailability = Boolean(
    session?.permissions.includes(PERMISSIONS.productsAvailability) ||
      session?.permissions.includes(PERMISSIONS.productsManage),
  );
  if (!session || !canSetAvailability) {
    return { error: "Anda tidak punya akses untuk mengubah ketersediaan menu." };
  }

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  const { productId, available } = parsed.data;
  const admin = createAdminClient();
  const { data: product, error: readError } = await admin
    .from("products")
    .select("id, name, base_price, is_active")
    .eq("id", productId)
    .maybeSingle();

  if (readError) return { error: "Gagal memeriksa produk. Coba lagi." };
  if (!product) return { error: "Produk tidak ditemukan." };

  const name = (product.name as string) || "Produk";
  if (Boolean(product.is_active) === available) {
    return {
      success: available
        ? `${name} sudah tersedia.`
        : `${name} sudah ditandai habis.`,
    };
  }

  const { error } = await admin
    .from("products")
    .update({ is_active: available })
    .eq("id", productId);

  if (error) return { error: "Gagal mengubah ketersediaan menu. Coba lagi." };

  await writeAuditLog(admin, {
    action: "menu",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: available
      ? `Menu ${name} tersedia kembali.`
      : `Menu ${name} ditandai habis.`,
    amount: Number(product.base_price ?? 0),
    entityType: "product",
    entityLabel: name,
    details: { productId, isActive: available, source: "quick" },
  });

  revalidatePath("/kasir");
  revalidatePath("/dapur");
  revalidatePath("/menu");
  revalidatePath(`/menu/${productId}`);
  revalidatePath("/dashboard");
  updateTag("kasir-menu");

  return {
    success: available
      ? `${name} tersedia kembali.`
      : `${name} ditandai habis.`,
  };
}
