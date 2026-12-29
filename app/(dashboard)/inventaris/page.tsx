import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ClipboardCheck, ShoppingBasket, Trash2 } from "lucide-react";
import {
  deleteRecipeItem,
  updateInventoryItem,
  updateRecipeItem,
} from "@/app/actions/inventory";
import { AddRecipeItemForm } from "@/components/inventory/add-recipe-item-form";
import { CreateInventoryItemForm } from "@/components/inventory/create-inventory-item-form";
import { StockMovementForm } from "@/components/inventory/stock-movement-form";
import { StockAlertBanner } from "@/components/menu/stock-alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Input } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import {
  formatQuantity,
  isMovementType,
  MOVEMENT_BADGE,
  MOVEMENT_LABEL,
  STOCK_LEVEL_BADGE,
  STOCK_LEVEL_LABEL,
  stockLevel,
  type MovementType,
} from "@/lib/inventory/format";
import { getMenuStockAlerts, stockIssueMap } from "@/lib/menu/stock-alerts";
import { formatDateTime } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Inventaris",
};

export default function InventoryPage({
  searchParams,
}: PageProps<"/inventaris">) {
  return (
    <Suspense fallback={<InventorySkeleton />}>
      <InventoryContent searchParams={searchParams} />
    </Suspense>
  );
}

type InventoryItem = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  minStock: number;
  unitCost: number;
  isActive: boolean;
};

type RecipeRow = {
  id: string;
  productId: string;
  inventoryItemId: string;
  quantity: number;
};

type MovementRow = {
  id: string;
  itemName: string;
  itemUnit: string;
  type: MovementType;
  quantity: number;
  stockAfter: number;
  note: string | null;
  referenceLabel: string | null;
  createdByName: string;
  createdAt: string;
};

type ProductRecipe = {
  id: string;
  name: string;
  isActive: boolean;
  recipe: RecipeRow[];
};

