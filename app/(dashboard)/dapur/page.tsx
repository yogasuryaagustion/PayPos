import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { KitchenBoard } from "@/components/kitchen/kitchen-board";
import { StockAlertBanner } from "@/components/menu/stock-alert-banner";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import type { AvailabilityProduct } from "@/lib/menu/availability";
import { getMenuStockAlerts, stockIssueMap } from "@/lib/menu/stock-alerts";
import type { KitchenItem, KitchenOrder } from "@/lib/pos/kitchen";
import type { OrderStatus, OrderType } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dapur",
};

export default function KitchenPage() {
  return (
    <Suspense fallback={<KitchenSkeleton />}>
      <KitchenContent />
    </Suspense>
  );
}

type KitchenItemRow = {
  id: string;
  product_name: string;
  category_name: string | null;
  item_type: string | null;
  variant_name: string | null;
  quantity: number;
  note: string | null;
  sort_order: number;
  order_item_modifiers:
    | { id: string; modifier_name: string; price: number }[]
    | null;
};

async function KitchenContent() {
  const session = await requirePermission(PERMISSIONS.kitchenView);
  const canUseOrders = session.permissions.includes(PERMISSIONS.ordersView);
  const canManageAvailability =
    session.permissions.includes(PERMISSIONS.productsAvailability) ||
    session.permissions.includes(PERMISSIONS.productsManage);
  const supabase = await createClient();

  const [{ data: ordersData }, { data: productsData }, stockAlerts] =
    await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, order_number, order_type, table_number, customer_name, notes, status, created_at, order_items(id, product_name, category_name, item_type, variant_name, quantity, note, sort_order, order_item_modifiers(id, modifier_name, price))",
      )
      .in("status", ["pending", "preparing", "ready"])
      .order("created_at", { ascending: true })
      .limit(60),
    supabase
      .from("products")
      .select("id, name, is_active, category:categories(name)")
      .order("name"),
    getMenuStockAlerts(supabase),
  ]);

  const orders: KitchenOrder[] = (ordersData ?? []).map((row) => {
    const itemRows = (
      (row.order_items as KitchenItemRow[] | null) ?? []
    ).slice().sort((a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0));

    const items: KitchenItem[] = itemRows.map((item) => ({
      id: item.id,
      productName: item.product_name,
      categoryName: item.category_name ?? null,
      itemType: item.item_type === "drink" ? "drink" : "food",
      variantName: item.variant_name ?? null,
      quantity: Number(item.quantity ?? 0),
      note: item.note ?? null,
      modifiers: (item.order_item_modifiers ?? []).map((modifier) => ({
        id: modifier.id,
        name: modifier.modifier_name,
        price: Number(modifier.price ?? 0),
      })),
    }));

    return {
      id: row.id as string,
      orderNumber: row.order_number as string,
      orderType: row.order_type as OrderType,
      tableNumber: (row.table_number as string | null) ?? null,
      customerName: (row.customer_name as string | null) ?? null,
      notes: (row.notes as string | null) ?? null,
      status: row.status as OrderStatus,
      createdAt: row.created_at as string,
      items,
    };
  });

  const stockIssues = stockIssueMap(stockAlerts);
  const availabilityProducts: AvailabilityProduct[] = (productsData ?? []).map(
    (row) => {
      const relation = row.category as
        | { name?: string }
        | { name?: string }[]
        | null;
      const category = Array.isArray(relation) ? relation[0] : relation;
      const productId = row.id as string;
      return {
        id: productId,
        name: row.name as string,
        categoryName: category?.name ?? null,
        isActive: Boolean(row.is_active),
        stockIssue: stockIssues.get(productId) ?? null,
      };
    },
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Layar dapur
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            Pesanan dari kasir tampil otomatis. Pisahkan makanan dan minuman,
            lalu perbarui status persiapan.
          </p>
        </div>
        {canUseOrders ? (
          <Link
            href="/pesanan"
            className="inline-flex h-11 items-center justify-center rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            Semua pesanan
          </Link>
        ) : null}
      </header>

      <StockAlertBanner
        alerts={stockAlerts}
        showAction={session.permissions.includes(PERMISSIONS.inventoryView)}
      />

      <KitchenBoard
        orders={orders}
        now={new Date().toISOString()}
        products={availabilityProducts}
        canManageAvailability={canManageAvailability}
      />
    </div>
  );
}

function KitchenSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-10 w-64 animate-pulse rounded-full bg-ios-fill-strong" />
      <div className="grid gap-4 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[280px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
    </div>
  );
}
