import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ReceiptText, Wallet } from "lucide-react";
import { StockAlertBanner } from "@/components/menu/stock-alert-banner";
import { CashierPinControls } from "@/components/pos/cashier-pin-controls";
import { OpenCashSessionForm } from "@/components/pos/open-cash-session-form";
import { PosClient } from "@/components/pos/pos-client";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/pos/order";
import { getStoreConfig } from "@/lib/settings/store";
import type { AvailabilityProduct } from "@/lib/menu/availability";
import { getMenuStockAlerts, stockIssueMap } from "@/lib/menu/stock-alerts";
import type {
  PosCategory,
  PosModifierGroup,
  PosProduct,
  PosVariant,
} from "@/lib/pos/types";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Kasir",
};

export default function KasirPage({ searchParams }: PageProps<"/kasir">) {
  return (
    <Suspense fallback={<KasirSkeleton />}>
      <KasirContent searchParams={searchParams} />
    </Suspense>
  );
}

async function KasirContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([
    requirePermission(PERMISSIONS.posUse),
    searchParams,
  ]);
  const supabase = await createClient();

  const [
    { data: cashSession },
    { data: categoriesData },
    { data: productsData },
    { data: variantsData },
    { data: groupsData },
    { data: modifiersData },
    { data: linksData },
    storeConfig,
    { data: hasPinData },
    stockAlerts,
  ] = await Promise.all([
    supabase
      .from("cash_sessions")
      .select("id, opened_by_name, opened_at, opening_cash")
      .eq("status", "open")
      .maybeSingle(),
    supabase
      .from("categories")
      .select("id, name")
      .eq("is_active", true)
      .order("sort_order")
      .order("name"),
    supabase
      .from("products")
      .select("id, name, base_price, category_id, is_active")
      .order("sort_order")
      .order("name"),
    supabase
      .from("product_variants")
      .select("id, product_id, name, price")
      .eq("is_active", true)
      .order("sort_order")
      .order("name"),
    supabase
      .from("modifier_groups")
      .select("id, name, is_required, min_select, max_select")
      .eq("is_active", true)
      .order("sort_order")
      .order("name"),
    supabase
      .from("modifiers")
      .select("id, group_id, name, price")
      .eq("is_active", true)
      .order("sort_order")
      .order("name"),
    supabase.from("product_modifier_groups").select("product_id, group_id"),
    getStoreConfig(supabase),
    supabase.rpc("has_cashier_pin"),
    getMenuStockAlerts(supabase),
  ]);

  const { settings: storeSettings, qris } = storeConfig;
  const hasPin = hasPinData === true;

  const categories: PosCategory[] = (categoriesData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
  }));
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );

  const groupsById = new Map<string, PosModifierGroup>();
  for (const row of groupsData ?? []) {
    groupsById.set(row.id as string, {
      id: row.id as string,
      name: row.name as string,
      isRequired: Boolean(row.is_required),
      minSelect: Number(row.min_select ?? 0),
      maxSelect: Number(row.max_select ?? 1),
      options: [],
    });
  }
  for (const row of modifiersData ?? []) {
    const group = groupsById.get(row.group_id as string);
    if (!group) continue;
    group.options.push({
      id: row.id as string,
      name: row.name as string,
      price: Number(row.price ?? 0),
    });
  }

  // Only keep groups that have at least one active option.
  const usableGroups = new Map<string, PosModifierGroup>();
  for (const [id, group] of groupsById) {
    if (group.options.length > 0) usableGroups.set(id, group);
  }

  const groupsByProduct = new Map<string, PosModifierGroup[]>();
  for (const row of linksData ?? []) {
    const group = usableGroups.get(row.group_id as string);
    if (!group) continue;
    const productId = row.product_id as string;
    const list = groupsByProduct.get(productId) ?? [];
    if (!list.some((item) => item.id === group.id)) list.push(group);
    groupsByProduct.set(productId, list);
  }

  const variantsByProduct = new Map<string, PosVariant[]>();
  for (const row of variantsData ?? []) {
    const productId = row.product_id as string;
    const list = variantsByProduct.get(productId) ?? [];
    list.push({
      id: row.id as string,
      name: row.name as string,
      price: Number(row.price ?? 0),
    });
    variantsByProduct.set(productId, list);
  }

  const stockIssues = stockIssueMap(stockAlerts);
  const availabilityProducts: AvailabilityProduct[] = [];
  const products: PosProduct[] = [];
  for (const row of productsData ?? []) {
    const productId = row.id as string;
    const name = row.name as string;
    const rawCategoryId = (row.category_id as string | null) ?? null;
    const categoryId =
      rawCategoryId && categoryNames.has(rawCategoryId) ? rawCategoryId : null;
    const categoryName = categoryId ? categoryNames.get(categoryId) ?? null : null;
    const isActive = Boolean(row.is_active);
    availabilityProducts.push({
      id: productId,
      name,
      categoryName,
      isActive,
      stockIssue: stockIssues.get(productId) ?? null,
    });
    if (!isActive) continue;
    products.push({
      id: productId,
      name,
      categoryId,
      categoryName,
      basePrice: Number(row.base_price ?? 0),
      variants: variantsByProduct.get(productId) ?? [],
      groups: groupsByProduct.get(productId) ?? [],
    });
  }

  const canManageAvailability =
    session.permissions.includes(PERMISSIONS.productsAvailability) ||
    session.permissions.includes(PERMISSIONS.productsManage);
  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Kasir
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            Pilih menu, atur keranjang, lalu proses pembayaran tunai, QRIS,
            split, atau bayar sebagian.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CashierPinControls hasPin={hasPin} />
          <Link
            href="/pesanan"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <ReceiptText className="h-4 w-4" />
            Pesanan
          </Link>
          <Link
            href="/kasir/sesi"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <Wallet className="h-4 w-4" />
            Sesi kas
          </Link>
        </div>
      </header>

      <Flash ok={ok} error={error} />

      <StockAlertBanner
        alerts={stockAlerts}
        showAction={session.permissions.includes(PERMISSIONS.inventoryView)}
      />

      {!hasPin ? (
        <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-[13px] text-ios-secondary">
          <span>
            Atur PIN 4–6 digit agar layar kasir bisa dikunci dan kasir bisa
            diganti cepat di tablet ini.
          </span>
          <Link
            href="/atur-pin"
            className="font-semibold text-ios-blue hover:underline"
          >
            Atur PIN
          </Link>
        </div>
      ) : null}

      {cashSession ? (
        <>
          <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-[13px] font-semibold text-[#14833b]">
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-[#22a854]" />
              Sesi kas terbuka · dibuka{" "}
              {formatDateTime(cashSession.opened_at as string)} oleh{" "}
              {(cashSession.opened_by_name as string) || "Kasir"}
            </span>
            <span>
              Kasir:{" "}
              {session.profile.full_name || session.profile.email || "Kasir"}
              {hasPin ? (
                <>
                  {" · "}
                  <Link
                    href="/atur-pin"
                    className="font-semibold text-ios-blue hover:underline"
                  >
                    Ubah PIN
                  </Link>
                </>
              ) : null}
            </span>
          </div>
          <PosClient
            products={products}
            availabilityProducts={availabilityProducts}
            stockAlerts={stockAlerts}
            categories={categories}
            charges={{
              taxRate: storeSettings.taxRate,
              serviceRate: storeSettings.serviceRate,
            }}
            canApproveDiscounts={session.permissions.includes(
              PERMISSIONS.discountsApprove,
            )}
            canManageAvailability={canManageAvailability}
            qrisImage={qris.payload ? null : qris.image}
            qrisPayload={qris.payload}
          />
        </>
      ) : (
        <div className="space-y-4">
          <OpenCashSessionForm />
          <p className="rounded-2xl bg-ios-fill px-4 py-3.5 text-[14px] text-ios-secondary">
            Kasir hanya bisa membuat pesanan setelah sesi kas dibuka. Lihat
            riwayat di halaman{" "}
            <Link href="/kasir/sesi" className="font-medium text-ios-blue hover:underline">
              Sesi kas
            </Link>
            .
          </p>
        </div>
      )}
    </div>
  );
}

function KasirSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-48 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-14 animate-pulse rounded-[26px] bg-white/45" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="h-[420px] animate-pulse rounded-[26px] bg-white/45" />
        <div className="h-[420px] animate-pulse rounded-[26px] bg-white/45" />
      </div>
    </div>
  );
}
