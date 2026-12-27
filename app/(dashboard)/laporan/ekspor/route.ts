import { getSession } from "@/lib/auth/session";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { isDiscountType } from "@/lib/discounts/calc";
import {
  EXPENSE_CATEGORY_LABEL,
  isExpenseCategory,
  type ExpenseCategory,
} from "@/lib/expenses/constants";
import {
  isWasteReason,
  WASTE_REASON_LABEL,
} from "@/lib/inventory/waste";
import { formatDateTime, PAYMENT_METHOD_LABEL, type OrderPaymentMethod } from "@/lib/pos/order";
import {
  summarizeFoodCost,
  type FoodCostWasteInput,
} from "@/lib/reports/food-cost";
import { summarizeNetProfit } from "@/lib/reports/net-profit";
import {
  addDays,
  formatDateLabel,
  isValidDateStr,
  jakartaToday,
} from "@/lib/reports/date";
import { createClient } from "@/lib/supabase/server";

const CSV_DELIMITER = ";";

function csvCell(value: unknown) {
  const text = String(value ?? "");
  if (
    text.includes(CSV_DELIMITER) ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(rows: unknown[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) => row.map(csvCell).join(CSV_DELIMITER))
      .join("\r\n") +
    "\r\n"
  );
}

function parseRange(params: URLSearchParams) {
  const today = jakartaToday();
  const rawFrom = params.get("dari") ?? "";
  const rawTo = params.get("sampai") ?? "";
  let from = isValidDateStr(rawFrom) ? rawFrom : addDays(today, -6);
  let to = isValidDateStr(rawTo) ? rawTo : today;
  if (from > to) {
    const swap = from;
    from = to;
    to = swap;
  }
  const minFrom = addDays(to, -365);
  if (from < minFrom) from = minFrom;
  return { from, to };
}

