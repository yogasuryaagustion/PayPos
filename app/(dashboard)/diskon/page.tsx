import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Tag } from "lucide-react";
import { CreateVoucherForm } from "@/components/discounts/create-voucher-form";
import { VoucherRow, type VoucherView } from "@/components/discounts/voucher-row";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { isDiscountType } from "@/lib/discounts/calc";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Diskon & voucher",
};

export default function DiscountsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<DiscountsSkeleton />}>
      <DiscountsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DiscountsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([
    requirePermission(PERMISSIONS.discountsManage),
    searchParams,
  ]);
  const supabase = await createClient();

  const [{ data: voucherData }, { data: usageData }] = await Promise.all([
    supabase
      .from("vouchers")
      .select(
        "id, code, name, description, discount_type, discount_value, min_purchase, max_discount, starts_at, ends_at, usage_limit, is_active, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("orders")
      .select("voucher_id, status")
      .not("voucher_id", "is", null),
  ]);

  const usageByVoucher = new Map<string, number>();
  for (const row of usageData ?? []) {
    if (row.status === "cancelled" || row.status === "refunded") continue;
    const id = row.voucher_id as string | null;
    if (!id) continue;
    usageByVoucher.set(id, (usageByVoucher.get(id) ?? 0) + 1);
  }

  const now = new Date().getTime();
  const vouchers: VoucherView[] = (voucherData ?? []).map((row) => {
    const id = row.id as string;
    const usageCount = usageByVoucher.get(id) ?? 0;
    const usageLimit =
      row.usage_limit === null || row.usage_limit === undefined
        ? null
        : Number(row.usage_limit);
    const startsAt = (row.starts_at as string | null) ?? null;
    const endsAt = (row.ends_at as string | null) ?? null;
    const isActive = Boolean(row.is_active);

    let status: VoucherView["status"] = "inactive";
    if (!isActive) status = "inactive";
    else if (startsAt && new Date(startsAt).getTime() > now) status = "scheduled";
    else if (endsAt && new Date(endsAt).getTime() < now) status = "expired";
    else if (usageLimit !== null && usageCount >= usageLimit) status = "exhausted";
    else status = "active";

    return {
      id,
      code: (row.code as string) || "",
      name: (row.name as string) || "",
      description: (row.description as string | null) ?? "",
      discountType: isDiscountType(row.discount_type)
        ? row.discount_type
        : "fixed",
      discountValue: Number(row.discount_value ?? 0),
      minPurchase: Number(row.min_purchase ?? 0),
      maxDiscount:
        row.max_discount === null || row.max_discount === undefined
          ? null
          : Number(row.max_discount),
      startsAt,
      endsAt,
      usageLimit,
      isActive,
      usageCount,
      status,
    };
  });

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;
  const activeCount = vouchers.filter((voucher) => voucher.status === "active").length;
  const totalUsage = vouchers.reduce((sum, voucher) => sum + voucher.usageCount, 0);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Diskon &amp; voucher
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Kelola kode promo untuk kasir. Kasir dapat memakai voucher aktif, dan
          diskon manual di kasir membutuhkan izin persetujuan diskon.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Total voucher"
          value={String(vouchers.length)}
          note="Termasuk yang nonaktif"
        />
        <StatTile
          label="Voucher aktif"
          value={String(activeCount)}
          note="Bisa dipakai kasir sekarang"
        />
        <StatTile
          label="Total pemakaian"
          value={String(totalUsage)}
          note="Pesanan valid dengan voucher"
        />
        <StatTile
          label="Diskon manual"
          value="Persetujuan"
          note="Butuh izin setujui diskon manual"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start">
        <CreateVoucherForm />

        <Card className="p-0">
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4">
            <div>
              <CardTitle>Daftar voucher</CardTitle>
              <CardDescription>
                {vouchers.length} voucher terdaftar. Klik &ldquo;Ubah voucher&rdquo;
                untuk mengedit.
              </CardDescription>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
              <Tag className="h-[18px] w-[18px]" />
            </span>
          </div>
          <ul className="divide-y divide-white/55 border-t border-white/55">
            {vouchers.map((voucher) => (
              <VoucherRow key={voucher.id} voucher={voucher} />
            ))}
            {vouchers.length === 0 ? (
              <li className="px-5 py-10 text-center text-[14px] text-ios-secondary">
                Belum ada voucher. Buat voucher pertama di sebelah kiri, lalu
                kasir bisa memakainya di{" "}
                <Link href="/kasir" className="font-medium text-ios-blue hover:underline">
                  halaman kasir
                </Link>
                .
              </li>
            ) : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="ios-card p-5">
      <p className="text-[13px] font-medium text-ios-secondary">{label}</p>
      <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
        {value}
      </p>
      <p className="mt-1.5 text-[12px] text-ios-gray">{note}</p>
    </div>
  );
}

function DiscountsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-72 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-[122px] animate-pulse rounded-[26px] bg-white/45" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[420px_1fr]">
        <div className="h-[460px] animate-pulse rounded-[26px] bg-white/45" />
        <div className="h-[360px] animate-pulse rounded-[26px] bg-white/45" />
      </div>
    </div>
  );
}
