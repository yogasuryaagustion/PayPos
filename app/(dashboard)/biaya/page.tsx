import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { BarChart3, Trash2, Wallet } from "lucide-react";
import { deleteOperatingExpense } from "@/app/actions/expenses";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_BADGE,
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
  type ExpenseCategory,
} from "@/lib/expenses/constants";
import { formatRupiah } from "@/lib/menu/format";
import {
  addDays,
  formatDateLabel,
  isValidDateStr,
  jakartaToday,
} from "@/lib/reports/date";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Biaya operasional",
};

export default function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<ExpensesSkeleton />}>
      <ExpensesContent searchParams={searchParams} />
    </Suspense>
  );
}

type ExpenseRow = {
  id: string;
  expenseDate: string;
  category: ExpenseCategory;
  amount: number;
  note: string | null;
  createdByName: string;
  createdAt: string;
};

async function ExpensesContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([
    requirePermission(PERMISSIONS.expensesManage),
    searchParams,
  ]);
  const supabase = await createClient();

  const today = jakartaToday();
  const rawFrom = typeof params.dari === "string" ? params.dari : "";
  const rawTo = typeof params.sampai === "string" ? params.sampai : "";

  let from = isValidDateStr(rawFrom) ? rawFrom : `${today.slice(0, 8)}01`;
  let to = isValidDateStr(rawTo) ? rawTo : today;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  const minFrom = addDays(to, -365);
  if (from < minFrom) from = minFrom;

  const { data: expensesData } = await supabase
    .from("operating_expenses")
    .select(
      "id, expense_date, category, amount, note, created_by_name, created_at",
    )
    .gte("expense_date", from)
    .lte("expense_date", to)
    .order("expense_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);

  const rows: ExpenseRow[] = (expensesData ?? []).map((row) => ({
    id: row.id as string,
    expenseDate: String(row.expense_date ?? ""),
    category: isExpenseCategory(row.category) ? row.category : "other",
    amount: Number(row.amount ?? 0),
    note: (row.note as string | null) ?? null,
    createdByName: (row.created_by_name as string) || "Pengguna",
    createdAt: row.created_at as string,
  }));

  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const byCategory = new Map<ExpenseCategory, { count: number; amount: number }>();
  for (const row of rows) {
    const entry = byCategory.get(row.category) ?? { count: 0, amount: 0 };
    entry.count += 1;
    entry.amount += row.amount;
    byCategory.set(row.category, entry);
  }
  const categorySummary = Array.from(byCategory.entries())
    .map(([category, entry]) => ({
      category,
      label: EXPENSE_CATEGORY_LABEL[category],
      badge: EXPENSE_CATEGORY_BADGE[category],
      ...entry,
    }))
    .sort((a, b) => b.amount - a.amount);
  const topCategory = categorySummary[0] ?? null;

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/laporan?dari=${from}&sampai=${to}`}
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <BarChart3 className="h-4 w-4" />
          Lihat laporan laba bersih
        </Link>
        <a
          href={`/laporan/ekspor?jenis=biaya&dari=${from}&sampai=${to}`}
          download
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          Ekspor CSV biaya
        </a>
      </div>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Biaya operasional
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Catat sewa, gaji, listrik, gas, kemasan, dan biaya toko lain. Total
          biaya pada rentang tanggal masuk ke laporan laba bersih.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Total biaya rentang ini
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {formatRupiah(total)}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            {formatDateLabel(from)} – {formatDateLabel(to)}
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Jumlah catatan
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {rows.length}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            Biaya yang tercatat pada rentang ini
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Kategori terbesar
          </p>
          <p className="mt-2 text-[22px] leading-tight font-bold tracking-[-0.03em]">
            {topCategory ? topCategory.label : "—"}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            {topCategory ? formatRupiah(topCategory.amount) : "Belum ada biaya"}
          </p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
        <ExpenseForm defaultDate={today} />

        <Card className="p-0">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5 pb-4">
            <div>
              <CardTitle>Riwayat biaya operasional</CardTitle>
              <CardDescription>
                {rows.length} catatan pada rentang ini. Hapus catatan yang
                salah agar laporan tetap akurat.
              </CardDescription>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
              <Wallet className="h-[18px] w-[18px]" />
            </span>
          </div>

          <form
            method="get"
            action="/biaya"
            className="flex flex-wrap items-end gap-3 border-t border-white/55 px-5 py-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="expense-from"
                className="block text-[12px] font-medium text-ios-secondary"
              >
                Dari tanggal
              </label>
              <Input
                id="expense-from"
                type="date"
                name="dari"
                defaultValue={from}
                className="h-10 w-[150px] text-[13px]"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="expense-to"
                className="block text-[12px] font-medium text-ios-secondary"
              >
                Sampai tanggal
              </label>
              <Input
                id="expense-to"
                type="date"
                name="sampai"
                defaultValue={to}
                className="h-10 w-[150px] text-[13px]"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm" className="h-10 rounded-full px-4">
              Tampilkan
            </Button>
          </form>

          {categorySummary.length > 0 ? (
            <div className="flex flex-wrap gap-2 border-t border-white/55 px-5 py-3.5">
              {categorySummary.map((row) => (
                <span
                  key={row.category}
                  className="inline-flex items-center gap-2 rounded-full border border-white/75 bg-white/35 py-1 pr-3 pl-1.5 text-[12px]"
                >
                  <Badge className={row.badge}>{row.label}</Badge>
                  <span className="font-semibold">{formatRupiah(row.amount)}</span>
                  <span className="text-ios-secondary">({row.count})</span>
                </span>
              ))}
            </div>
          ) : null}

          <ul className="divide-y divide-white/55 border-t border-white/55">
            {rows.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={EXPENSE_CATEGORY_BADGE[row.category]}>
                      {EXPENSE_CATEGORY_LABEL[row.category]}
                    </Badge>
                    <span className="text-[13px] font-semibold">
                      {formatDateLabel(row.expenseDate)}
                    </span>
                  </div>
                  <p className="mt-1 text-[13px] text-ios-secondary">
                    {row.note ? `${row.note} · ` : ""}
                    Dicatat {row.createdByName}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[14px] font-semibold text-[#b25e00]">
                    {formatRupiah(row.amount)}
                  </span>
                  <form action={deleteOperatingExpense}>
                    <input type="hidden" name="id" value={row.id} />
                    <ConfirmButton
                      type="submit"
                      variant="danger"
                      size="sm"
                      className="rounded-full px-3"
                      confirm={`Hapus biaya ${EXPENSE_CATEGORY_LABEL[row.category]} ${formatRupiah(row.amount)} tanggal ${formatDateLabel(row.expenseDate)}?`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus
                    </ConfirmButton>
                  </form>
                </div>
              </li>
            ))}
            {rows.length === 0 ? (
              <li className="px-5 py-10 text-center text-[14px] text-ios-secondary">
                Belum ada biaya operasional pada rentang ini. Catat biaya
                pertama lewat formulir di sebelah kiri, atau ubah rentang
                tanggal.
              </li>
            ) : null}
          </ul>
        </Card>
      </div>

      <Card className="bg-white/55">
        <CardTitle className="text-[16px]">Kategori biaya</CardTitle>
        <CardDescription>
          Pilih kategori yang paling sesuai saat mencatat biaya. Semua kategori
          dijumlahkan ke biaya operasional di laporan.
        </CardDescription>
        <div className="mt-3 flex flex-wrap gap-2">
          {EXPENSE_CATEGORIES.map((category) => (
            <Badge key={category.value} className={category.badge}>
              {category.label}
            </Badge>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ExpensesSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-56 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-72 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-[122px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
        <div className="h-[460px] animate-pulse rounded-[26px] bg-white/45" />
        <div className="h-[420px] animate-pulse rounded-[26px] bg-white/45" />
      </div>
    </div>
  );
}
