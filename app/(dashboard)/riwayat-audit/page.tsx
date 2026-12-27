import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { cn } from "@/lib/cn";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/menu/format";
import {
  formatDateTime,
  isOrderStatus,
  ORDER_STATUS_LABEL,
} from "@/lib/pos/order";
import { formatDateLabel, isValidDateStr } from "@/lib/reports/date";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Riwayat audit",
};

const ACTION_LABEL: Record<string, string> = {
  cancel: "Pembatalan",
  refund: "Refund",
  menu: "Menu",
  price: "Harga",
  stock: "Stok",
  cash: "Kas",
  discount: "Diskon",
  voucher: "Voucher",
  payment: "Pembayaran",
  user: "Pengguna",
  settings: "Pengaturan",
  expense: "Biaya operasional",
};

const ACTION_BADGE: Record<string, string> = {
  cancel: "bg-ios-red/10 text-ios-red",
  refund: "bg-ios-purple/10 text-ios-purple",
  menu: "bg-ios-blue-soft text-ios-blue",
  price: "bg-ios-orange/15 text-[#b25e00]",
  stock: "bg-ios-green/15 text-[#1f8f3f]",
  cash: "bg-ios-green/15 text-[#1f8f3f]",
  discount: "bg-ios-orange/15 text-[#b25e00]",
  voucher: "bg-ios-teal/20 text-[#1a7ea8]",
  payment: "bg-ios-blue-soft text-ios-blue",
  user: "bg-ios-purple/10 text-ios-purple",
  settings: "bg-ios-fill-strong text-ios-secondary",
  expense: "bg-ios-orange/15 text-[#b25e00]",
};

const PAGE_SIZE = 100;

type AuditRow = {
  id: string;
  orderId: string | null;
  orderNumber: string;
  action: string;
  previousStatus: string | null;
  newStatus: string | null;
  amount: number;
  reason: string;
  actorName: string;
  createdAt: string;
  entityType: string | null;
  entityLabel: string | null;
};

function statusLabel(value: string | null) {
  if (!value) return "—";
  return isOrderStatus(value) ? ORDER_STATUS_LABEL[value] : value;
}

