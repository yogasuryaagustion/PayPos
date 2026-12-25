import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck, ShoppingBasket } from "lucide-react";
import { PurchaseForm } from "@/components/inventory/purchase-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatQuantity, stockLevel } from "@/lib/inventory/format";
import { formatRupiah } from "@/lib/menu/format";
import { formatDateTime } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Belanja stok",
};

export default function PurchasePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<PurchaseSkeleton />}>
      <PurchaseContent searchParams={searchParams} />
    </Suspense>
  );
}

async function PurchaseContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([
    requirePermission(PERMISSIONS.inventoryView),
    searchParams,
  ]);
  const canManage = session.permissions.includes(PERMISSIONS.inventoryManage);
  const supabase = await createClient();

  const [{ data: itemsData }, { data: movementsData }] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("id, name, unit, stock, min_stock, unit_cost, is_active")
      .order("name"),
    supabase
      .from("stock_movements")
      .select(
        "id, inventory_item_id, movement_type, quantity, stock_after, note, created_by_name, created_at",
      )
      .eq("reference_type", "purchase")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const items = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    unit: row.unit as string,
    stock: Number(row.stock ?? 0),
    minStock: Number(row.min_stock ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
    isActive: Boolean(row.is_active),
  }));
  const activeItems = items.filter((item) => item.isActive);
  const itemById = new Map(items.map((item) => [item.id, item]));

  // Suggested shopping list for items at or below the minimum stock.
  const shoppingList = activeItems
    .filter((item) => stockLevel(item.stock, item.minStock) !== "ok")
    .map((item) => {
      const target = Math.max(item.minStock * 2, item.minStock + 1);
      const suggested = Math.max(item.minStock, Math.ceil((target - item.stock) * 1000) / 1000);
      return {
        ...item,
        suggested,
        estimatedCost: Math.round(suggested * item.unitCost),
      };
    })
    .sort((a, b) => a.stock / Math.max(a.minStock, 1) - b.stock / Math.max(b.minStock, 1));
  const estimatedTotal = shoppingList.reduce(
    (sum, item) => sum + item.estimatedCost,
    0,
  );

  const purchases = (movementsData ?? []).map((row) => {
    const item = itemById.get(row.inventory_item_id as string);
    return {
      id: row.id as string,
      itemName: item?.name ?? "Bahan",
      unit: item?.unit ?? "",
      quantity: Number(row.quantity ?? 0),
      stockAfter: Number(row.stock_after ?? 0),
      note: (row.note as string | null) ?? null,
      createdByName: (row.created_by_name as string) || "Pengguna",
      createdAt: row.created_at as string,
    };
  });

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/inventaris"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke inventaris
        </Link>
        <Link
          href="/inventaris/opname"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ClipboardCheck className="h-4 w-4" />
          Stok opname
        </Link>
      </div>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Belanja stok
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Daftar belanja dari bahan yang menipis, lalu catat pembelian untuk
          menambah stok dan memperbarui HPP.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      {canManage ? (
        <PurchaseForm items={activeItems} />
      ) : (
        <p className="rounded-2xl bg-ios-fill px-4 py-3.5 text-[14px] text-ios-secondary">
          Hanya pengguna dengan izin kelola inventaris yang dapat mencatat
          pembelian stok.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>Daftar belanja yang disarankan</CardTitle>
              <CardDescription>
                Bahan dengan stok habis atau menipis. Saran jumlah dihitung
                sampai dua kali stok minimum.
              </CardDescription>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
              <ShoppingBasket className="h-[18px] w-[18px]" />
            </span>
          </div>

          <ul className="mt-4 divide-y divide-white/55">
            {shoppingList.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-[14px] font-semibold">{item.name}</p>
                    <Badge
                      className={
                        item.stock <= 0
                          ? "bg-ios-red/10 text-ios-red"
                          : "bg-ios-orange/15 text-[#b25e00]"
                      }
                    >
                      {item.stock <= 0 ? "Habis" : "Menipis"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[12px] text-ios-secondary">
                    Stok {formatQuantity(item.stock)} {item.unit} · minimum{" "}
                    {formatQuantity(item.minStock)} {item.unit}
                    {item.unitCost > 0
                      ? ` · HPP ${formatRupiah(item.unitCost)}/${item.unit}`
                      : " · HPP belum diisi"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[14px] font-semibold">
                    Beli {formatQuantity(item.suggested)} {item.unit}
                  </p>
                  <p className="text-[12px] text-ios-secondary">
                    {item.unitCost > 0
                      ? `± ${formatRupiah(item.estimatedCost)}`
                      : "Harga belum diisi"}
                  </p>
                </div>
              </li>
            ))}
            {shoppingList.length === 0 ? (
              <li className="py-8 text-center text-[14px] text-ios-secondary">
                Semua bahan aktif masih aman. Tidak ada yang perlu dibeli.
              </li>
            ) : null}
          </ul>

          {shoppingList.length > 0 ? (
            <p className="mt-4 border-t border-white/55 pt-3 text-[13px] text-ios-secondary">
              Estimasi total belanja:{" "}
              <span className="font-semibold text-ios-label">
                {formatRupiah(estimatedTotal)}
              </span>
              . Estimasi memakai HPP terakhir; harga aktual diisi saat
              pembelian dicatat.
            </p>
          ) : null}
        </Card>

        <Card className="p-0 lg:col-span-2">
          <div className="px-5 pt-5 pb-4">
            <CardTitle>Riwayat pembelian</CardTitle>
            <CardDescription>
              {purchases.length} pembelian terakhir yang dicatat.
            </CardDescription>
          </div>
          <ul className="divide-y divide-white/55 border-t border-white/55">
            {purchases.map((purchase) => (
              <li key={purchase.id} className="px-5 py-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold">
                      {purchase.itemName}
                    </p>
                    <p className="mt-0.5 text-[12px] text-ios-secondary">
                      {purchase.note ?? "Pembelian bahan"} ·{" "}
                      {purchase.createdByName} ·{" "}
                      {formatDateTime(purchase.createdAt)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[14px] font-semibold text-[#1f8f3f]">
                      +{formatQuantity(purchase.quantity)} {purchase.unit}
                    </p>
                    <p className="text-[12px] text-ios-secondary">
                      Stok {formatQuantity(purchase.stockAfter)} {purchase.unit}
                    </p>
                  </div>
                </div>
              </li>
            ))}
            {purchases.length === 0 ? (
              <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
                Belum ada pembelian yang dicatat.
              </li>
            ) : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function PurchaseSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-44 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[340px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="h-[280px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