async function InventoryContent({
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

  const [
    { data: itemsData },
    { data: recipeData },
    { data: movementData },
    { data: productData },
    stockAlerts,
  ] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("id, name, unit, stock, min_stock, unit_cost, is_active")
      .order("name"),
    supabase
      .from("product_recipe_items")
      .select("id, product_id, inventory_item_id, quantity")
      .order("created_at"),
    supabase
      .from("stock_movements")
      .select(
        "id, inventory_item_id, movement_type, quantity, stock_after, note, reference_label, created_by_name, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(60),
    supabase.from("products").select("id, name, is_active").order("name"),
    getMenuStockAlerts(supabase),
  ]);

  const items: InventoryItem[] = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    unit: row.unit as string,
    stock: Number(row.stock ?? 0),
    minStock: Number(row.min_stock ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
    isActive: Boolean(row.is_active),
  }));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const recipes: RecipeRow[] = (recipeData ?? []).map((row) => ({
    id: row.id as string,
    productId: row.product_id as string,
    inventoryItemId: row.inventory_item_id as string,
    quantity: Number(row.quantity ?? 0),
  }));

  const recipesByProduct = new Map<string, RecipeRow[]>();
  for (const row of recipes) {
    const list = recipesByProduct.get(row.productId) ?? [];
    list.push(row);
    recipesByProduct.set(row.productId, list);
  }

  const products: ProductRecipe[] = (productData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    isActive: Boolean(row.is_active),
    recipe: recipesByProduct.get(row.id as string) ?? [],
  }));

  const movements: MovementRow[] = (movementData ?? []).map((row) => {
    const item = itemById.get(row.inventory_item_id as string);
    const rawType = row.movement_type as string;
    return {
      id: row.id as string,
      itemName: item?.name ?? "Bahan",
      itemUnit: item?.unit ?? "",
      type: isMovementType(rawType) ? rawType : "adjustment",
      quantity: Number(row.quantity ?? 0),
      stockAfter: Number(row.stock_after ?? 0),
      note: (row.note as string | null) ?? null,
      referenceLabel: (row.reference_label as string | null) ?? null,
      createdByName: (row.created_by_name as string) || "Pengguna",
      createdAt: row.created_at as string,
    };
  });

  const stockIssues = stockIssueMap(stockAlerts);
  const activeItems = items.filter((item) => item.isActive);
  const lowCount = activeItems.filter(
    (item) => stockLevel(item.stock, item.minStock) === "low",
  ).length;
  const outCount = activeItems.filter(
    (item) => stockLevel(item.stock, item.minStock) === "out",
  ).length;
  const cutoff = new Date().getTime() - 48 * 60 * 60 * 1000;
  const recentMovementCount = movements.filter(
    (movement) => new Date(movement.createdAt).getTime() >= cutoff,
  ).length;

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Inventaris
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            {canManage
              ? "Kelola bahan baku, resep produk, HPP, dan pergerakan stok."
              : "Lihat bahan baku, resep produk, HPP, dan pergerakan stok."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/inventaris/belanja"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <ShoppingBasket className="h-4 w-4" />
            Belanja stok
          </Link>
          <Link
            href="/inventaris/opname"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <ClipboardCheck className="h-4 w-4" />
            Stok opname
          </Link>
          <Link
            href="/inventaris/terbuang"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <Trash2 className="h-4 w-4" />
            Bahan terbuang
          </Link>
        </div>
      </header>

      <Flash ok={ok} error={error} />

      <StockAlertBanner alerts={stockAlerts} />

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Bahan aktif"
          value={String(activeItems.length)}
          note="Bahan baku yang bisa dipakai"
        />
        <StatTile
          label="Stok menipis"
          value={String(lowCount)}
          note="Stok di bawah atau sama dengan minimum"
        />
        <StatTile
          label="Stok habis"
          value={String(outCount)}
          note="Stok nol atau kurang"
        />
        <StatTile
          label="Riwayat 48 jam"
          value={String(recentMovementCount)}
          note="Pergerakan stok dalam 48 jam"
        />
      </section>

      {canManage ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <CreateInventoryItemForm />
          <StockMovementForm
            items={activeItems.map((item) => ({
              id: item.id,
              name: item.name,
              unit: item.unit,
              stock: item.stock,
            }))}
          />
        </div>
      ) : null}

      <Card className="p-0">
        <div className="px-5 pt-5 pb-3">
          <CardTitle>Bahan baku</CardTitle>
          <CardDescription>
            {items.length} bahan terdaftar. Stok berkurang otomatis saat pesanan
            dibuat sesuai resep.
          </CardDescription>
        </div>
        <ul className="grid gap-x-6 px-5 pb-2 sm:grid-cols-2">
          {items.map((item) => {
            const level = stockLevel(item.stock, item.minStock);
            const rowContent = (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-[15px] font-semibold">{item.name}</p>
                    {item.isActive ? (
                      <Badge className={STOCK_LEVEL_BADGE[level]}>
                        {level === "ok" ? "Aktif" : STOCK_LEVEL_LABEL[level]}
                      </Badge>
                    ) : (
                      <Badge>Nonaktif</Badge>
                    )}
                    <Badge>{item.unit}</Badge>
                  </div>
                  <p className="mt-1 text-[12px] text-ios-secondary">
                    stok{" "}
                    <span className="font-semibold text-ios-label">
                      {formatQuantity(item.stock)} {item.unit}
                    </span>{" "}
                    · min {formatQuantity(item.minStock)} {item.unit}
                    {" · "}
                    {item.unitCost > 0
                      ? `HPP Rp ${item.unitCost.toLocaleString("id-ID")}/${item.unit}`
                      : "HPP belum diisi"}
                  </p>
                </div>
                {canManage ? (
                  <span className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border border-white/85 bg-white/55 px-3.5 text-[12px] font-semibold text-ios-label shadow-[0_6px_14px_-10px_rgba(60,80,150,0.45)] transition hover:bg-white/80">
                    Ubah bahan
                  </span>
                ) : null}
              </div>
            );

            if (!canManage) {
              return (
                <li key={item.id} className="border-t border-white/55 py-3.5">
                  {rowContent}
                </li>
              );
            }

            return (
              <li key={item.id} className="border-t border-white/55 py-3.5">
                <details>
                  <summary className="list-none cursor-pointer">
                    {rowContent}
                  </summary>
                  <form
                    action={updateInventoryItem}
                    className="mt-3 grid gap-2 sm:grid-cols-[1fr_80px_80px_110px_auto]"
                  >
                    <input type="hidden" name="id" value={item.id} />
                    <Input
                      name="name"
                      defaultValue={item.name}
                      aria-label={`Nama ${item.name}`}
                      maxLength={80}
                      required
                      className="h-9 text-[13px]"
                    />
                    <Input
                      name="unit"
                      defaultValue={item.unit}
                      aria-label={`Satuan ${item.name}`}
                      maxLength={20}
                      required
                      className="h-9 text-[13px]"
                    />
                    <Input
                      name="minStock"
                      defaultValue={String(item.minStock)}
                      aria-label={`Stok minimum ${item.name}`}
                      inputMode="decimal"
                      required
                      className="h-9 text-[13px]"
                    />
                    <Input
                      name="unitCost"
                      defaultValue={String(item.unitCost)}
                      aria-label={`Harga per satuan ${item.name}`}
                      inputMode="numeric"
                      required
                      className="h-9 text-[13px]"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      className="rounded-full px-3.5"
                    >
                      Simpan
                    </Button>
                  </form>
                </details>
              </li>
            );
          })}
          {items.length === 0 ? (
            <li className="border-t border-white/55 py-8 text-center text-[14px] text-ios-secondary sm:col-span-2">
              Belum ada bahan baku. Tambah bahan pertama untuk mulai.
            </li>
          ) : null}
        </ul>
      </Card>

      <Card className="p-0" id="resep">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Resep produk</CardTitle>
          <CardDescription>
            Jumlah bahan yang dipakai untuk satu porsi setiap produk. Stok
            dipotong otomatis saat pesanan dibuat.
          </CardDescription>
        </div>
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
          {products.map((product) => {
            const productStockIssue = stockIssues.get(product.id);
            return (
            <div
              key={product.id}
              className="min-w-0 space-y-3 rounded-[20px] border border-white/65 bg-white/25 p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[15px] font-semibold">{product.name}</p>
                {!product.isActive ? <Badge>Nonaktif</Badge> : null}
                {productStockIssue ? (
                  <Badge className="bg-ios-red/10 text-ios-red">
                    Bahan habis
                  </Badge>
                ) : null}
                <span className="text-[12px] text-ios-secondary">
                  {product.recipe.length} bahan
                </span>
              </div>

              {productStockIssue ? (
                <p className="text-[12px] leading-relaxed font-medium text-ios-red">
                  Bahan habis: {productStockIssue}. Menu ini otomatis tidak
                  tersedia di kasir sampai stok diisi.
                </p>
              ) : null}

              {product.recipe.length === 0 ? (
                <p className="text-[13px] text-ios-secondary">
                  Belum ada bahan resep.
                </p>
              ) : (
                <ul className="space-y-2">
                  {product.recipe.map((row) => {
                    const item = itemById.get(row.inventoryItemId);
                    const itemName = item?.name ?? "Bahan";
                    const unit = item?.unit ?? "";
                    return (
                      <li
                        key={row.id}
                        className="flex min-w-0 flex-col gap-2 md:flex-row md:items-center"
                      >
                        {canManage ? (
                          <>
                            <form
                              action={updateRecipeItem}
                              className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 md:flex-nowrap"
                            >
                              <input type="hidden" name="id" value={row.id} />
                              <span className="flex h-9 w-full min-w-0 items-center truncate rounded-xl border border-white/80 bg-white/55 px-2.5 text-[13px] font-medium md:w-auto md:flex-1">
                                {itemName}
                              </span>
                              <Input
                                name="quantity"
                                defaultValue={String(row.quantity)}
                                aria-label={`Jumlah ${itemName} untuk ${product.name}`}
                                inputMode="decimal"
                                required
                                className="h-9 w-16 px-2 text-[13px]"
                              />
                              <span className="w-8 shrink-0 truncate text-[12px] text-ios-secondary">
                                {unit}
                              </span>
                              <Button
                                type="submit"
                                variant="secondary"
                                size="sm"
                                className="h-8 shrink-0 rounded-full px-2.5 text-[12px]"
                              >
                                Simpan
                              </Button>
                            </form>
                            <form
                              action={deleteRecipeItem}
                              className="shrink-0 self-end md:self-auto"
                            >
                              <input type="hidden" name="id" value={row.id} />
                              <ConfirmButton
                                type="submit"
                                variant="danger"
                                size="sm"
                                className="h-8 rounded-full px-2.5 text-[12px]"
                                confirm={`Hapus ${itemName} dari resep ${product.name}?`}
                              >
                                Hapus
                              </ConfirmButton>
                            </form>
                          </>
                        ) : (
                          <span className="flex-1 text-[13px]">
                            {itemName} · {formatQuantity(row.quantity)} {unit}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {canManage ? (
                <AddRecipeItemForm
                  productId={product.id}
                  items={activeItems.map((item) => ({
                    id: item.id,
                    name: item.name,
                    unit: item.unit,
                  }))}
                />
              ) : null}
            </div>
            );
          })}
          {products.length === 0 ? (
            <div className="py-8 text-center text-[14px] text-ios-secondary sm:col-span-2">
              Belum ada produk. Tambah produk di halaman Menu.
            </div>
          ) : null}
        </div>
      </Card>

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Riwayat pergerakan stok</CardTitle>
          <CardDescription>
            {movements.length} pergerakan terbaru, termasuk pemakaian otomatis
            dari pesanan.
          </CardDescription>
        </div>
        <ul className="divide-y divide-white/55 border-t border-white/55">
          {movements.map((movement) => (
            <li
              key={movement.id}
              className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={MOVEMENT_BADGE[movement.type]}>
                    {MOVEMENT_LABEL[movement.type]}
                  </Badge>
                  <span className="text-[14px] font-semibold">
                    {movement.itemName}
                  </span>
                  {movement.referenceLabel ? (
                    <Badge>{movement.referenceLabel}</Badge>
                  ) : null}
                </div>
                <p className="mt-1 text-[13px] text-ios-secondary">
                  {movement.note ? `${movement.note} · ` : ""}
                  {movement.createdByName} · {formatDateTime(movement.createdAt)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p
                  className={cn(
                    "text-[14px] font-semibold",
                    movement.quantity > 0 ? "text-[#1f8f3f]" : "text-ios-red",
                  )}
                >
                  {movement.quantity > 0 ? "+" : ""}
                  {formatQuantity(movement.quantity)} {movement.itemUnit}
                </p>
                <p className="text-[12px] text-ios-secondary">
                  Stok {formatQuantity(movement.stockAfter)} {movement.itemUnit}
                </p>
              </div>
            </li>
          ))}
          {movements.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              Belum ada pergerakan stok.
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

function InventorySkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="h-[122px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45" />
        <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45" />
      </div>
      <div className="h-[320px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
