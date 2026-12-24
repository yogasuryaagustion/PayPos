import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { formatDateTime } from "@/lib/pos/order";
import {
  addDays,
  formatDateLabel,
  formatDayShort,
  isValidDateStr,
  jakartaToday,
  listDays,
} from "@/lib/reports/date";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Laporan",
};

export default function ReportsPage({
  searchParams,
}: PageProps<"/laporan">) {
  return (
    <Suspense fallback={<ReportsSkeleton />}>
      <ReportsContent searchParams={searchParams} />
    </Suspense>
  );
}

type OrderRow = {
  id: string;
  total: number;
  status: string;
  paymentMethod: "cash" | "qris";
  createdAt: string;
  cashSessionId: string | null;
};

type OrderItemRow = {
  orderId: string;
  productName: string;
  itemType: "food" | "drink";
  quantity: number;
  lineTotal: number;
};

type SessionData = {
  id: string;
  openedByName: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  cashSales: number;
  expected: number;
  closingCash: number | null;
  difference: number | null;
  status: "open" | "closed";
};

function jakartaDayKey(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function differenceLabel(difference: number | null) {
  if (difference === null) return "—";
  if (difference === 0) return "Pas";
  return difference > 0
    ? `Lebih ${formatRupiah(difference)}`
    : `Kurang ${formatRupiah(Math.abs(difference))}`;
}

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([
    requirePermission(PERMISSIONS.reportsView),
    searchParams,
  ]);
  const supabase = await createClient();

  const today = jakartaToday();
  const rawFrom = typeof params.dari === "string" ? params.dari : "";
  const rawTo = typeof params.sampai === "string" ? params.sampai : "";

  let from = isValidDateStr(rawFrom) ? rawFrom : addDays(today, -6);
  let to = isValidDateStr(rawTo) ? rawTo : today;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  // Keep the report bounded to at most 366 days.
  const minFrom = addDays(to, -365);
  if (from < minFrom) from = minFrom;

  const startIso = `${from}T00:00:00+07:00`;
  const endIso = `${to}T23:59:59.999+07:00`;

  const [{ data: ordersData }, { data: sessionsData }] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, total, status, payment_method, created_at, cash_session_id",
      )
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("cash_sessions")
      .select(
        "id, opened_by_name, opened_at, closed_at, opening_cash, closing_cash, status",
      )
      .gte("opened_at", startIso)
      .lte("opened_at", endIso)
      .order("opened_at", { ascending: false })
      .limit(100),
  ]);

  const orders: OrderRow[] = (ordersData ?? []).map((row) => ({
    id: row.id as string,
    total: Number(row.total ?? 0),
    status: String(row.status ?? ""),
    paymentMethod: row.payment_method === "qris" ? "qris" : "cash",
    createdAt: row.created_at as string,
    cashSessionId: (row.cash_session_id as string | null) ?? null,
  }));

  const validOrders = orders.filter(
    (order) => order.status !== "cancelled" && order.status !== "refunded",
  );
  const cancelledOrders = orders.filter(
    (order) => order.status === "cancelled",
  );
  const refundedOrders = orders.filter(
    (order) => order.status === "refunded",
  );

  const validOrderIds = validOrders
    .map((order) => order.id)
    .filter((id) => UUID_RE.test(id));

  const chunks: string[][] = [];
  for (let i = 0; i < validOrderIds.length; i += 100) {
    chunks.push(validOrderIds.slice(i, i + 100));
  }
  const itemResults = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("order_items")
        .select(
          "order_id, product_name, item_type, quantity, line_total",
        )
        .in("order_id", chunk),
    ),
  );

  const orderItems: OrderItemRow[] = itemResults.flatMap(({ data }) =>
    (data ?? []).map((row) => ({
      orderId: row.order_id as string,
      productName: String(row.product_name ?? "Produk"),
      itemType: row.item_type === "drink" ? "drink" : "food",
      quantity: Number(row.quantity ?? 0),
      lineTotal: Number(row.line_total ?? 0),
    })),
  );

  const netSales = validOrders.reduce((sum, order) => sum + order.total, 0);
  const cancelledTotal = cancelledOrders.reduce(
    (sum, order) => sum + order.total,
    0,
  );
  const refundedTotal = refundedOrders.reduce(
    (sum, order) => sum + order.total,
    0,
  );
  const cashSales = validOrders
    .filter((order) => order.paymentMethod === "cash")
    .reduce((sum, order) => sum + order.total, 0);
  const qrisSales = validOrders
    .filter((order) => order.paymentMethod === "qris")
    .reduce((sum, order) => sum + order.total, 0);
  const orderCount = validOrders.length;
  const averagePerOrder = orderCount > 0 ? Math.round(netSales / orderCount) : 0;
  const itemsSold = orderItems.reduce((sum, item) => sum + item.quantity, 0);

  // Daily sales chart.
  const dailyTotals = new Map<string, number>();
  for (const order of validOrders) {
    const key = jakartaDayKey(order.createdAt);
    dailyTotals.set(key, (dailyTotals.get(key) ?? 0) + order.total);
  }
  const allDays = listDays(from, to);
  const chartDays =
    allDays.length <= 31
      ? allDays
      : Array.from(dailyTotals.keys()).sort();
  const chartData = chartDays.map((day) => ({
    day,
    total: dailyTotals.get(day) ?? 0,
  }));
  const maxDaily = Math.max(1, ...chartData.map((entry) => entry.total));
  const labelEvery = Math.max(1, Math.ceil(chartData.length / 6));

  // Top products.
  const productMap = new Map<
    string,
    { name: string; itemType: "food" | "drink"; quantity: number; revenue: number }
  >();
  let foodRevenue = 0;
  let drinkRevenue = 0;
  let foodQuantity = 0;
  let drinkQuantity = 0;
  for (const item of orderItems) {
    const entry = productMap.get(item.productName) ?? {
      name: item.productName,
      itemType: item.itemType,
      quantity: 0,
      revenue: 0,
    };
    entry.quantity += item.quantity;
    entry.revenue += item.lineTotal;
    productMap.set(item.productName, entry);
    if (item.itemType === "drink") {
      drinkRevenue += item.lineTotal;
      drinkQuantity += item.quantity;
    } else {
      foodRevenue += item.lineTotal;
      foodQuantity += item.quantity;
    }
  }
  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  // Cash session reconciliation.
  const sessionCashSales = new Map<string, number>();
  for (const order of validOrders) {
    if (!order.cashSessionId || order.paymentMethod === "qris") continue;
    sessionCashSales.set(
      order.cashSessionId,
      (sessionCashSales.get(order.cashSessionId) ?? 0) + order.total,
    );
  }
  const sessions: SessionData[] = (sessionsData ?? []).map((row) => {
    const id = row.id as string;
    const openingCash = Number(row.opening_cash ?? 0);
    const cash = sessionCashSales.get(id) ?? 0;
    const expected = openingCash + cash;
    const closingCash =
      row.closing_cash === null || row.closing_cash === undefined
        ? null
        : Number(row.closing_cash);
    const status: "open" | "closed" =
      row.status === "open" ? "open" : "closed";
    return {
      id,
      openedByName: String(row.opened_by_name ?? "") || "Kasir",
      openedAt: row.opened_at as string,
      closedAt: (row.closed_at as string | null) ?? null,
      openingCash,
      cashSales: cash,
      expected,
      closingCash,
      difference:
        status === "closed" && closingCash !== null
          ? closingCash - expected
          : null,
      status,
    };
  });
  const closedSessions = sessions.filter(
    (session) => session.status === "closed",
  );
  const totalDifference = closedSessions.reduce(
    (sum, session) => sum + (session.difference ?? 0),
    0,
  );

  const presets = [
    { label: "Hari ini", from: today, to: today },
    { label: "7 hari", from: addDays(today, -6), to: today },
    { label: "30 hari", from: addDays(today, -29), to: today },
    { label: "1 tahun", from: addDays(today, -364), to: today },
  ];

  const paymentRows = [
    { label: "Tunai", amount: cashSales, bar: "bg-ios-green" },
    { label: "QRIS", amount: qrisSales, bar: "bg-ios-blue" },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Laporan
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Ringkasan penjualan, keuangan, dan sesi kas untuk rentang tanggal
          yang dipilih.
        </p>
      </header>

      <Card>
        <form
          method="get"
          action="/laporan"
          className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="report-from"
              className="block text-[13px] font-medium text-ios-secondary"
            >
              Dari tanggal
            </label>
            <Input
              id="report-from"
              type="date"
              name="dari"
              defaultValue={from}
              className="sm:w-[170px]"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="report-to"
              className="block text-[13px] font-medium text-ios-secondary"
            >
              Sampai tanggal
            </label>
            <Input
              id="report-to"
              type="date"
              name="sampai"
              defaultValue={to}
              className="sm:w-[170px]"
            />
          </div>
          <Button type="submit" variant="secondary">
            Tampilkan
          </Button>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/55 pt-4">
          {presets.map((preset) => {
            const active = preset.from === from && preset.to === to;
            return (
              <Link
                key={preset.label}
                href={`/laporan?dari=${preset.from}&sampai=${preset.to}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center rounded-full px-4 text-[13px] font-semibold transition",
                  active
                    ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                    : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
                )}
              >
                {preset.label}
              </Link>
            );
          })}
          <span className="ml-auto text-[12px] text-ios-secondary">
            Rentang: {formatDateLabel(from)} – {formatDateLabel(to)}
          </span>
        </div>
      </Card>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Penjualan bersih"
          value={formatRupiah(netSales)}
          note={`${orderCount} pesanan valid`}
        />
        <StatTile
          label="Rata-rata per pesanan"
          value={formatRupiah(averagePerOrder)}
          note="Penjualan bersih dibagi jumlah pesanan"
        />
        <StatTile
          label="Item terjual"
          value={String(itemsSold)}
          note="Total jumlah item dari pesanan valid"
        />
        <StatTile
          label="Pesanan dibatalkan"
          value={String(cancelledOrders.length)}
          note={`Nilai ${formatRupiah(cancelledTotal)}`}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle>Penjualan harian</CardTitle>
          <CardDescription>
            Total penjualan bersih per hari
            {allDays.length > 31 ? " (hanya hari dengan penjualan)" : ""}.
          </CardDescription>

          {validOrders.length === 0 ? (
            <p className="mt-6 rounded-2xl border border-white/60 bg-white/25 px-4 py-8 text-center text-[13px] text-ios-secondary">
              Belum ada penjualan pada rentang ini.
            </p>
          ) : (
            <div className="mt-5">
              <div className="flex items-end gap-1">
                {chartData.map((entry, index) => {
                  const height = Math.max(
                    2,
                    Math.round((entry.total / maxDaily) * 100),
                  );
                  const showLabel =
                    index % labelEvery === 0 || index === chartData.length - 1;
                  return (
                    <div
                      key={entry.day}
                      className="flex min-w-0 flex-1 flex-col items-center gap-1"
                      title={`${formatDateLabel(entry.day)}: ${formatRupiah(entry.total)}`}
                    >
                      <span className="h-4 w-full truncate text-center text-[10px] font-semibold text-ios-label">
                        {entry.total > 0 && entry.total === maxDaily
                          ? formatRupiah(entry.total)
                          : ""}
                      </span>
                      <div className="flex h-36 w-full items-end">
                        <div
                          className={cn(
                            "w-full rounded-t-[4px]",
                            entry.total > 0
                              ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5]"
                              : "bg-white/55",
                          )}
                          style={{ height: `${height}%` }}
                        />
                      </div>
                      <span className="h-3 w-full truncate text-center text-[10px] text-ios-gray">
                        {showLabel ? formatDayShort(entry.day) : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Metode pembayaran</CardTitle>
          <CardDescription>
            Kontribusi tunai dan QRIS terhadap penjualan bersih.
          </CardDescription>

          <div className="mt-5 space-y-4">
            {paymentRows.map((row) => {
              const percent =
                netSales > 0 ? Math.round((row.amount / netSales) * 100) : 0;
              return (
                <div key={row.label}>
                  <div className="flex items-center justify-between gap-2 text-[14px]">
                    <span className="font-medium">{row.label}</span>
                    <span className="font-semibold">
                      {formatRupiah(row.amount)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/45">
                    <div
                      className={cn("h-full rounded-full", row.bar)}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[12px] text-ios-secondary">
                    {percent}% dari penjualan bersih
                  </p>
                </div>
              );
            })}

            <div className="flex items-center justify-between border-t border-white/55 pt-3 text-[14px]">
              <span className="text-ios-secondary">Total penjualan</span>
              <span className="font-semibold">{formatRupiah(netSales)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-white/55 pt-3 text-[13px]">
              <div className="rounded-2xl border border-white/70 bg-white/25 px-3.5 py-2.5">
                <p className="text-ios-secondary">Makanan</p>
                <p className="font-semibold">{formatRupiah(foodRevenue)}</p>
                <p className="text-[12px] text-ios-gray">
                  {foodQuantity} item terjual
                </p>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white/25 px-3.5 py-2.5">
                <p className="text-ios-secondary">Minuman</p>
                <p className="font-semibold">{formatRupiah(drinkRevenue)}</p>
                <p className="text-[12px] text-ios-gray">
                  {drinkQuantity} item terjual
                </p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardTitle>Produk terlaris</CardTitle>
          <CardDescription>
            Delapan produk dengan pendapatan tertinggi pada rentang ini.
          </CardDescription>

          <ol className="mt-4 divide-y divide-ios-separator/70">
            {topProducts.map((product, index) => (
              <li
                key={product.name}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ios-fill text-[12px] font-semibold text-ios-secondary">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold">
                    {product.name}
                  </p>
                  <p className="text-[12px] text-ios-secondary">
                    {product.quantity} terjual ·{" "}
                    {product.itemType === "drink" ? "Minuman" : "Makanan"}
                  </p>
                </div>
                <span className="shrink-0 text-[14px] font-semibold">
                  {formatRupiah(product.revenue)}
                </span>
              </li>
            ))}
            {topProducts.length === 0 ? (
              <li className="py-8 text-center text-[14px] text-ios-secondary">
                Belum ada produk terjual pada rentang ini.
              </li>
            ) : null}
          </ol>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Laporan keuangan</CardTitle>
          <CardDescription>
            Ringkasan pendapatan dan selisih kas pada rentang ini.
          </CardDescription>

          <dl className="mt-4 space-y-2.5 text-[14px]">
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Penjualan bersih</dt>
              <dd className="font-semibold">{formatRupiah(netSales)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Pendapatan tunai</dt>
              <dd>{formatRupiah(cashSales)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Pendapatan QRIS</dt>
              <dd>{formatRupiah(qrisSales)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Nilai pesanan dibatalkan</dt>
              <dd>{formatRupiah(cancelledTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Jumlah pesanan dibatalkan</dt>
              <dd>{cancelledOrders.length}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Nilai pesanan direfund</dt>
              <dd>{formatRupiah(refundedTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Jumlah pesanan direfund</dt>
              <dd>{refundedOrders.length}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Rata-rata per pesanan</dt>
              <dd>{formatRupiah(averagePerOrder)}</dd>
            </div>
            <div className="flex justify-between gap-2 border-t border-white/55 pt-3">
              <dt className="text-ios-secondary">Selisih kas sesi ditutup</dt>
              <dd
                className={cn(
                  "font-semibold",
                  totalDifference === 0
                    ? "text-[#1f8f3f]"
                    : totalDifference > 0
                      ? "text-[#b25e00]"
                      : "text-ios-red",
                )}
              >
                {differenceLabel(
                  closedSessions.length > 0 ? totalDifference : null,
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[12px] leading-relaxed text-ios-secondary">
            {closedSessions.length} sesi kas ditutup pada rentang ini. Selisih
            dihitung dari uang fisik dikurangi modal awal dan penjualan tunai
            sesi.
          </p>
        </Card>
      </div>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Rekonsiliasi sesi kas</CardTitle>
          <CardDescription>
            {sessions.length} sesi kas dibuka pada rentang ini.
          </CardDescription>
        </div>
        <ul className="divide-y divide-white/55 border-t border-white/55">
          {sessions.map((session) => {
            const closed = session.status === "closed";
            return (
              <li key={session.id} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-semibold">
                      {formatDateTime(session.openedAt)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ios-secondary">
                      Dibuka {session.openedByName}
                      {session.closedAt
                        ? ` · ditutup ${formatDateTime(session.closedAt)}`
                        : ""}
                    </p>
                  </div>
                  {closed ? (
                    <Badge
                      className={
                        session.difference === 0
                          ? "bg-ios-green/15 text-[#1f8f3f]"
                          : (session.difference ?? 0) > 0
                            ? "bg-ios-orange/15 text-[#b25e00]"
                            : "bg-ios-red/10 text-ios-red"
                      }
                    >
                      {differenceLabel(session.difference)}
                    </Badge>
                  ) : (
                    <Badge className="bg-ios-green/15 text-[#1f8f3f]">
                      Berjalan
                    </Badge>
                  )}
                </div>

                <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-5">
                  <div>
                    <dt className="text-ios-secondary">Modal awal</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.openingCash)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Penjualan tunai</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.cashSales)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Seharusnya</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.expected)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Uang fisik</dt>
                    <dd className="font-medium">
                      {session.closingCash === null
                        ? "—"
                        : formatRupiah(session.closingCash)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Selisih</dt>
                    <dd className="font-medium">
                      {differenceLabel(session.difference)}
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
          {sessions.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              Tidak ada sesi kas yang dibuka pada rentang ini.
            </li>
          ) : null}
        </ul>
      </Card>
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

function ReportsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-48 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[150px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="h-[122px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-3" />
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-2" />
      </div>
      <div className="h-[280px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
