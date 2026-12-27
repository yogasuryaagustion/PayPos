import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Trash2, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import {
  EXPENSE_CATEGORY_BADGE,
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
  type ExpenseCategory,
} from "@/lib/expenses/constants";
import { formatQuantity } from "@/lib/inventory/format";
import {
  isWasteReason,
  WASTE_REASON_BADGE,
  type WasteReason,
} from "@/lib/inventory/waste";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { summarizeCashMovements } from "@/lib/pos/cash";
import {
  summarizeFoodCost,
  type FoodCostWasteInput,
} from "@/lib/reports/food-cost";
import { summarizeNetProfit } from "@/lib/reports/net-profit";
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
  discountAmount: number;
  amountPaid: number;
  status: string;
  paymentMethod: "cash" | "qris";
  createdAt: string;
  cashSessionId: string | null;
};

type OrderItemRow = {
  orderId: string;
  productId: string | null;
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
  qrisSales: number;
  cashIn: number;
  cashOut: number;
  deposit: number;
  expected: number;
  closingCash: number | null;
  difference: number | null;
  status: "open" | "closed";
};

type MarginRow = {
  name: string;
  itemType: "food" | "drink";
  quantity: number;
  revenue: number;
  hpp: number;
  hasRecipe: boolean;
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
  const [session, params] = await Promise.all([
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
        "id, total, discount_amount, amount_paid, status, payment_method, created_at, cash_session_id",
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
    discountAmount: Number(row.discount_amount ?? 0),
    amountPaid: Number(row.amount_paid ?? row.total ?? 0),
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
  const sessionIds = (sessionsData ?? [])
    .map((row) => row.id as string)
    .filter((id) => UUID_RE.test(id));

  const [
    itemResults,
    paymentResults,
    { data: recipeData },
    { data: inventoryData },
    { data: wasteData },
    { data: opnameAdjustmentsData },
    { data: cashMovementsData },
    { data: expensesData },
  ] = await Promise.all([
    Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("order_items")
          .select(
            "order_id, product_id, product_name, item_type, quantity, line_total",
          )
          .in("order_id", chunk),
      ),
    ),
    Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("order_payments")
          .select("order_id, amount, payment_method")
          .in("order_id", chunk),
      ),
    ),
    supabase
      .from("product_recipe_items")
      .select("product_id, inventory_item_id, quantity"),
    supabase.from("inventory_items").select("id, name, unit, unit_cost"),
    supabase
      .from("inventory_waste")
      .select(
        "id, inventory_item_id, quantity, reason, note, unit_cost, total_cost, created_by_name, created_at",
      )
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("stock_movements")
      .select("inventory_item_id, quantity")
      .eq("reference_type", "opname")
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .limit(2000),
    sessionIds.length > 0
      ? supabase
          .from("cash_movements")
          .select("cash_session_id, movement_type, amount")
          .in("cash_session_id", sessionIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from("operating_expenses")
      .select(
        "id, expense_date, category, amount, note, created_by_name, created_at",
      )
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1000),
  ]);

  const orderItems: OrderItemRow[] = itemResults.flatMap(({ data }) =>
    (data ?? []).map((row) => ({
      orderId: row.order_id as string,
      productId: (row.product_id as string | null) ?? null,
      productName: String(row.product_name ?? "Produk"),
      itemType: row.item_type === "drink" ? "drink" : "food",
      quantity: Number(row.quantity ?? 0),
      lineTotal: Number(row.line_total ?? 0),
    })),
  );

  const paymentByOrder = new Map<string, { cash: number; qris: number }>();
  for (const result of paymentResults) {
    for (const row of result.data ?? []) {
      const orderId = row.order_id as string;
      const entry = paymentByOrder.get(orderId) ?? { cash: 0, qris: 0 };
      const amount = Number(row.amount ?? 0);
      if (row.payment_method === "qris") entry.qris += amount;
      else entry.cash += amount;
      paymentByOrder.set(orderId, entry);
    }
  }

  const costByInventory = new Map(
    (inventoryData ?? []).map((row) => [
      row.id as string,
      Number(row.unit_cost ?? 0),
    ]),
  );
  const inventoryMetaById = new Map(
    (inventoryData ?? []).map((row) => [
      row.id as string,
      {
        name: String(row.name ?? "Bahan"),
        unit: String(row.unit ?? ""),
      },
    ]),
  );
  const recipeByProduct = new Map<
    string,
    { inventoryItemId: string; quantity: number }[]
  >();
  for (const row of recipeData ?? []) {
    const productId = row.product_id as string;
    const list = recipeByProduct.get(productId) ?? [];
    list.push({
      inventoryItemId: row.inventory_item_id as string,
      quantity: Number(row.quantity ?? 0),
    });
    recipeByProduct.set(productId, list);
  }
  const hppForProduct = (productId: string | null) => {
    if (!productId) return { cost: 0, hasRecipe: false };
    const recipe = recipeByProduct.get(productId) ?? [];
    if (recipe.length === 0) return { cost: 0, hasRecipe: false };
    const cost = recipe.reduce(
      (sum, row) =>
        sum +
        Math.round(row.quantity * (costByInventory.get(row.inventoryItemId) ?? 0)),
      0,
    );
    return { cost, hasRecipe: true };
  };

  const netSales = validOrders.reduce((sum, order) => sum + order.total, 0);
  const cancelledTotal = cancelledOrders.reduce(
    (sum, order) => sum + order.total,
    0,
  );
  const refundedTotal = refundedOrders.reduce(
    (sum, order) => sum + order.total,
    0,
  );
  let cashSales = 0;
  let qrisSales = 0;
  for (const order of validOrders) {
    const payment = paymentByOrder.get(order.id);
    if (payment) {
      cashSales += payment.cash;
      qrisSales += payment.qris;
    } else {
      const paid = Math.min(order.amountPaid, order.total);
      if (order.paymentMethod === "qris") qrisSales += paid;
      else cashSales += paid;
    }
  }
  const orderCount = validOrders.length;
  const averagePerOrder = orderCount > 0 ? Math.round(netSales / orderCount) : 0;
  const itemsSold = orderItems.reduce((sum, item) => sum + item.quantity, 0);
  const discountTotal = validOrders.reduce(
    (sum, order) => sum + order.discountAmount,
    0,
  );
  const receivableTotal = validOrders.reduce(
    (sum, order) => sum + Math.max(0, order.total - order.amountPaid),
    0,
  );
  const receivableCount = validOrders.filter(
    (order) => order.amountPaid < order.total,
  ).length;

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

  // Top products and margin per menu.
  const productMap = new Map<
    string,
    { name: string; itemType: "food" | "drink"; quantity: number; revenue: number }
  >();
  const marginMap = new Map<string, MarginRow>();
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

    const hpp = hppForProduct(item.productId);
    const marginEntry = marginMap.get(item.productName) ?? {
      name: item.productName,
      itemType: item.itemType,
      quantity: 0,
      revenue: 0,
      hpp: 0,
      hasRecipe: true,
    };
    marginEntry.quantity += item.quantity;
    marginEntry.revenue += item.lineTotal;
    marginEntry.hpp += Math.round(hpp.cost * item.quantity);
    if (!hpp.hasRecipe) marginEntry.hasRecipe = false;
    marginMap.set(item.productName, marginEntry);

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
  const marginEntries = Array.from(marginMap.values()).sort(
    (a, b) => b.revenue - a.revenue,
  );
  const marginRows = marginEntries.map((entry) => {
    const margin = entry.revenue - entry.hpp;
    return {
      ...entry,
      margin,
      marginPercent:
        entry.revenue > 0 ? Math.round((margin / entry.revenue) * 1000) / 10 : 0,
    };
  });
  const totalHpp = marginEntries.reduce((sum, entry) => sum + entry.hpp, 0);
  const itemRevenue = marginEntries.reduce((sum, entry) => sum + entry.revenue, 0);
  const grossMargin = itemRevenue - totalHpp;
  const missingRecipeCount = marginEntries.filter(
    (entry) => !entry.hasRecipe,
  ).length;

  const wasteRows: FoodCostWasteInput[] = (wasteData ?? []).map((row) => {
    const itemId = row.inventory_item_id as string;
    const meta = inventoryMetaById.get(itemId);
    return {
      id: row.id as string,
      inventoryItemId: itemId,
      itemName: meta?.name ?? "Bahan",
      unit: meta?.unit ?? "",
      quantity: Number(row.quantity ?? 0),
      unitCost: Number(row.unit_cost ?? 0),
      totalCost: Number(row.total_cost ?? 0),
      reason: (isWasteReason(row.reason) ? row.reason : "other") as WasteReason,
      note: (row.note as string | null) ?? null,
      createdByName: String(row.created_by_name ?? "") || "Pengguna",
      createdAt: row.created_at as string,
    };
  });
  const opnameAdjustments = (opnameAdjustmentsData ?? []).map((row) => ({
    inventoryItemId: row.inventory_item_id as string,
    quantity: Number(row.quantity ?? 0),
  }));
  const foodCost = summarizeFoodCost({
    theoreticalHpp: totalHpp,
    itemRevenue,
    waste: wasteRows,
    opnameAdjustments,
    unitCostByItem: costByInventory,
  });

  const operatingExpenseRows = (expensesData ?? []).map((row) => ({
    id: row.id as string,
    expenseDate: String(row.expense_date ?? ""),
    category: isExpenseCategory(row.category)
      ? row.category
      : ("other" as ExpenseCategory),
    amount: Number(row.amount ?? 0),
    note: (row.note as string | null) ?? null,
    createdByName: String(row.created_by_name ?? "") || "Pengguna",
  }));
  const operatingExpenseTotal = operatingExpenseRows.reduce(
    (sum, row) => sum + row.amount,
    0,
  );
  const expenseCategoryMap = new Map<
    ExpenseCategory,
    { count: number; amount: number }
  >();
  for (const row of operatingExpenseRows) {
    const entry = expenseCategoryMap.get(row.category) ?? {
      count: 0,
      amount: 0,
    };
    entry.count += 1;
    entry.amount += row.amount;
    expenseCategoryMap.set(row.category, entry);
  }
  const expenseCategoryRows = Array.from(expenseCategoryMap.entries())
    .map(([category, entry]) => ({
      category,
      label: EXPENSE_CATEGORY_LABEL[category],
      badge: EXPENSE_CATEGORY_BADGE[category],
      ...entry,
    }))
    .sort((a, b) => b.amount - a.amount);
  const netProfit = summarizeNetProfit({
    netSales,
    actualFoodCost: foodCost.actualFoodCost,
    operatingExpenses: operatingExpenseTotal,
  });

  // Busy hours (Asia/Jakarta).
  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    orders: 0,
    revenue: 0,
  }));
  const hourFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    hourCycle: "h23",
  });
  for (const order of validOrders) {
    const parsedHour = Number(hourFormatter.format(new Date(order.createdAt)));
    const bucket = hourBuckets[Number.isFinite(parsedHour) ? parsedHour % 24 : 0];
    bucket.orders += 1;
    bucket.revenue += order.total;
  }
  const hasHourlySales = hourBuckets.some((bucket) => bucket.orders > 0);
  const peakHour = hourBuckets.reduce((best, bucket) =>
    bucket.revenue > best.revenue ? bucket : best,
  );
  const maxHourly = Math.max(1, ...hourBuckets.map((bucket) => bucket.revenue));

  // Cash session reconciliation.
  const sessionCashSales = new Map<string, number>();
  const sessionQrisSales = new Map<string, number>();
  for (const order of validOrders) {
    if (!order.cashSessionId) continue;
    const payment = paymentByOrder.get(order.id);
    const paid = Math.min(order.amountPaid, order.total);
    const cashPart = payment
      ? payment.cash
      : order.paymentMethod === "qris"
        ? 0
        : paid;
    const qrisPart = payment
      ? payment.qris
      : order.paymentMethod === "qris"
        ? paid
        : 0;
    if (cashPart > 0) {
      sessionCashSales.set(
        order.cashSessionId,
        (sessionCashSales.get(order.cashSessionId) ?? 0) + cashPart,
      );
    }
    if (qrisPart > 0) {
      sessionQrisSales.set(
        order.cashSessionId,
        (sessionQrisSales.get(order.cashSessionId) ?? 0) + qrisPart,
      );
    }
  }
  const movementsBySession = new Map<
    string,
    { movement_type: string; amount: number }[]
  >();
  for (const row of cashMovementsData ?? []) {
    const sessionId = row.cash_session_id as string;
    const list = movementsBySession.get(sessionId) ?? [];
    list.push({
      movement_type: String(row.movement_type ?? ""),
      amount: Number(row.amount ?? 0),
    });
    movementsBySession.set(sessionId, list);
  }
  const sessions: SessionData[] = (sessionsData ?? []).map((row) => {
    const id = row.id as string;
    const openingCash = Number(row.opening_cash ?? 0);
    const cash = sessionCashSales.get(id) ?? 0;
    const qris = sessionQrisSales.get(id) ?? 0;
    const movement = summarizeCashMovements(movementsBySession.get(id) ?? []);
    const expected = openingCash + cash + movement.net;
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
      qrisSales: qris,
      cashIn: movement.cashIn,
      cashOut: movement.cashOut,
      deposit: movement.deposit,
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
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/55 pt-4">
          <span className="text-[13px] font-medium text-ios-secondary">
            Ekspor CSV (bisa dibuka di Excel):
          </span>
          {[
            { jenis: "pesanan", label: "Pesanan" },
            { jenis: "item", label: "Item & margin" },
            { jenis: "foodcost", label: "Food cost" },
            { jenis: "laba", label: "Laba bersih" },
            { jenis: "biaya", label: "Biaya operasional" },
            { jenis: "sesi", label: "Sesi kas" },
          ].map((option) => (
            <a
              key={option.jenis}
              href={`/laporan/ekspor?jenis=${option.jenis}&dari=${from}&sampai=${to}`}
              download
              className="inline-flex h-9 items-center rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
            >
              {option.label}
            </a>
          ))}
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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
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
            Pembayaran tunai dan QRIS yang tercatat, termasuk split dan
            pembayaran bertahap.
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

      <Card>
        <CardTitle>Analisis jam sibuk</CardTitle>
        <CardDescription>
          Jumlah pesanan dan penjualan per jam dalam waktu Jakarta (WIB).
          Arahkan kursor ke batang untuk melihat detail tiap jam.
        </CardDescription>
        {hasHourlySales ? (
          <>
            <div className="mt-5 flex items-end gap-1">
              {hourBuckets.map((bucket) => {
                const height =
                  bucket.revenue > 0
                    ? Math.max(3, Math.round((bucket.revenue / maxHourly) * 100))
                    : 2;
                return (
                  <div
                    key={bucket.hour}
                    className="flex min-w-0 flex-1 flex-col items-center gap-1"
                    title={`${String(bucket.hour).padStart(2, "0")}:00 · ${bucket.orders} pesanan · ${formatRupiah(bucket.revenue)}`}
                  >
                    <div className="flex h-28 w-full items-end">
                      <div
                        className={cn(
                          "w-full rounded-t-[3px]",
                          bucket.revenue > 0
                            ? "bg-gradient-to-b from-[#3ddc74] to-[#1f9d48]"
                            : "bg-white/55",
                        )}
                        style={{ height: `${height}%` }}
                      />
                    </div>
                    <span className="h-3 w-full text-center text-[9px] text-ios-gray">
                      {bucket.hour % 3 === 0 ? bucket.hour : ""}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 rounded-2xl bg-ios-fill px-4 py-3 text-[13px] text-ios-secondary">
              Jam tersibuk:{" "}
              <span className="font-semibold text-ios-label">
                {String(peakHour.hour).padStart(2, "0")}:00–
                {String((peakHour.hour + 1) % 24).padStart(2, "0")}:00
              </span>{" "}
              · {peakHour.orders} pesanan · {formatRupiah(peakHour.revenue)}.
            </p>
          </>
        ) : (
          <p className="mt-5 rounded-2xl border border-white/60 bg-white/25 px-4 py-8 text-center text-[13px] text-ios-secondary">
            Belum ada pesanan pada rentang ini.
          </p>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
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
              <dt className="text-ios-secondary">Total diskon diberikan</dt>
              <dd>{formatRupiah(discountTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">
                Piutang / sisa bayar ({receivableCount} pesanan)
              </dt>
              <dd
                className={cn(
                  receivableTotal > 0 ? "font-semibold text-[#b25e00]" : undefined,
                )}
              >
                {formatRupiah(receivableTotal)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Total HPP item (estimasi)</dt>
              <dd>{formatRupiah(totalHpp)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Bahan terbuang</dt>
              <dd>{formatRupiah(foodCost.wasteTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Selisih kurang stok opname</dt>
              <dd>{formatRupiah(foodCost.opnameShortageCost)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Food cost aktual</dt>
              <dd className="font-semibold">
                {formatRupiah(foodCost.actualFoodCost)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Food cost aktual %</dt>
              <dd>{foodCost.foodCostPercent.toLocaleString("id-ID")}%</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Biaya operasional</dt>
              <dd>{formatRupiah(operatingExpenseTotal)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Laba bersih (sederhana)</dt>
              <dd
                className={cn(
                  "font-semibold",
                  netProfit.netProfit >= 0 ? "text-[#1f8f3f]" : "text-ios-red",
                )}
              >
                {formatRupiah(netProfit.netProfit)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ios-secondary">Margin kotor item (estimasi)</dt>
              <dd>{formatRupiah(grossMargin)}</dd>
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
            dihitung dari uang fisik dikurangi modal awal, penjualan tunai, kas
            masuk, kas keluar, dan setoran sesi.
          </p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Laba bersih sederhana</CardTitle>
            <CardDescription>
              Penjualan bersih dikurangi food cost aktual dan biaya operasional
              toko pada rentang ini.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/laporan/ekspor?jenis=laba&dari=${from}&sampai=${to}`}
              download
              className="inline-flex h-9 items-center rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
            >
              Ekspor CSV
            </Link>
            {session.permissions.includes(PERMISSIONS.expensesManage) ? (
              <Link
                href="/biaya"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
              >
                <Wallet className="h-3.5 w-3.5" />
                Catat biaya
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Penjualan bersih
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]">
              {formatRupiah(netSales)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              Setelah diskon pesanan
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Food cost aktual
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]">
              {formatRupiah(foodCost.actualFoodCost)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              Resep + bahan terbuang + selisih opname
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Biaya operasional
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em] text-[#b25e00]">
              {formatRupiah(operatingExpenseTotal)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {operatingExpenseRows.length} catatan biaya
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Laba bersih
            </p>
            <p
              className={cn(
                "mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]",
                netProfit.netProfit >= 0 ? "text-[#1f8f3f]" : "text-ios-red",
              )}
            >
              {formatRupiah(netProfit.netProfit)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {netProfit.netProfit >= 0 ? "Margin" : "Rugi"}{" "}
              {Math.abs(netProfit.netProfitPercent).toLocaleString("id-ID")}%
              {" "}dari penjualan bersih
            </p>
          </div>
        </div>

        {expenseCategoryRows.length > 0 ? (
          <div className="mt-4 rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[14px] font-semibold">
              Rincian biaya operasional
            </p>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {expenseCategoryRows.map((row) => {
                const share =
                  operatingExpenseTotal > 0
                    ? Math.round((row.amount / operatingExpenseTotal) * 100)
                    : 0;
                return (
                  <li
                    key={row.category}
                    className="flex items-center justify-between gap-2 text-[13px]"
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge className={row.badge}>{row.label}</Badge>
                      <span className="text-[12px] text-ios-secondary">
                        {row.count} catatan
                      </span>
                    </span>
                    <span className="shrink-0 text-right font-semibold">
                      {formatRupiah(row.amount)}
                      <span className="block text-[11px] font-medium text-ios-secondary">
                        {share}%
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="mt-4 rounded-2xl border border-white/60 bg-white/25 px-4 py-5 text-center text-[13px] text-ios-secondary">
            Belum ada biaya operasional pada rentang ini. Catat sewa, gaji,
            listrik, gas, kemasan, dan biaya lain lewat halaman Biaya
            operasional agar laba bersih dihitung lengkap.
          </p>
        )}

        <div className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-ios-secondary">
          <p>
            <span className="font-semibold text-ios-label">
              Laba bersih = penjualan bersih − food cost aktual − biaya
              operasional.
            </span>{" "}
            Ini estimasi sederhana; pajak penghasilan, cicilan, dan penyusutan
            belum dihitung.
          </p>
          {missingRecipeCount > 0 ? (
            <p>
              {missingRecipeCount} menu terjual belum punya resep sehingga
              HPP-nya dihitung Rp 0 dan laba bisa tampak lebih besar.
            </p>
          ) : null}
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Food cost aktual</CardTitle>
            <CardDescription>
              Food cost teoretis dihitung dari resep × HPP bahan. Food cost
              aktual menambahkan nilai bahan terbuang dan selisih kurang stok
              opname. Persentase memakai pendapatan item sebelum diskon
              pesanan.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/laporan/ekspor?jenis=foodcost&dari=${from}&sampai=${to}`}
              download
              className="inline-flex h-9 items-center rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
            >
              Ekspor CSV
            </Link>
            <Link
              href="/inventaris/terbuang"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/85 bg-white/55 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Catat bahan terbuang
            </Link>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              HPP teoretis (resep)
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]">
              {formatRupiah(foodCost.theoreticalHpp)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {foodCost.theoreticalPercent.toLocaleString("id-ID")}% dari
              pendapatan item
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Bahan terbuang
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em] text-ios-red">
              {formatRupiah(foodCost.wasteTotal)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {foodCost.wasteCount} catatan · HPP saat dicatat
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Selisih kurang opname
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]">
              {formatRupiah(foodCost.opnameShortageCost)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {foodCost.opnameShortageCount} bahan · HPP saat ini
            </p>
          </div>
          <div className="rounded-[20px] border border-white/65 bg-white/25 p-4">
            <p className="text-[12px] font-medium text-ios-secondary">
              Food cost aktual
            </p>
            <p className="mt-1.5 text-[22px] leading-tight font-bold tracking-[-0.03em]">
              {formatRupiah(foodCost.actualFoodCost)}
            </p>
            <p className="mt-1 text-[12px] text-ios-gray">
              {foodCost.foodCostPercent.toLocaleString("id-ID")}% dari
              pendapatan item
            </p>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-[12px] leading-relaxed text-ios-secondary">
          <p>
            Tambahan di luar resep:{" "}
            <span className="font-semibold text-ios-label">
              {formatRupiah(foodCost.extraCost)}
            </span>{" "}
            ({foodCost.extraPercent.toLocaleString("id-ID")}% dari pendapatan
            item).
          </p>
          {foodCost.opnameSurplusCost > 0 ? (
            <p>
              Kelebihan stok opname {formatRupiah(foodCost.opnameSurplusCost)}{" "}
              tidak dikurangkan dari food cost aktual.
            </p>
          ) : null}
          {missingRecipeCount > 0 ? (
            <p>
              {missingRecipeCount} menu terjual belum punya resep sehingga HPP
              teoretisnya dihitung Rp 0.
            </p>
          ) : null}
        </div>

        {foodCost.byItem.length > 0 ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-5">
            <div className="rounded-[20px] border border-white/65 bg-white/25 p-4 lg:col-span-3">
              <p className="text-[14px] font-semibold">Bahan terbuang</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[260px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-white/55 text-[12px] text-ios-secondary">
                      <th className="py-2 pr-3 font-medium">Bahan</th>
                      <th className="py-2 pr-3 text-right font-medium">Jumlah</th>
                      <th className="py-2 text-right font-medium">Nilai</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/50">
                    {foodCost.byItem.slice(0, 10).map((row) => (
                      <tr key={row.inventoryItemId}>
                        <td className="py-2.5 pr-3">
                          <span className="font-semibold">{row.itemName}</span>
                          <span className="block text-[12px] text-ios-secondary">
                            {row.count} catatan
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {formatQuantity(row.quantity)} {row.unit}
                        </td>
                        <td className="py-2.5 text-right font-semibold">
                          {formatRupiah(row.cost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {foodCost.byItem.length > 10 ? (
                <p className="mt-3 text-[12px] text-ios-secondary">
                  Menampilkan 10 bahan dengan nilai terbuang teratas dari{" "}
                  {foodCost.byItem.length} bahan. Unduh CSV untuk daftar
                  lengkap.
                </p>
              ) : null}
            </div>
            <div className="rounded-[20px] border border-white/65 bg-white/25 p-4 lg:col-span-2">
              <p className="text-[14px] font-semibold">Alasan terbuang</p>
              <ul className="mt-3 space-y-2.5">
                {foodCost.byReason.map((row) => (
                  <li
                    key={row.reason}
                    className="flex items-center justify-between gap-2 text-[13px]"
                  >
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge className={WASTE_REASON_BADGE[row.reason]}>
                        {row.label}
                      </Badge>
                      <span className="text-[12px] text-ios-secondary">
                        {row.count} catatan
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold">
                      {formatRupiah(row.cost)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <p className="mt-5 rounded-2xl border border-white/60 bg-white/25 px-4 py-6 text-center text-[13px] text-ios-secondary">
            Belum ada bahan terbuang pada rentang ini. Catat lewat halaman
            Bahan terbuang agar nilainya masuk food cost aktual.
          </p>
        )}
      </Card>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Margin per menu</CardTitle>
          <CardDescription>
            Estimasi dari resep × HPP bahan. Pendapatan item dihitung sebelum
            diskon pesanan. Menu tanpa resep ditandai agar HPP-nya dilengkapi.
          </CardDescription>
        </div>
        <div className="overflow-x-auto border-t border-white/55">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-white/55 text-[12px] text-ios-secondary">
                <th className="px-5 py-3 font-medium">Menu</th>
                <th className="px-4 py-3 text-right font-medium">Terjual</th>
                <th className="px-4 py-3 text-right font-medium">Pendapatan</th>
                <th className="px-4 py-3 text-right font-medium">HPP</th>
                <th className="px-4 py-3 text-right font-medium">Margin</th>
                <th className="px-5 py-3 text-right font-medium">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/50">
              {marginRows.slice(0, 15).map((row) => (
                <tr key={row.name}>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{row.name}</span>
                      {!row.hasRecipe ? (
                        <Badge className="bg-ios-orange/15 text-[#b25e00]">
                          Resep belum ada
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[12px] text-ios-secondary">
                      {row.itemType === "drink" ? "Minuman" : "Makanan"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right">{row.quantity}</td>
                  <td className="px-4 py-3 text-right">
                    {formatRupiah(row.revenue)}
                  </td>
                  <td className="px-4 py-3 text-right">{formatRupiah(row.hpp)}</td>
                  <td
                    className={cn(
                      "px-4 py-3 text-right font-semibold",
                      row.margin >= 0 ? "text-[#1f8f3f]" : "text-ios-red",
                    )}
                  >
                    {formatRupiah(row.margin)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {row.marginPercent.toLocaleString("id-ID")}%
                  </td>
                </tr>
              ))}
              {marginRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-8 text-center text-[14px] text-ios-secondary"
                  >
                    Belum ada item terjual pada rentang ini.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {marginRows.length > 15 ? (
          <p className="border-t border-white/55 px-5 py-3 text-[12px] text-ios-secondary">
            Menampilkan 15 menu dengan pendapatan teratas dari {marginRows.length}{" "}
            menu. Unduh ekspor item untuk daftar lengkap.
          </p>
        ) : null}
      </Card>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Rekonsiliasi sesi kas</CardTitle>
          <CardDescription>
            {sessions.length} sesi kas dibuka pada rentang ini. Uang seharusnya
            menghitung penjualan tunai dan pergerakan kas.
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

                <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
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
                    <dt className="text-ios-secondary">Penjualan QRIS</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.qrisSales)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Kas masuk</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.cashIn)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Kas keluar</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.cashOut)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Setoran</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.deposit)}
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
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-3" />
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-2" />
      </div>
      <div className="h-[280px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