export default function AuditHistoryPage({
  searchParams,
}: PageProps<"/riwayat-audit">) {
  return (
    <Suspense fallback={<AuditSkeleton />}>
      <AuditContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AuditContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([
    requirePermission(PERMISSIONS.auditView),
    searchParams,
  ]);

  const rawFrom = typeof params.dari === "string" ? params.dari : "";
  const rawTo = typeof params.sampai === "string" ? params.sampai : "";
  const search = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const searchTerm = search.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 60);

  let from = isValidDateStr(rawFrom) ? rawFrom : "";
  let to = isValidDateStr(rawTo) ? rawTo : "";
  if (from && to && from > to) {
    const swap = from;
    from = to;
    to = swap;
  }

  const rawPage = typeof params.hal === "string" ? params.hal : "";
  const parsedPage = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const requestedPage = Math.min(10_000, Math.max(1, parsedPage));

  const supabase = await createClient();
  let countQuery = supabase
    .from("order_audit_logs")
    .select("id", { count: "exact", head: true });
  if (from) countQuery = countQuery.gte("created_at", `${from}T00:00:00+07:00`);
  if (to) countQuery = countQuery.lte("created_at", `${to}T23:59:59.999+07:00`);
  if (searchTerm) {
    countQuery = countQuery.or(
      `order_number.ilike.%${searchTerm}%,entity_label.ilike.%${searchTerm}%`,
    );
  }
  const { count } = await countQuery;

  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * PAGE_SIZE;

  let query = supabase
    .from("order_audit_logs")
    .select(
      "id, order_id, order_number, action, previous_status, new_status, amount, reason, actor_name, created_at, entity_type, entity_label",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (from) query = query.gte("created_at", `${from}T00:00:00+07:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59.999+07:00`);
  if (searchTerm) {
    query = query.or(
      `order_number.ilike.%${searchTerm}%,entity_label.ilike.%${searchTerm}%`,
    );
  }
  const { data } = await query.range(offset, offset + PAGE_SIZE - 1);

  const logs: AuditRow[] = (data ?? []).map((row) => ({
    id: row.id as string,
    orderId: (row.order_id as string | null) ?? null,
    orderNumber: String(row.order_number ?? ""),
    action: String(row.action ?? ""),
    previousStatus: (row.previous_status as string | null) ?? null,
    newStatus: (row.new_status as string | null) ?? null,
    amount: Number(row.amount ?? 0),
    reason: String(row.reason ?? ""),
    actorName: String(row.actor_name ?? ""),
    createdAt: row.created_at as string,
    entityType: (row.entity_type as string | null) ?? null,
    entityLabel: (row.entity_label as string | null) ?? null,
  }));

  const cancellations = logs.filter((log) => log.action === "cancel").length;
  const refunds = logs.filter((log) => log.action === "refund");
  const refundTotal = refunds.reduce((sum, log) => sum + log.amount, 0);
  const hasFilter = Boolean(rawFrom || rawTo || search);
  const periodLabel =
    from || to
      ? `${from ? formatDateLabel(from) : "Awal"} – ${to ? formatDateLabel(to) : "Sekarang"}`
      : "Semua tanggal";

  const startRow = total === 0 ? 0 : offset + 1;
  const endRow = offset + logs.length;
  const pageParams = new URLSearchParams();
  if (from) pageParams.set("dari", from);
  if (to) pageParams.set("sampai", to);
  if (searchTerm) pageParams.set("q", searchTerm);
  const pageHref = (target: number) => {
    const nextParams = new URLSearchParams(pageParams);
    if (target > 1) nextParams.set("hal", String(target));
    const qs = nextParams.toString();
    return qs ? `/riwayat-audit?${qs}` : "/riwayat-audit";
  };

  const visiblePages = Array.from(
    new Set([1, page - 1, page, page + 1, totalPages]),
  )
    .filter((value) => value >= 1 && value <= totalPages)
    .sort((a, b) => a - b);
  const pageItems: (number | "dots")[] = [];
  let previousPage = 0;
  for (const value of visiblePages) {
    if (previousPage && value - previousPage > 1) pageItems.push("dots");
    pageItems.push(value);
    previousPage = value;
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Riwayat audit
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Semua aksi sensitif: pembatalan, refund, perubahan menu dan harga,
          stok, kas, diskon, voucher, pembayaran, pengguna, dan pengaturan —
          lengkap dengan keterangan, pelaku, dan waktunya.
        </p>
      </header>

      <Card>
        <form
          method="get"
          action="/riwayat-audit"
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="audit-from"
              className="block text-[13px] font-medium text-ios-secondary"
            >
              Dari tanggal
            </label>
            <Input
              id="audit-from"
              type="date"
              name="dari"
              defaultValue={from}
              className="sm:w-[165px]"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="audit-to"
              className="block text-[13px] font-medium text-ios-secondary"
            >
              Sampai tanggal
            </label>
            <Input
              id="audit-to"
              type="date"
              name="sampai"
              defaultValue={to}
              className="sm:w-[165px]"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5 sm:min-w-[220px]">
            <label
              htmlFor="audit-search"
              className="block text-[13px] font-medium text-ios-secondary"
            >
              Cari nomor pesanan / nama entitas
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
              <Input
                id="audit-search"
                type="search"
                name="q"
                defaultValue={search}
                placeholder="Contoh: ORD-20261224 atau kopi"
                autoComplete="off"
                maxLength={80}
                className="pl-10"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="secondary">
              Tampilkan
            </Button>
            {hasFilter ? (
              <Link
                href="/riwayat-audit"
                className="inline-flex h-11 items-center rounded-[14px] px-3 text-[13px] font-semibold text-ios-blue hover:bg-ios-blue/10"
              >
                Reset
              </Link>
            ) : null}
          </div>
        </form>
        <p className="mt-3 border-t border-white/55 pt-3 text-[12px] text-ios-secondary">
          Rentang tanggal memakai waktu Jakarta (WIB).
        </p>
      </Card>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Total catatan
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {total}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            Halaman {page} dari {totalPages}
            {hasFilter ? " · sesuai filter" : " · semua catatan"}
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Nilai refund (halaman ini)
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {formatRupiah(refundTotal)}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            {cancellations} pembatalan · {refunds.length} refund di halaman ini
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">Filter</p>
          <p className="mt-2 text-[17px] leading-snug font-semibold tracking-[-0.02em]">
            {periodLabel}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            {searchTerm
              ? `Pencarian: ${searchTerm}`
              : "Semua nomor pesanan & entitas"}
          </p>
        </div>
      </section>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Daftar jejak audit</CardTitle>
          <CardDescription>
            {total} catatan{hasFilter ? " sesuai filter" : ""} · halaman{" "}
            {page} dari {totalPages}.
          </CardDescription>
        </div>
        <ul className="divide-y divide-white/55 border-t border-white/55">
          {logs.map((log) => (
            <li key={log.id} className="px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={ACTION_BADGE[log.action] ?? "bg-ios-fill-strong text-ios-secondary"}>
                  {ACTION_LABEL[log.action] ?? log.action}
                </Badge>
                {log.orderId ? (
                  <Link
                    href={`/pesanan/${log.orderId}`}
                    className="text-[15px] font-semibold text-ios-blue hover:underline"
                  >
                    {log.orderNumber || log.entityLabel || "Pesanan"}
                  </Link>
                ) : (
                  <span className="text-[15px] font-semibold">
                    {log.entityLabel || log.orderNumber || "Catatan"}
                  </span>
                )}
                {log.orderId && log.entityLabel && log.entityLabel !== log.orderNumber ? (
                  <span className="text-[13px] text-ios-secondary">
                    {log.entityLabel}
                  </span>
                ) : null}
                {log.amount > 0 ? (
                  <span className="text-[14px] font-semibold">
                    {formatRupiah(log.amount)}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-[13px] text-ios-secondary">
                Oleh {log.actorName || "Sistem"} ·{" "}
                {formatDateTime(log.createdAt)}
                {log.previousStatus || log.newStatus
                  ? ` · Status ${statusLabel(log.previousStatus)} → ${statusLabel(log.newStatus)}`
                  : ""}
              </p>
              <p className="mt-1.5 text-[13.5px] leading-relaxed">
                Keterangan: {log.reason}
              </p>
            </li>
          ))}
          {logs.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              {hasFilter
                ? "Tidak ada catatan yang cocok dengan filter."
                : "Belum ada catatan audit."}
            </li>
          ) : null}
        </ul>

        {totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/55 px-5 py-4">
            <p className="text-[13px] text-ios-secondary">
              Menampilkan {startRow}–{endRow} dari {total} catatan
            </p>
            <nav
              aria-label="Navigasi halaman riwayat audit"
              className="flex flex-wrap items-center gap-1.5"
            >
              {page > 1 ? (
                <Link
                  href={pageHref(page - 1)}
                  className="inline-flex h-9 items-center rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
                >
                  Sebelumnya
                </Link>
              ) : (
                <span className="inline-flex h-9 items-center rounded-full border border-white/60 px-4 text-[13px] font-semibold text-ios-gray/60">
                  Sebelumnya
                </span>
              )}

              {pageItems.map((item, index) =>
                item === "dots" ? (
                  <span
                    key={`dots-${index}`}
                    className="px-1 text-[13px] text-ios-secondary"
                  >
                    …
                  </span>
                ) : (
                  <Link
                    key={item}
                    href={pageHref(item)}
                    aria-current={item === page ? "page" : undefined}
                    className={cn(
                      "inline-flex h-9 min-w-9 items-center justify-center rounded-full px-3 text-[13px] font-semibold transition",
                      item === page
                        ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                        : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
                    )}
                  >
                    {item}
                  </Link>
                ),
              )}

              {page < totalPages ? (
                <Link
                  href={pageHref(page + 1)}
                  className="inline-flex h-9 items-center rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
                >
                  Berikutnya
                </Link>
              ) : (
                <span className="inline-flex h-9 items-center rounded-full border border-white/60 px-4 text-[13px] font-semibold text-ios-gray/60">
                  Berikutnya
                </span>
              )}
            </nav>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function AuditSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-64 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[150px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-[122px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="h-[320px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