function csvResponse(filename: string, rows: unknown[][]) {
  return new Response(toCsv(rows), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

function chunkIds(ids: string[], size = 100) {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) {
    chunks.push(ids.slice(i, i + size));
  }
  return chunks;
}

function percent(part: number, whole: number) {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

function paymentMethodKey(value: unknown): OrderPaymentMethod {
  return value === "qris" ? "qris" : value === "split" ? "split" : "cash";
}

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) {
    return new Response("Sesi tidak valid. Silakan masuk kembali.", {
      status: 401,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  if (!session.permissions.includes(PERMISSIONS.reportsView)) {
    return new Response("Anda tidak punya akses ke laporan.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const url = new URL(request.url);
  const jenis = url.searchParams.get("jenis") ?? "pesanan";
  const { from, to } = parseRange(url.searchParams);
  const startIso = `${from}T00:00:00+07:00`;
  const endIso = `${to}T23:59:59.999+07:00`;
  const supabase = await createClient();

  if (jenis === "pesanan") {
    const { data: ordersData } = await supabase
      .from("orders")
      .select(
        "id, order_number, created_at, status, order_type, customer_name, cashier_name, subtotal, discount_amount, discount_type, voucher_code, service_amount, tax_amount, total, amount_paid, payment_status, payment_method, refund_amount",
      )
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: true })
      .limit(5000);
    const orders = ordersData ?? [];
    const orderIds = orders.map((row) => row.id as string);
    const paymentResults = await Promise.all(
      chunkIds(orderIds).map((chunk) =>
        supabase
          .from("order_payments")
          .select("order_id, amount, payment_method")
          .in("order_id", chunk),
      ),
    );
    const cashByOrder = new Map<string, number>();
    const qrisByOrder = new Map<string, number>();
    for (const result of paymentResults) {
      for (const payment of result.data ?? []) {
        const id = payment.order_id as string;
        const amount = Number(payment.amount ?? 0);
        if (payment.payment_method === "qris") {
          qrisByOrder.set(id, (qrisByOrder.get(id) ?? 0) + amount);
        } else {
          cashByOrder.set(id, (cashByOrder.get(id) ?? 0) + amount);
        }
      }
    }

    const rows: unknown[][] = [
      [
        "Tanggal",
        "No Pesanan",
        "Tipe",
        "Status",
        "Status Bayar",
        "Pelanggan",
        "Kasir",
        "Subtotal",
        "Diskon",
        "Jenis Diskon",
        "Voucher",
        "Biaya Layanan",
        "Pajak",
        "Total",
        "Dibayar",
        "Sisa Tagihan",
        "Tunai",
        "QRIS",
        "Metode",
        "Refund",
      ],
    ];
    for (const order of orders) {
      const id = order.id as string;
      const total = Number(order.total ?? 0);
      const amountPaid = Number(order.amount_paid ?? total);
      rows.push([
        formatDateTime(order.created_at as string),
        order.order_number ?? "",
        order.order_type === "dine_in" ? "Dine In" : "Take Away",
        order.status ?? "",
        order.payment_status ?? "",
        order.customer_name ?? "",
        order.cashier_name ?? "",
        Number(order.subtotal ?? 0),
        Number(order.discount_amount ?? 0),
        isDiscountType(order.discount_type) ? order.discount_type : "",
        order.voucher_code ?? "",
        Number(order.service_amount ?? 0),
        Number(order.tax_amount ?? 0),
        total,
        amountPaid,
        Math.max(0, total - amountPaid),
        cashByOrder.get(id) ?? 0,
        qrisByOrder.get(id) ?? 0,
        PAYMENT_METHOD_LABEL[paymentMethodKey(order.payment_method)],
        Number(order.refund_amount ?? 0),
      ]);
    }
    return csvResponse(`laporan-pesanan-${from}-${to}.csv`, rows);
  }

  if (jenis === "item") {
    const { data: ordersData } = await supabase
      .from("orders")
      .select("id, order_number, created_at")
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .not("status", "in", "(cancelled,refunded)")
      .order("created_at", { ascending: true })
      .limit(5000);
    const orders = ordersData ?? [];
    const orderById = new Map(
      orders.map((order) => [
        order.id as string,
        {
          orderNumber: String(order.order_number ?? ""),
          createdAt: order.created_at as string,
        },
      ]),
    );
    const orderIds = orders.map((order) => order.id as string);

    const itemResults = await Promise.all(
      chunkIds(orderIds).map((chunk) =>
        supabase
          .from("order_items")
          .select(
            "order_id, product_id, product_name, category_name, item_type, variant_name, quantity, unit_price, line_total",
          )
          .in("order_id", chunk),
      ),
    );
    const orderItems = itemResults.flatMap((result) => result.data ?? []);

    const [{ data: recipeData }, { data: inventoryData }] = await Promise.all([
      supabase
        .from("product_recipe_items")
        .select("product_id, inventory_item_id, quantity"),
      supabase.from("inventory_items").select("id, unit_cost"),
    ]);
    const costByItem = new Map(
      (inventoryData ?? []).map((row) => [
        row.id as string,
        Number(row.unit_cost ?? 0),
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
    const hppPerUnit = (productId: string | null) => {
      if (!productId) return { cost: 0, hasRecipe: false };
      const recipe = recipeByProduct.get(productId) ?? [];
      if (recipe.length === 0) return { cost: 0, hasRecipe: false };
      const cost = recipe.reduce(
        (sum, row) =>
          sum + Math.round(row.quantity * (costByItem.get(row.inventoryItemId) ?? 0)),
        0,
      );
      return { cost, hasRecipe: true };
    };

    const rows: unknown[][] = [
      [
        "Tanggal",
        "No Pesanan",
        "Produk",
        "Kategori",
        "Jenis",
        "Variasi",
        "Jumlah",
        "Harga Satuan",
        "Total Baris",
        "HPP per Porsi",
        "Total HPP",
        "Margin",
        "Margin %",
        "Catatan HPP",
      ],
    ];
    for (const item of orderItems) {
      const orderId = item.order_id as string;
      const order = orderById.get(orderId);
      const quantity = Number(item.quantity ?? 0);
      const lineTotal = Number(item.line_total ?? 0);
      const hpp = hppPerUnit((item.product_id as string | null) ?? null);
      const totalHpp = Math.round(hpp.cost * quantity);
      const margin = lineTotal - totalHpp;
      rows.push([
        order ? formatDateTime(order.createdAt) : "",
        order?.orderNumber ?? "",
        item.product_name ?? "",
        item.category_name ?? "",
        item.item_type === "drink" ? "Minuman" : "Makanan",
        item.variant_name ?? "",
        quantity,
        Number(item.unit_price ?? 0),
        lineTotal,
        hpp.cost,
        totalHpp,
        margin,
        percent(margin, lineTotal),
        hpp.hasRecipe ? "" : "Resep belum ada",
      ]);
    }
    return csvResponse(`laporan-item-${from}-${to}.csv`, rows);
  }

  if (jenis === "foodcost") {
    const [
      { data: ordersData },
      { data: wasteData },
      { data: opnameData },
      { data: recipeData },
      { data: inventoryData },
    ] = await Promise.all([
      supabase
        .from("orders")
        .select("id")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .not("status", "in", "(cancelled,refunded)")
        .order("created_at", { ascending: true })
        .limit(5000),
      supabase
        .from("inventory_waste")
        .select(
          "id, inventory_item_id, quantity, reason, note, unit_cost, total_cost, created_by_name, created_at",
        )
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("stock_movements")
        .select("inventory_item_id, quantity")
        .eq("reference_type", "opname")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .limit(5000),
      supabase
        .from("product_recipe_items")
        .select("product_id, inventory_item_id, quantity"),
      supabase.from("inventory_items").select("id, name, unit, unit_cost"),
    ]);

    const orderIds = (ordersData ?? []).map((row) => row.id as string);
    const itemResults = await Promise.all(
      chunkIds(orderIds).map((chunk) =>
        supabase
          .from("order_items")
          .select("product_id, quantity, line_total")
          .in("order_id", chunk),
      ),
    );

    const inventoryById = new Map(
      (inventoryData ?? []).map((row) => [
        row.id as string,
        {
          name: String(row.name ?? "Bahan"),
          unit: String(row.unit ?? ""),
          unitCost: Number(row.unit_cost ?? 0),
        },
      ]),
    );
    const costByItem = new Map(
      Array.from(inventoryById.entries()).map(([id, item]) => [
        id,
        item.unitCost,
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

    let itemRevenue = 0;
    let theoreticalHpp = 0;
    for (const result of itemResults) {
      for (const item of result.data ?? []) {
        const quantity = Number(item.quantity ?? 0);
        itemRevenue += Number(item.line_total ?? 0);
        const productId = (item.product_id as string | null) ?? null;
        const recipe = productId ? (recipeByProduct.get(productId) ?? []) : [];
        if (recipe.length === 0) continue;
        const unitHpp = recipe.reduce(
          (sum, row) =>
            sum +
            Math.round(row.quantity * (costByItem.get(row.inventoryItemId) ?? 0)),
          0,
        );
        theoreticalHpp += Math.round(unitHpp * quantity);
      }
    }

    const wasteRows: FoodCostWasteInput[] = (wasteData ?? []).map((row) => {
      const itemId = row.inventory_item_id as string;
      const meta = inventoryById.get(itemId);
      return {
        id: row.id as string,
        inventoryItemId: itemId,
        itemName: meta?.name ?? "Bahan",
        unit: meta?.unit ?? "",
        quantity: Number(row.quantity ?? 0),
        unitCost: Number(row.unit_cost ?? 0),
        totalCost: Number(row.total_cost ?? 0),
        reason: isWasteReason(row.reason) ? row.reason : "other",
        note: (row.note as string | null) ?? null,
        createdByName: String(row.created_by_name ?? "") || "Pengguna",
        createdAt: row.created_at as string,
      };
    });

    const summary = summarizeFoodCost({
      theoreticalHpp,
      itemRevenue,
      waste: wasteRows,
      opnameAdjustments: (opnameData ?? []).map((row) => ({
        inventoryItemId: row.inventory_item_id as string,
        quantity: Number(row.quantity ?? 0),
      })),
      unitCostByItem: costByItem,
    });

    const rows: unknown[][] = [
      ["Laporan Food Cost Aktual", `${from} s.d. ${to}`],
      [],
      ["Komponen", "Nilai"],
      ["Pendapatan item (sebelum diskon)", Math.round(itemRevenue)],
      ["HPP teoretis (resep)", summary.theoreticalHpp],
      ["Bahan terbuang", summary.wasteTotal],
      ["Selisih kurang stok opname", summary.opnameShortageCost],
      ["Kelebihan stok opname (tidak dikurangkan)", summary.opnameSurplusCost],
      ["Food cost aktual", summary.actualFoodCost],
      ["Food cost teoretis %", summary.theoreticalPercent],
      ["Food cost aktual %", summary.foodCostPercent],
      [],
      ["Rincian bahan terbuang"],
      [
        "Tanggal",
        "Bahan",
        "Satuan",
        "Jumlah",
        "Alasan",
        "HPP per satuan",
        "Total nilai",
        "Catatan",
        "Dicatat oleh",
      ],
      ...wasteRows.map((row) => [
        formatDateTime(row.createdAt),
        row.itemName,
        row.unit,
        row.quantity,
        WASTE_REASON_LABEL[row.reason],
        row.unitCost,
        row.totalCost,
        row.note ?? "",
        row.createdByName,
      ]),
      [],
      ["Rekap bahan terbuang"],
      ["Bahan", "Satuan", "Jumlah", "Nilai"],
      ...summary.byItem.map((row) => [
        row.itemName,
        row.unit,
        row.quantity,
        row.cost,
      ]),
      [],
      ["Rekap alasan terbuang"],
      ["Alasan", "Jumlah catatan", "Nilai"],
      ...summary.byReason.map((row) => [row.label, row.count, row.cost]),
    ];
    return csvResponse(`laporan-food-cost-${from}-${to}.csv`, rows);
  }

  if (jenis === "biaya" || jenis === "laba") {
    const { data: expensesData } = await supabase
      .from("operating_expenses")
      .select(
        "id, expense_date, category, amount, note, created_by_name, created_at",
      )
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(5000);

    const expenseRows = (expensesData ?? []).map((row) => ({
      expenseDate: String(row.expense_date ?? ""),
      category: isExpenseCategory(row.category)
        ? row.category
        : ("other" as ExpenseCategory),
      amount: Number(row.amount ?? 0),
      note: String(row.note ?? ""),
      createdByName: String(row.created_by_name ?? ""),
    }));
    const operatingExpenses = expenseRows.reduce(
      (sum, row) => sum + row.amount,
      0,
    );

    if (jenis === "biaya") {
      const rows: unknown[][] = [
        ["Laporan Biaya Operasional", `${from} s.d. ${to}`],
        [],
        ["Tanggal", "Kategori", "Keterangan", "Jumlah", "Dicatat oleh"],
        ...expenseRows.map((row) => [
          formatDateLabel(row.expenseDate),
          EXPENSE_CATEGORY_LABEL[row.category],
          row.note,
          row.amount,
          row.createdByName,
        ]),
        [],
        ["Total", "", "", operatingExpenses, ""],
      ];
      return csvResponse(`laporan-biaya-${from}-${to}.csv`, rows);
    }

    const [
      { data: ordersData },
      { data: wasteData },
      { data: opnameData },
      { data: recipeData },
      { data: inventoryData },
    ] = await Promise.all([
      supabase
        .from("orders")
        .select("id, total")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .not("status", "in", "(cancelled,refunded)")
        .order("created_at", { ascending: true })
        .limit(5000),
      supabase
        .from("inventory_waste")
        .select(
          "id, inventory_item_id, quantity, reason, note, unit_cost, total_cost, created_by_name, created_at",
        )
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("stock_movements")
        .select("inventory_item_id, quantity")
        .eq("reference_type", "opname")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .limit(5000),
      supabase
        .from("product_recipe_items")
        .select("product_id, inventory_item_id, quantity"),
      supabase.from("inventory_items").select("id, name, unit, unit_cost"),
    ]);

    const netSales = (ordersData ?? []).reduce(
      (sum, row) => sum + Number(row.total ?? 0),
      0,
    );
    const orderIds = (ordersData ?? []).map((row) => row.id as string);
    const itemResults = await Promise.all(
      chunkIds(orderIds).map((chunk) =>
        supabase
          .from("order_items")
          .select("product_id, quantity, line_total")
          .in("order_id", chunk),
      ),
    );

    const inventoryById = new Map(
      (inventoryData ?? []).map((row) => [
        row.id as string,
        {
          name: String(row.name ?? "Bahan"),
          unit: String(row.unit ?? ""),
          unitCost: Number(row.unit_cost ?? 0),
        },
      ]),
    );
    const costByItem = new Map(
      Array.from(inventoryById.entries()).map(([id, item]) => [
        id,
        item.unitCost,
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

    let itemRevenue = 0;
    let theoreticalHpp = 0;
    for (const result of itemResults) {
      for (const item of result.data ?? []) {
        const quantity = Number(item.quantity ?? 0);
        itemRevenue += Number(item.line_total ?? 0);
        const productId = (item.product_id as string | null) ?? null;
        const recipe = productId ? (recipeByProduct.get(productId) ?? []) : [];
        if (recipe.length === 0) continue;
        const unitHpp = recipe.reduce(
          (sum, row) =>
            sum +
            Math.round(
              row.quantity * (costByItem.get(row.inventoryItemId) ?? 0),
            ),
          0,
        );
        theoreticalHpp += Math.round(unitHpp * quantity);
      }
    }

    const wasteRows: FoodCostWasteInput[] = (wasteData ?? []).map((row) => {
      const itemId = row.inventory_item_id as string;
      const meta = inventoryById.get(itemId);
      return {
        id: row.id as string,
        inventoryItemId: itemId,
        itemName: meta?.name ?? "Bahan",
        unit: meta?.unit ?? "",
        quantity: Number(row.quantity ?? 0),
        unitCost: Number(row.unit_cost ?? 0),
        totalCost: Number(row.total_cost ?? 0),
        reason: isWasteReason(row.reason) ? row.reason : "other",
        note: (row.note as string | null) ?? null,
        createdByName: String(row.created_by_name ?? "") || "Pengguna",
        createdAt: row.created_at as string,
      };
    });

    const foodCost = summarizeFoodCost({
      theoreticalHpp,
      itemRevenue,
      waste: wasteRows,
      opnameAdjustments: (opnameData ?? []).map((row) => ({
        inventoryItemId: row.inventory_item_id as string,
        quantity: Number(row.quantity ?? 0),
      })),
      unitCostByItem: costByItem,
    });
    const summary = summarizeNetProfit({
      netSales,
      actualFoodCost: foodCost.actualFoodCost,
      operatingExpenses,
    });

    const byCategory = new Map<
      ExpenseCategory,
      { count: number; amount: number }
    >();
    for (const row of expenseRows) {
      const entry = byCategory.get(row.category) ?? { count: 0, amount: 0 };
      entry.count += 1;
      entry.amount += row.amount;
      byCategory.set(row.category, entry);
    }
    const categoryRows = Array.from(byCategory.entries())
      .map(([category, entry]) => ({
        label: EXPENSE_CATEGORY_LABEL[category],
        count: entry.count,
        amount: entry.amount,
      }))
      .sort((a, b) => b.amount - a.amount)
      .map((row) => [row.label, row.count, row.amount] as unknown[]);

    const rows: unknown[][] = [
      ["Laporan Laba Bersih Sederhana", `${from} s.d. ${to}`],
      [],
      ["Komponen", "Nilai"],
      ["Penjualan bersih", summary.netSales],
      ["Food cost aktual", summary.actualFoodCost],
      ["Biaya operasional", summary.operatingExpenses],
      ["Laba bersih sederhana", summary.netProfit],
      ["Laba bersih %", summary.netProfitPercent],
      [],
      ["Rekap biaya operasional"],
      ["Kategori", "Jumlah catatan", "Nilai"],
      ...categoryRows,
      [],
      ["Rincian biaya operasional"],
      ["Tanggal", "Kategori", "Keterangan", "Jumlah", "Dicatat oleh"],
      ...expenseRows.map((row) => [
        formatDateLabel(row.expenseDate),
        EXPENSE_CATEGORY_LABEL[row.category],
        row.note,
        row.amount,
        row.createdByName,
      ]),
      [],
      [
        "Catatan",
        "Laba bersih = penjualan bersih - food cost aktual - biaya operasional. Estimasi sederhana; pajak penghasilan, cicilan, dan penyusutan belum dihitung.",
      ],
    ];
    return csvResponse(`laporan-laba-bersih-${from}-${to}.csv`, rows);
  }

  if (jenis === "sesi") {
    const { data: sessionsData } = await supabase
      .from("cash_sessions")
      .select(
        "id, opened_by_name, opened_at, closed_by_name, closed_at, opening_cash, closing_cash, notes, status",
      )
      .gte("opened_at", startIso)
      .lte("opened_at", endIso)
      .order("opened_at", { ascending: true })
      .limit(500);
    const sessions = sessionsData ?? [];
    const sessionIds = sessions.map((row) => row.id as string);

    const [{ data: ordersData }, { data: movementsData }] = await Promise.all([
      sessionIds.length
        ? supabase
            .from("orders")
            .select("id, cash_session_id, total, status")
            .in("cash_session_id", sessionIds)
        : Promise.resolve({ data: [] }),
      sessionIds.length
        ? supabase
            .from("cash_movements")
            .select("cash_session_id, movement_type, amount")
            .in("cash_session_id", sessionIds)
        : Promise.resolve({ data: [] }),
    ]);
    const validOrders = (ordersData ?? []).filter(
      (row) => row.status !== "cancelled" && row.status !== "refunded",
    );
    const orderSession = new Map(
      validOrders.map((row) => [row.id as string, row.cash_session_id as string]),
    );
    const paymentResults = await Promise.all(
      chunkIds(validOrders.map((row) => row.id as string)).map((chunk) =>
        supabase
          .from("order_payments")
          .select("order_id, amount, payment_method")
          .in("order_id", chunk),
      ),
    );
    const cashBySession = new Map<string, number>();
    const qrisBySession = new Map<string, number>();
    for (const result of paymentResults) {
      for (const payment of result.data ?? []) {
        const sessionId = orderSession.get(payment.order_id as string);
        if (!sessionId) continue;
        const amount = Number(payment.amount ?? 0);
        if (payment.payment_method === "qris") {
          qrisBySession.set(sessionId, (qrisBySession.get(sessionId) ?? 0) + amount);
        } else {
          cashBySession.set(sessionId, (cashBySession.get(sessionId) ?? 0) + amount);
        }
      }
    }
    const salesBySession = new Map<string, { count: number; total: number }>();
    for (const order of validOrders) {
      const sessionId = order.cash_session_id as string;
      const current = salesBySession.get(sessionId) ?? { count: 0, total: 0 };
      current.count += 1;
      current.total += Number(order.total ?? 0);
      salesBySession.set(sessionId, current);
    }
    const movementBySession = new Map<
      string,
      { cashIn: number; cashOut: number; deposit: number }
    >();
    for (const row of movementsData ?? []) {
      const sessionId = row.cash_session_id as string;
      const current = movementBySession.get(sessionId) ?? {
        cashIn: 0,
        cashOut: 0,
        deposit: 0,
      };
      const amount = Number(row.amount ?? 0);
      if (row.movement_type === "in") current.cashIn += amount;
      else if (row.movement_type === "out") current.cashOut += amount;
      else if (row.movement_type === "deposit") current.deposit += amount;
      movementBySession.set(sessionId, current);
    }

    const rows: unknown[][] = [
      [
        "Dibuka",
        "Ditutup",
        "Kasir Buka",
        "Kasir Tutup",
        "Status",
        "Jumlah Pesanan",
        "Total Penjualan",
        "Tunai",
        "QRIS",
        "Kas Masuk",
        "Kas Keluar",
        "Setoran",
        "Uang Seharusnya",
        "Uang Fisik",
        "Selisih",
        "Catatan",
      ],
    ];
    for (const session of sessions) {
      const id = session.id as string;
      const sales = salesBySession.get(id) ?? { count: 0, total: 0 };
      const movement = movementBySession.get(id) ?? {
        cashIn: 0,
        cashOut: 0,
        deposit: 0,
      };
      const cash = cashBySession.get(id) ?? 0;
      const qris = qrisBySession.get(id) ?? 0;
      const expected =
        Number(session.opening_cash ?? 0) +
        cash +
        movement.cashIn -
        movement.cashOut -
        movement.deposit;
      const closing =
        session.closing_cash === null || session.closing_cash === undefined
          ? null
          : Number(session.closing_cash);
      rows.push([
        formatDateTime(session.opened_at as string),
        session.closed_at ? formatDateTime(session.closed_at as string) : "",
        session.opened_by_name ?? "",
        session.closed_by_name ?? "",
        session.status === "open" ? "Berjalan" : "Ditutup",
        sales.count,
        sales.total,
        cash,
        qris,
        movement.cashIn,
        movement.cashOut,
        movement.deposit,
        expected,
        closing ?? "",
        closing === null ? "" : closing - expected,
        session.notes ?? "",
      ]);
    }
    return csvResponse(`laporan-sesi-${from}-${to}.csv`, rows);
  }

  return new Response("Jenis ekspor tidak dikenal. Pakai pesanan, item, foodcost, laba, biaya, atau sesi.", {
    status: 400,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
