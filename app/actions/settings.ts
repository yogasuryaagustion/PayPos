"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

export type SettingsFormState = { error?: string; success?: string };

const NO_SETTINGS_ACCESS =
  "Anda tidak punya akses untuk mengubah pengaturan toko.";

function roundRate(value: number) {
  return Math.round(value * 100) / 100;
}

function parseRate(value: FormDataEntryValue | null): number {
  const raw = String(value ?? "").trim().replace(",", ".");
  if (!raw) return 0;
  return Number(raw);
}

const settingsSchema = z.object({
  storeName: z
    .string()
    .trim()
    .min(1, { error: "Nama toko wajib diisi." })
    .max(80, { error: "Nama toko terlalu panjang." }),
  taxRate: z
    .number({ error: "Pajak tidak valid." })
    .min(0, { error: "Pajak tidak boleh negatif." })
    .max(100, { error: "Pajak maksimal 100%." }),
  serviceRate: z
    .number({ error: "Biaya layanan tidak valid." })
    .min(0, { error: "Biaya layanan tidak boleh negatif." })
    .max(100, { error: "Biaya layanan maksimal 100%." }),
  receiptText: z
    .string()
    .trim()
    .max(300, { error: "Teks struk maksimal 300 karakter." }),
});

export async function updateStoreSettings(
  _prev: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.settingsManage)) {
    return { error: NO_SETTINGS_ACCESS };
  }

  const parsed = settingsSchema.safeParse({
    storeName: String(formData.get("storeName") ?? ""),
    taxRate: parseRate(formData.get("taxRate")),
    serviceRate: parseRate(formData.get("serviceRate")),
    receiptText: String(formData.get("receiptText") ?? ""),
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Data tidak valid.",
    };
  }

  const admin = createAdminClient();
  const { error } = await admin.from("store_settings").upsert(
    {
      id: 1,
      store_name: parsed.data.storeName,
      tax_rate: roundRate(parsed.data.taxRate),
      service_rate: roundRate(parsed.data.serviceRate),
      receipt_text: parsed.data.receiptText,
      updated_by: session.user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );

  if (error) {
    return { error: "Gagal menyimpan pengaturan toko. Coba lagi." };
  }

  revalidatePath("/pengaturan");
  revalidatePath("/kasir", "layout");
  revalidatePath("/pesanan", "layout");

  return { success: "Pengaturan toko disimpan." };
}
