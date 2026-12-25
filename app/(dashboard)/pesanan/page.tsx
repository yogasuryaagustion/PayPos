import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/menu/format";
import {
  formatDateTime,
  isOrderStatus,
  ORDER_STATUS_BADGE,
  ORDER_STATUS_LABEL,
  ORDER_TYPE_LABEL,
  type OrderStatus,
  type OrderType,
} from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Pesanan",
};

const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Semua" },
  { value: "pending", label: "Menunggu" },
  { value: "preparing", label: "Diproses" },
  { value: "ready", label: "Siap" },
  { value: "completed", label: "Selesai" },
  { value: "refunded", label: "Refund" },
  { value: "cancelled", label: "Dibatalkan" },
];

export default function OrdersPage({
  searchParams,
}: PageProps<"/pesanan">) {
  return (
    <Suspense fallback={<OrdersSkeleton />}>
      <OrdersContent searchParams={searchParams} />
    </Suspense>
  );
}

type OrderRow = {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  tableNumber: string | null;
  status: OrderStatus;
  total: number;
  amountPaid: number;
  paymentStatus: string;
  itemCount: number;
  cashierName: string;
  createdAt: string;
};

async function OrdersContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([
    requirePermission(PERMISSIONS.ordersView),
    searchParams,
  ]);
  const supabase = await createClient();

  const statusParam = typeof params.status === "string" ? params.status : "";
  const status: OrderStatus | null = isOrderStatus(statusParam)
    ? statusParam
    : null;

  let query = supabase
    .from("orders")
    .select(
      "id, order_number, order_type, table_number, status, total, amount_paid, payment_status, created_at, cashier_name, order_items(id)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (status) query = query.eq("status", status);

  const { data: ordersData } = await query;

  const orders: OrderRow[] = (ordersData ?? []).map((row) => ({
    id: row.id as string,
    orderNumber: row.order_number as string,
    orderType: row.order_type as OrderType,
    tableNumber: (row.table_number as string | null) ?? null,
    status: row.status as OrderStatus,
    total: Number(row.total ?? 0),
    amountPaid: Number(row.amount_paid ?? row.total ?? 0),
    paymentStatus: String(row.payment_status ?? "paid"),
    itemCount: Array.isArray(row.order_items) ? row.order_items.length : 0,
    cashierName: (row.cashier_name as string) || "Kasir",
    createdAt: row.created_at as string,
  }));

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;
  const canUsePos = session.permissions.includes(PERMISSIONS.posUse);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Pesanan
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            {status
              ? `${orders.length} pesanan dengan status ${ORDER_STATUS_LABEL[status].toLowerCase()}.`
              : `${orders.length} pesanan terbaru.`}
          </p>
        </div>
        {canUsePos ? (
          <Link
            href="/kasir"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-gradient-to-b from-[#1f8cff] to-[#0066f5] px-5 text-[14px] font-semibold text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.7)] transition hover:brightness-105"
          >
            <Plus className="h-4 w-4" />
            Pesanan baru
          </Link>
        ) : null}
      </header>

      <Flash ok={ok} error={error} />

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((filter) => {
          const active = (status ?? "") === filter.value;
          const href = filter.value ? `/pesanan?status=${filter.value}` : "/pesanan";
          return (
            <Link
              key={filter.value || "all"}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-full px-4 text-[13px] font-semibold transition",
                active
                  ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                  : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
              )}
            >
              {filter.label}
            </Link>
          );
        })}
      </div>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Daftar pesanan</CardTitle>
          <CardDescription>
            Klik pesanan untuk melihat detail, mengubah status, dan mencetak
            struk.
          </CardDescription>
        </div>
        <ul className="divide-y divide-white/55 border-t border-white/55">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/pesanan/${order.id}`}
                className="flex items-center gap-3 px-5 py-4 transition hover:bg-white/35"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold">
                      {order.orderNumber}
                    </span>
                    <Badge className={ORDER_STATUS_BADGE[order.status]}>
                      {ORDER_STATUS_LABEL[order.status]}
                    </Badge>
                    <Badge>
                      {ORDER_TYPE_LABEL[order.orderType]}
                      {order.orderType === "dine_in" && order.tableNumber
                        ? ` · Meja ${order.tableNumber}`
                        : ""}
                    </Badge>
                    {order.paymentStatus !== "paid" &&
                    order.status !== "cancelled" &&
                    order.status !== "refunded" ? (
                      <Badge className="bg-ios-orange/15 text-[#b25e00]">
                        {order.paymentStatus === "unpaid"
                          ? "Belum bayar"
                          : "Dibayar sebagian"}{" "}
                        · sisa{" "}
                        {formatRupiah(Math.max(0, order.total - order.amountPaid))}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-[13px] text-ios-secondary">
                    {formatDateTime(order.createdAt)} · {order.itemCount} item
                    · Kasir {order.cashierName}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[15px] font-semibold">
                    {formatRupiah(order.total)}
                  </span>
                  <ChevronRight className="h-4 w-4 text-ios-gray" />
                </div>
              </Link>
            </li>
          ))}
          {orders.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              {status
                ? "Belum ada pesanan dengan status ini."
                : "Belum ada pesanan. Buat pesanan di halaman kasir."}
            </li>
          ) : null}
        </ul>
      </Card>
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-48 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-8 w-full max-w-md animate-pulse rounded-full bg-ios-fill-strong" />
      <div className="h-[360px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
