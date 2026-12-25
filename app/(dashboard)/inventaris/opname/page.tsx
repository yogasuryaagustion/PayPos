import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ShoppingBasket } from "lucide-react";
import { OpnameForm } from "@/components/inventory/opname-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatQuantity } from "@/lib/inventory/format";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Stok opname",
};

export default function OpnamePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<OpnameSkeleton />}>
      <OpnameContent searchParams={searchParams} />
    </Suspense>
  );
}

async function OpnameContent({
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
      .select("id, name, unit, stock, unit_cost, is_active")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("stock_movements")
      .select(
        "id, inventory_item_id, movement_type, quantity, stock_after, note, created_by_name, created_at",
      )
      .eq("reference_type", "opname")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const items = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    unit: row.unit as string,
    stock: Number(row.stock ?? 0),
    unitCost: Number(row.unit_cost ?? 0),
  }));
  const itemById = new Map(items.map((item) => [item.id, item]));

  const movements = (movementsData ?? []).map((row) => {
    const item = itemById.get(row.inventory_item_id as string);
    return {
      id: row.id as string,
      itemName: item?.name ?? "Bahan",
      unit: item?.unit ?? "",
      delta: Number(row.quantity ?? 0),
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
          href="/inventaris/belanja"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ShoppingBasket className="h-4 w-4" />
          Belanja stok
        </Link>
      </div>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Stok opname
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Bandingkan stok sistem dengan hasil hitung fisik. Selisih dicatat
          sebagai penyesuaian stok dan masuk jejak audit.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      {canManage ? (
        <OpnameForm items={items} />
      ) : (
        <p className="rounded-2xl bg-ios-fill px-4 py-3.5 text-[14px] text-ios-secondary">
          Hanya pengguna dengan izin kelola inventaris yang dapat menyimpan
          stok opname.
        </p>
      )}

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Riwayat penyesuaian opname</CardTitle>
          <CardDescription>
            {movements.length} penyesuaian terakhir dari stok opname.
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
                  <Badge className="bg-ios-orange/15 text-[#b25e00]">
                    Penyesuaian
                  </Badge>
                  <span className="text-[14px] font-semibold">
                    {movement.itemName}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-ios-secondary">
                  {movement.note ?? "Stok opname"} · {movement.createdByName} ·{" "}
                  {formatDateTime(movement.createdAt)}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p
                  className={cn(
                    "text-[14px] font-semibold",
                    movement.delta > 0 ? "text-[#1f8f3f]" : "text-ios-red",
                  )}
                >
                  {movement.delta > 0 ? "+" : ""}
                  {formatQuantity(movement.delta)} {movement.unit}
                </p>
                <p className="text-[12px] text-ios-secondary">
                  Stok {formatQuantity(movement.stockAfter)} {movement.unit}
                </p>
              </div>
            </li>
          ))}
          {movements.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              Belum ada penyesuaian dari stok opname.
            </li>
          ) : null}
        </ul>
      </Card>
    </div>
  );
}

function OpnameSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-44 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[380px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="h-[260px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
