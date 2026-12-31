"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { validateStaticQrisPayload } from "@/lib/qris/emv";
import { createAdminClient } from "@/lib/supabase/admin";

export type SettingsFormState = { error?: string; success?: string };

const NO_SETTINGS_ACCESS =
  "Anda tidak punya akses untuk mengubah pengaturan toko.";

const QRIS_MAX_BYTES = 1_048_576;
const QRIS_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

type QrisImageUpdate =
  | { kind: "none" }
  | { kind: "remove" }
  | { kind: "set"; dataUrl: string };

async function readQrisImageUpdate(
  formData: FormData,
): Promise<{ update: QrisImageUpdate; error?: string }> {
  const file = formData.get("qrisImage");
  const remove = String(formData.get("removeQris") ?? "") === "1";

  if (file instanceof File && file.size > 0) {
    if (!QRIS_IMAGE_TYPES.has(file.type)) {
      return {
        update: { kind: "none" },
        error: "Format gambar QRIS harus PNG, JPG, atau WebP.",
      };
    }
    if (file.size > QRIS_MAX_BYTES) {
      return {
        update: { kind: "none" },
        error: "Ukuran gambar QRIS maksimal 1 MB.",
      };
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > QRIS_MAX_BYTES) {
      return {
        update: { kind: "none" },
        error: "Ukuran gambar QRIS maksimal 1 MB.",
      };
    }
    return {
      update: {
        kind: "set",
        dataUrl: `data:${file.type};base64,${buffer.toString("base64")}`,
      },
    };
  }

  return { update: remove ? { kind: "remove" } : { kind: "none" } };
}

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

  const qris = await readQrisImageUpdate(formData);
  if (qris.error) return { error: qris.error };

  const rawQrisPayload = String(formData.get("qrisPayload") ?? "").trim();
  let qrisPayload: string | null = null;
  if (rawQrisPayload) {
    const validated = validateStaticQrisPayload(rawQrisPayload);
    if (!validated.payload) {
      return { error: validated.error ?? "Payload QRIS tidak valid." };
    }
    qrisPayload = validated.payload;
  }

  const admin = createAdminClient();
  const storeUpdate: Record<string, unknown> = {
    id: 1,
    store_name: parsed.data.storeName,
    tax_rate: roundRate(parsed.data.taxRate),
    service_rate: roundRate(parsed.data.serviceRate),
    receipt_text: parsed.data.receiptText,
    updated_by: session.user.id,
    updated_at: new Date().toISOString(),
  };
  if (qris.update.kind === "set") storeUpdate.qris_image = qris.update.dataUrl;
  if (qris.update.kind === "remove") storeUpdate.qris_image = null;
  storeUpdate.qris_payload = qrisPayload;

  const { error } = await admin
    .from("store_settings")
    .upsert(storeUpdate, { onConflict: "id" });

  if (error) {
    if (error.message?.includes("qris_payload")) {
      return {
        error:
          "Kolom QRIS dinamis belum ada di database. Terapkan migrasi supabase/migrations/0022_store_qris_payload.sql terlebih dahulu.",
      };
    }
    return { error: "Gagal menyimpan pengaturan toko. Coba lagi." };
  }

  const qrisNote = `${
    qris.update.kind === "set"
      ? " Gambar QRIS diperbarui."
      : qris.update.kind === "remove"
        ? " Gambar QRIS dihapus."
        : ""
  }${qrisPayload ? " Payload QRIS dinamis disimpan." : " Payload QRIS dinamis dikosongkan."}`;

  await writeAuditLog(admin, {
    action: "settings",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Pengaturan toko disimpan: nama ${parsed.data.storeName}, pajak ${roundRate(parsed.data.taxRate)}%, layanan ${roundRate(parsed.data.serviceRate)}%.${qrisNote}`,
    entityType: "settings",
    entityLabel: parsed.data.storeName,
    details: {
      storeName: parsed.data.storeName,
      taxRate: roundRate(parsed.data.taxRate),
      serviceRate: roundRate(parsed.data.serviceRate),
      receiptText: parsed.data.receiptText,
      qrisImageChanged: qris.update.kind !== "none",
      qrisImageRemoved: qris.update.kind === "remove",
      qrisDynamicEnabled: qrisPayload !== null,
    },
  });

  revalidatePath("/pengaturan");
  revalidatePath("/kasir", "layout");
  revalidatePath("/kasir/struk", "layout");
  revalidatePath("/pesanan", "layout");
  updateTag("store-settings");

  return {
    success:
      qris.update.kind === "set"
        ? "Pengaturan toko dan gambar QRIS disimpan."
        : qris.update.kind === "remove"
          ? "Pengaturan toko disimpan. Gambar QRIS dihapus."
          : qrisPayload
            ? "Pengaturan toko disimpan. Kode QRIS dinamis aktif."
            : "Pengaturan toko disimpan.",
  };
}
