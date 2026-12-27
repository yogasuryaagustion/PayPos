import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import {
  Check,
  CircleAlert,
  ShieldCheck,
  ShoppingCart,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { ShareSummary } from "@/components/dashboard/share-summary";
import { StockAlertBanner } from "@/components/menu/stock-alert-banner";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PERMISSIONS, ROLE_BADGE, roleLabel } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session";
import {
  formatQuantity,
  STOCK_LEVEL_BADGE,
  STOCK_LEVEL_LABEL,
  stockLevel,
} from "@/lib/inventory/format";
import { formatRupiah } from "@/lib/menu/format";
import { getMenuStockAlerts } from "@/lib/menu/stock-alerts";
import { formatDateLabel, jakartaToday } from "@/lib/reports/date";
import { getStoreSettings } from "@/lib/settings/store";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Dasbor",
};

export default function DashboardPage({
  searchParams,
}: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

const ROADMAP: { phase: string; title: string; detail: string }[] = [
  {
    phase: "Fase 1",
    title: "Fondasi proyek",
    detail: "Next.js, Supabase, desain Cupertino, autentikasi, peran, dan database dasar.",
  },
  {
    phase: "Fase 2",
    title: "Manajemen menu",
    detail: "Produk, kategori, variasi, modifier, dan harga.",
  },
  {
    phase: "Fase 3",
    title: "Sistem kasir",
    detail: "Halaman kasir, keranjang, dine-in/takeaway, pesanan, sesi kas, struk.",
  },
  {
    phase: "Fase 4",
    title: "Layar dapur",
    detail: "Pesanan realtime, status persiapan, dan pemisahan makanan/minuman.",
  },
  {
    phase: "Fase 5",
    title: "Inventaris & pembayaran",
    detail: "Stok bahan baku, resep, pergerakan stok, dan QRIS.",
  },
  {
    phase: "Fase 6",
    title: "Analitik & produksi",
    detail: "Laporan penjualan, laporan keuangan, keamanan, performa, dan deploy.",
  },
];

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([requireSession(), searchParams]);
  const supabase = await createClient();

  const todayKey = jakartaToday();
  const todayStart = `${todayKey}T00:00:00+07:00`;
  const canViewInventory = session.permissions.includes(
    PERMISSIONS.inventoryView,
  );

  const [
    { count: userCount },
    { count: roleCount },
    { data: permissionRows },
    { data: todayOrders },
    { data: lowStockData },
    stockAlerts,
    storeSettings,
  ] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("roles").select("id", { count: "exact", head: true }),
    supabase.from("permissions").select("id, name"),
    supabase
      .from("orders")
      .select("id, total, discount_amount, amount_paid, status, payment_method")
      .gte("created_at", todayStart),
    canViewInventory
      ? supabase
          .from("inventory_items")
          .select("id, name, unit, stock, min_stock, is_active")
          .eq("is_active", true)
          .order("name")
      : Promise.resolve({ data: [] }),
    getMenuStockAlerts(supabase),
    getStoreSettings(supabase),
  ]);

  const validTodayOrders = (todayOrders ?? []).filter(
    (order) => order.status !== "cancelled" && order.status !== "refunded",
  );
  const salesToday = validTodayOrders.reduce(
    (sum, order) => sum + Number(order.total ?? 0),
    0,
  );
  const ordersToday = validTodayOrders.length;
  const discountToday = validTodayOrders.reduce(
    (sum, order) => sum + Number(order.discount_amount ?? 0),
    0,
  );
  const receivableToday = validTodayOrders.reduce(
    (sum, order) =>
      sum +
      Math.max(0, Number(order.total ?? 0) - Number(order.amount_paid ?? order.total ?? 0)),
    0,
  );
  const averageToday = ordersToday > 0 ? Math.round(salesToday / ordersToday) : 0;

  // Payments today for cash / QRIS breakdown (including split payments).
  const todayOrderIds = validTodayOrders
    .map((order) => order.id as string)
    .filter((id) => Boolean(id));
  const paymentChunks: string[][] = [];
  for (let i = 0; i < todayOrderIds.length; i += 100) {
    paymentChunks.push(todayOrderIds.slice(i, i + 100));
  }
  const todayPaymentResults = await Promise.all(
    paymentChunks.map((chunk) =>
      supabase
        .from("order_payments")
        .select("order_id, amount, payment_method")
        .in("order_id", chunk),
    ),
  );
  const todayPaymentMap = new Map<string, { cash: number; qris: number }>();
  for (const result of todayPaymentResults) {
    for (const row of result.data ?? []) {
      const orderId = row.order_id as string;
      const entry = todayPaymentMap.get(orderId) ?? { cash: 0, qris: 0 };
      const amount = Number(row.amount ?? 0);
      if (row.payment_method === "qris") entry.qris += amount;
      else entry.cash += amount;
      todayPaymentMap.set(orderId, entry);
    }
  }
  let cashToday = 0;
  let qrisToday = 0;
  for (const order of validTodayOrders) {
    const id = order.id as string;
    const payment = todayPaymentMap.get(id);
    if (payment) {
      cashToday += payment.cash;
      qrisToday += payment.qris;
    } else {
      const paid = Math.min(
        Number(order.amount_paid ?? order.total ?? 0),
        Number(order.total ?? 0),
      );
      if (order.payment_method === "qris") qrisToday += paid;
      else cashToday += paid;
    }
  }

  const lowStockItems = (lowStockData ?? [])
    .map((row) => {
      const stock = Number(row.stock ?? 0);
      const minStock = Number(row.min_stock ?? 0);
      return {
        id: row.id as string,
        name: row.name as string,
        unit: row.unit as string,
        stock,
        minStock,
        level: stockLevel(stock, minStock),
      };
    })
    .filter((item) => item.level !== "ok")
    .sort((a, b) => a.stock - b.stock);

  const summaryText = [
    `Ringkasan ${storeSettings.storeName} — ${formatDateLabel(todayKey)}`,
    `Penjualan bersih: ${formatRupiah(salesToday)}`,
    `Jumlah pesanan: ${ordersToday}`,
    `Rata-rata per pesanan: ${formatRupiah(averageToday)}`,
    `Tunai: ${formatRupiah(cashToday)}`,
    `QRIS: ${formatRupiah(qrisToday)}`,
    `Diskon: ${formatRupiah(discountToday)}`,
    `Piutang / sisa bayar: ${formatRupiah(receivableToday)}`,
  ].join("\n");

  const permissionNames = new Map(
    (permissionRows ?? []).map((row) => [row.id as string, row.name as string]),
  );

  const firstName = (session.profile.full_name || "Pengguna").split(" ")[0];
  const denied = params.denied === "1";
  const doneCount = ROADMAP.filter((_, index) => index <= 5).length;

  return (
    <div className="space-y-6">
      {denied ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-ios-orange/25 bg-ios-orange/10 px-4 py-3.5 text-[14px] font-medium text-[#8a4a00] backdrop-blur-sm"
        >
          <CircleAlert className="mt-0.5 h-[18px] w-[18px] shrink-0" />
          <span>
            Anda tidak punya akses ke halaman tersebut. Hubungi administrator
            bila perlu akses tambahan.
          </span>
        </div>
      ) : null}

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Selamat datang, {firstName}
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            Ini ringkasan toko Anda hari ini.
          </p>
        </div>
        {session.permissions.includes(PERMISSIONS.usersManage) ? (
          <Link
            href="/pengguna"
            className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <Users className="h-4 w-4" />
            Kelola pengguna
          </Link>
        ) : null}
      </header>

      <StockAlertBanner alerts={stockAlerts} showAction={canViewInventory} />

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Penjualan hari ini"
          value={formatRupiah(salesToday)}
          note="Tidak termasuk pesanan dibatalkan/refund"
          icon={Wallet}
          tone="blue"
        />
        <StatCard
          label="Pesanan hari ini"
          value={String(ordersToday)}
          note="Tidak termasuk pesanan dibatalkan/refund"
          icon={ShoppingCart}
          tone="green"
        />
        <StatCard
          label="Pengguna terdaftar"
          value={String(userCount ?? 0)}
          note="Termasuk pemilik dan staf"
          icon={Users}
          tone="purple"
        />
        <StatCard
          label="Peran tersedia"
          value={String(roleCount ?? 0)}
          note="Admin, manajer, kasir, dapur"
          icon={ShieldCheck}
          tone="orange"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className={canViewInventory ? "lg:col-span-3" : "lg:col-span-5"}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Ringkasan harian pemilik</CardTitle>
              <CardDescription>
                Angka hari ini, {formatDateLabel(todayKey)}. Bagikan ke pemilik
                lewat WhatsApp atau salin teksnya.
              </CardDescription>
            </div>
            <ShareSummary text={summaryText} />
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <DailyTile label="Penjualan bersih" value={formatRupiah(salesToday)} />
            <DailyTile label="Jumlah pesanan" value={String(ordersToday)} />
            <DailyTile label="Rata-rata per pesanan" value={formatRupiah(averageToday)} />
            <DailyTile label="Tunai" value={formatRupiah(cashToday)} />
            <DailyTile label="QRIS" value={formatRupiah(qrisToday)} />
            <DailyTile label="Diskon" value={formatRupiah(discountToday)} />
            <DailyTile label="Piutang / sisa bayar" value={formatRupiah(receivableToday)} />
          </dl>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/55 pt-3 text-[13px] font-semibold">
            <Link href="/laporan" className="text-ios-blue hover:underline">
              Buka laporan lengkap
            </Link>
            <Link href="/pesanan" className="text-ios-blue hover:underline">
              Lihat pesanan hari ini
            </Link>
          </div>
        </Card>

        {canViewInventory ? (
          <Card className="p-0 lg:col-span-2">
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4">
              <div>
                <CardTitle>Peringatan stok menipis</CardTitle>
                <CardDescription>
                  {lowStockItems.length > 0
                    ? `${lowStockItems.length} bahan habis atau menipis.`
                    : "Semua bahan aktif masih aman."}
                </CardDescription>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
                <CircleAlert className="h-[18px] w-[18px]" />
              </span>
            </div>
            <ul className="divide-y divide-white/55 border-t border-white/55">
              {lowStockItems.slice(0, 8).map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold">{item.name}</p>
                    <p className="mt-0.5 text-[12px] text-ios-secondary">
                      Stok {formatQuantity(item.stock)} {item.unit} · minimum{" "}
                      {formatQuantity(item.minStock)} {item.unit}
                    </p>
                  </div>
                  <Badge className={STOCK_LEVEL_BADGE[item.level]}>
                    {STOCK_LEVEL_LABEL[item.level]}
                  </Badge>
                </li>
              ))}
              {lowStockItems.length === 0 ? (
                <li className="px-5 py-6 text-center text-[13px] text-ios-secondary">
                  Tidak ada bahan yang perlu dibeli sekarang.
                </li>
              ) : null}
            </ul>
            <div className="border-t border-white/55 px-5 py-3.5">
              <Link
                href="/inventaris/belanja"
                className="text-[13px] font-semibold text-ios-blue hover:underline"
              >
                Buka daftar belanja stok
              </Link>
            </div>
          </Card>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardTitle>Peran &amp; akses Anda</CardTitle>
          <CardDescription>
            Menu yang Anda lihat mengikuti peran yang diberikan administrator.
          </CardDescription>

          <div className="mt-4 flex flex-wrap gap-2">
            {session.roles.length > 0 ? (
              session.roles.map((role) => (
                <Badge key={role} className={ROLE_BADGE[role]}>
                  {roleLabel(role)}
                </Badge>
              ))
            ) : (
              <Badge>Belum ada peran</Badge>
            )}
          </div>

          <ul className="mt-4 grid grid-cols-1 gap-x-3 gap-y-2.5 rounded-[20px] border border-white/70 bg-white/35 p-4 sm:grid-cols-2">
            {session.permissions.map((perm) => (
              <li
                key={perm}
                className="flex items-center gap-2.5 text-[13.5px] font-medium"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#34c759]/20 text-[#16843a]">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {permissionNames.get(perm) ?? perm}
              </li>
            ))}
            {session.permissions.length === 0 ? (
              <li className="text-[14px] text-ios-secondary">
                Peran Anda belum memiliki izin.
              </li>
            ) : null}
          </ul>
        </Card>

        <Card className="lg:col-span-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle>Peta pengembangan</CardTitle>
              <CardDescription>
                Enam fase membangun PayPos dari fondasi sampai produksi.
              </CardDescription>
            </div>
            <span className="shrink-0 text-[13px] font-semibold text-[#14833b]">
              {doneCount} dari {ROADMAP.length} selesai
            </span>
          </div>

          <div className="mt-4 grid grid-cols-6 gap-2">
            {ROADMAP.map((step, index) => (
              <span
                key={step.phase}
                className={
                  index <= 5
                    ? "h-1.5 rounded-full bg-[#2bbd63]"
                    : "h-1.5 rounded-full bg-white/60"
                }
              />
            ))}
          </div>

          <ol className="mt-4 divide-y divide-white/55">
            {ROADMAP.map((step, index) => {
              const done = index <= 5;
              return (
                <li key={step.phase} className="flex items-start gap-3.5 py-3">
                  <span
                    className={
                      done
                        ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[#34c759]/20 text-[14px] font-semibold text-[#16843a]"
                        : "flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-white/55 text-[14px] font-semibold text-ios-secondary"
                    }
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">
                      {step.title}{" "}
                      <span
                        className={
                          done
                            ? "font-semibold text-[#14833b]"
                            : "font-medium text-ios-secondary"
                        }
                      >
                        · {done ? "Selesai" : "Belum"}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[13px] leading-relaxed text-ios-secondary">
                      {step.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      </div>
    </div>
  );
}

const TONES = {
  blue: "bg-[#0a84ff]/12 text-[#0a84ff]",
  green: "bg-[#34c759]/18 text-[#1f9d48]",
  purple: "bg-[#af52de]/15 text-[#9b45cc]",
  orange: "bg-[#ff9500]/18 text-[#d97a00]",
} as const;

function DailyTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-ios-fill px-4 py-3">
      <dt className="text-[12px] text-ios-secondary">{label}</dt>
      <dd className="mt-0.5 text-[16px] font-semibold tracking-[-0.01em]">
        {value}
      </dd>
    </div>
  );
}

function StatCard({
  label,
  value,
  note,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  icon: LucideIcon;
  tone: keyof typeof TONES;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ios-secondary">{label}</p>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${TONES[tone]}`}
        >
          <Icon className="h-[18px] w-[18px]" />
        </span>
      </div>
      <p className="mt-2 text-[28px] leading-tight font-bold tracking-[-0.03em]">
        {value}
      </p>
      <p className="mt-1.5 text-[12px] text-ios-gray">{note}</p>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-10 w-80 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[132px] animate-pulse rounded-[26px] bg-white/45"
          />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="h-[340px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-2" />
        <div className="h-[340px] animate-pulse rounded-[26px] bg-white/45 lg:col-span-3" />
      </div>
    </div>
  );
}
