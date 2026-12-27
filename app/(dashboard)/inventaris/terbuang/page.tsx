import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardCheck, ShoppingBasket, Trash2 } from "lucide-react";
import { WasteForm, type WasteItemOption } from "@/components/inventory/waste-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { cn } from "@/lib/cn";
import { formatQuantity } from "@/lib/inventory/format";
import {
  isWasteReason,
  WASTE_REASON_BADGE,
  WASTE_REASON_LABEL,
  type WasteReason,
} from "@/lib/inventory/waste";
import { formatRupiah } from "@/lib/menu/format";
import { formatDateTime } from "@/lib/pos/order";
import {
  addDays,
  formatDateLabel,
  jakartaToday,
} from "@/lib/reports/date";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Bahan terbuang",
};

export default function WastePage() {
  return (
    <Suspense fallback={<WasteSkeleton />}>
      <WasteContent />
    </Suspense>
  );
}

type InventoryItemRow = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  unitCost: number;
  isActive: boolean;
};

type WasteRow = {
  id: string;
  itemName: string;
  unit: string;
  quantity: number;
  reason: WasteReason;
  note: string | null;
  totalCost: number;
  stockAfter: number;
  createdByName: string;
  createdAt: string;
};

async function WasteContent() {
  const session = await requirePermission(PERMISSIONS.inventoryView);
  const canManage = session.permissions.includes(PERMISSIONS.inventoryManage);
  const supabase = await createClient();

  const today = jakartaToday();
  const start = addDays(today, -29);
  const startIso = `${start}T00:00:00+07:00`;

  const [
    { data: itemsData },
    { data: wasteData },
    { data: statsData },
  ] = await Promise.all([
    supabase
      .from("inventory_items")
      .select("id, name, unit, stock, unit_cost, is_active")
      .order("name"),
    supabase
      .from("inventory_waste")
      .select(
        "id, inventory_item_id, quantity, reason, note, total_cost, stock_after, created_by_name, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(40),
    supabase
      .from("inventory_waste")
      .select("inventory_item_id, total_cost")
      .gte("created_at", startIso)
      .limit(1000),
  ]);

  const items: InventoryItemRow[] = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    unit: row.unit as string,
    stock: Number(row.stock ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
    isActive: Boolean(row.is_active),
  }));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const selectableItems: WasteItemOption[] = items
    .filter((item) => item.isActive && item.stock > 0)
    .map((item) => ({
      id: item.id,
      name: item.name,
      unit: item.unit,
      stock: item.stock,
      unitCost: item.unitCost,
    }));

  const wasteRows: WasteRow[] = (wasteData ?? []).map((row) => {
    const item = itemById.get(row.inventory_item_id as string);
    const reason = isWasteReason(row.reason) ? row.reason : "other";
    return {
      id: row.id as string,
      itemName: item?.name ?? "Bahan",
      unit: item?.unit ?? "",
      quantity: Number(row.quantity ?? 0),
      reason,
      note: (row.note as string | null) ?? null,
      totalCost: Number(row.total_cost ?? 0),
      stockAfter: Number(row.stock_after ?? 0),
      createdByName: (row.created_by_name as string) || "Pengguna",
      createdAt: row.created_at as string,
    };
  });

  const stats = statsData ?? [];
  const totalCost30 = stats.reduce(
    (sum, row) => sum + Number(row.total_cost ?? 0),
    0,
  );
  const affectedItems30 = new Set(
    stats.map((row) => row.inventory_item_id as string),
  ).size;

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
          href="/inventaris/belanja"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ShoppingBasket className="h-4 w-4" />
          Belanja stok
        </Link>
        <Link
          href="/inventaris/opname"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ClipboardCheck className="h-4 w-4" />
          Stok opname
        </Link>
        <Link
          href="/laporan"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <Trash2 className="h-4 w-4" />
          Laporan food cost
        </Link>
      </div>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Bahan terbuang
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Catat bahan yang rusak, kedaluwarsa, tumpah, atau kelebihan porsi.
          Stok berkurang otomatis dan nilainya masuk laporan food cost aktual.
        </p>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Catatan 30 hari
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {stats.length}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            Sejak {formatDateLabel(start)}
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Nilai terbuang 30 hari
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {formatRupiah(totalCost30)}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            Memakai HPP saat dicatat
          </p>
        </div>
        <div className="ios-card p-5">
          <p className="text-[13px] font-medium text-ios-secondary">
            Bahan terdampak
          </p>
          <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
            {affectedItems30}
          </p>
          <p className="mt-1.5 text-[12px] text-ios-gray">
            Bahan berbeda dalam 30 hari
          </p>
        </div>
      </section>

      {canManage ? (
        <WasteForm items={selectableItems} />
      ) : (
        <p className="rounded-2xl bg-ios-fill px-4 py-3.5 text-[14px] text-ios-secondary">
          Hanya pengguna dengan izin kelola inventaris yang dapat mencatat bahan
          terbuang.
        </p>
      )}

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Riwayat bahan terbuang</CardTitle>
          <CardDescription>
            {wasteRows.length > 0
              ? `${wasteRows.length} catatan terakhir. Rekap per periode dan food cost aktual ada di Laporan.`
              : "Belum ada bahan terbuang yang dicatat."}
          </CardDescription>
        </div>
        <ul className="divide-y divide-white/55 border-t border-white/55">
          {wasteRows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-start justify-between gap-3 px-5 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge className={WASTE_REASON_BADGE[row.reason]}>
                    {WASTE_REASON_LABEL[row.reason]}
                  </Badge>
                  <span className="text-[14px] font-semibold">
                    {row.itemName}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-ios-secondary">
                  {row.note ? `${row.note} · ` : ""}
                  {row.createdByName} · {formatDateTime(row.createdAt)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[14px] font-semibold text-ios-red">
                  -{formatQuantity(row.quantity)} {row.unit}
                </p>
                <p
                  className={cn(
                    "text-[12px] font-medium",
                    row.totalCost > 0
                      ? "text-ios-label"
                      : "text-ios-secondary",
                  )}
                >
                  Nilai {formatRupiah(row.totalCost)}
                </p>
                <p className="text-[12px] text-ios-secondary">
                  Stok {formatQuantity(row.stockAfter)} {row.unit}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function WasteSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-44 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((index) => (
          <div
            key={index}
            className="h-[122px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="h-[320px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
