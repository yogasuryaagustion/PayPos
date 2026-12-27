"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import {
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
} from "@/lib/expenses/constants";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { formatDateLabel, isValidDateStr } from "@/lib/reports/date";
import { createAdminClient } from "@/lib/supabase/admin";

export type ExpenseFormState = { error?: string; success?: string };

const PATH = "/biaya";
const NO_ACCESS =
  "Anda tidak punya akses untuk mengelola biaya operasional.";

function finish(message: string, key: "ok" | "error" = "ok"): never {
  revalidatePath(PATH);
  revalidatePath("/laporan");
  redirect(`${PATH}?${key}=${encodeURIComponent(message)}`);
}

function amountFrom(formData: FormData) {
  const digits = String(formData.get("amount") ?? "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

const expenseSchema = z.object({
  expenseDate: z
    .string()
    .refine(isValidDateStr, { error: "Tanggal biaya tidak valid." }),
  category: z
    .string()
    .refine(isExpenseCategory, { error: "Kategori biaya tidak valid." }),
  amount: z
    .number({ error: "Jumlah biaya tidak valid." })
    .int({ error: "Jumlah biaya tidak valid." })
    .min(1, { error: "Jumlah biaya wajib diisi dan lebih dari Rp 0." })
    .max(1_000_000_000, { error: "Jumlah biaya terlalu besar." }),
  note: z
    .string()
    .trim()
    .max(200, { error: "Catatan terlalu panjang." }),
});

export async function createOperatingExpense(
  _prev: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.expensesManage)) {
    return { error: NO_ACCESS };
  }

  const parsed = expenseSchema.safeParse({
    expenseDate: String(formData.get("expenseDate") ?? ""),
    category: String(formData.get("category") ?? ""),
    amount: amountFrom(formData),
    note: String(formData.get("note") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }
  if (!isExpenseCategory(parsed.data.category)) {
    return { error: "Kategori biaya tidak valid." };
  }

  const category = parsed.data.category;
  const categoryLabel = EXPENSE_CATEGORY_LABEL[category];
  const note = parsed.data.note;
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("operating_expenses")
    .insert({
      expense_date: parsed.data.expenseDate,
      category,
      amount: parsed.data.amount,
      note: note || null,
      created_by: session.user.id,
      created_by_name: actorLabel(session.profile),
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: "Gagal menyimpan biaya operasional. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "expense",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    amount: parsed.data.amount,
    reason: `Biaya operasional dicatat: ${categoryLabel} ${formatDateLabel(parsed.data.expenseDate)} senilai ${formatRupiah(parsed.data.amount)}${note ? `. Catatan: ${note}` : ""}.`,
    entityType: "operating_expense",
    entityLabel: `${categoryLabel} · ${formatRupiah(parsed.data.amount)}`,
    details: {
      expenseId: data.id as string,
      expenseDate: parsed.data.expenseDate,
      category,
      amount: parsed.data.amount,
      note: note || null,
    },
  });

  revalidatePath(PATH);
  revalidatePath("/laporan");
  return {
    success: `Biaya ${categoryLabel} ${formatRupiah(parsed.data.amount)} dicatat.`,
  };
}

export async function deleteOperatingExpense(formData: FormData) {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.expensesManage)) {
    finish(NO_ACCESS, "error");
  }

  const id = String(formData.get("id") ?? "");
  if (!UUID_RE.test(id)) {
    finish("Biaya operasional tidak ditemukan.", "error");
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("operating_expenses")
    .select("id, expense_date, category, amount, note")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    finish("Biaya operasional tidak ditemukan.", "error");
  }

  const { error } = await admin
    .from("operating_expenses")
    .delete()
    .eq("id", id);

  if (error) {
    finish("Gagal menghapus biaya operasional. Coba lagi.", "error");
  }

  const category = isExpenseCategory(existing.category)
    ? existing.category
    : "other";
  const categoryLabel = EXPENSE_CATEGORY_LABEL[category];
  const amount = Number(existing.amount ?? 0);

  await writeAuditLog(admin, {
    action: "expense",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    amount,
    reason: `Biaya operasional dihapus: ${categoryLabel} ${formatDateLabel(String(existing.expense_date))} senilai ${formatRupiah(amount)}${existing.note ? `. Catatan: ${existing.note}` : ""}.`,
    entityType: "operating_expense",
    entityLabel: `${categoryLabel} · ${formatRupiah(amount)}`,
    details: {
      expenseId: id,
      expenseDate: existing.expense_date as string,
      category,
      amount,
      note: (existing.note as string | null) ?? null,
    },
  });

  finish("Biaya operasional dihapus.");
}
