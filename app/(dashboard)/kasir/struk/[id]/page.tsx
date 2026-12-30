import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { AutoPrintReceipt } from "@/components/pos/auto-print-receipt";
import { PrintButton } from "@/components/pos/print-button";
import { QrisCode } from "@/components/pos/qris-code";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import {
  formatDateTime,
  isPaymentStatus,
  ORDER_STATUS_LABEL,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_LABEL,
  type OrderPaymentMethod,
  type OrderStatus,
  type OrderType,
  type PaymentStatus,
} from "@/lib/pos/order";
import { getStoreQris, getStoreSettings } from "@/lib/settings/store";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Struk",
};

export default function ReceiptPage({
  params,
  searchParams,
}: PageProps<"/kasir/struk/[id]">) {
  return (
    <Suspense fallback={<ReceiptSkeleton />}>
      <ReceiptContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type ReceiptModifier = {
  id: string;
  group_name: string | null;
  modifier_name: string;
  price: number;
};

type ReceiptItem = {
  id: string;
  product_name: string;
  variant_name: string | null;
  unit_price: number;
  quantity: number;
  line_total: number;
  note: string | null;
  sort_order: number;
  modifiers: ReceiptModifier[];
};

async function ReceiptContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, , query] = await Promise.all([
    params,
    requirePermission(PERMISSIONS.ordersView),
    searchParams,
  ]);

  if (!UUID_RE.test(id)) notFound();

  const supabase = await createClient();
  const [
    { data: order },
    { data: itemsData },
    storeSettings,
    { data: paymentData },
    qris,
  ] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, order_number, order_type, table_number, customer_name, notes, status, subtotal, service_amount, tax_amount, discount_amount, discount_type, voucher_code, total, paid_amount, change_amount, amount_paid, payment_status, created_at, cashier_name, payment_method",
        )
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("order_items")
        .select(
          "id, product_name, variant_name, unit_price, quantity, line_total, note, sort_order, order_item_modifiers(id, group_name, modifier_name, price)",
        )
        .eq("order_id", id)
        .order("sort_order"),
      getStoreSettings(supabase),
      supabase
        .from("order_payments")
        .select("id, amount, payment_method, paid_at, note")
        .eq("order_id", id)
        .order("paid_at"),
      getStoreQris(supabase),
    ]);

  if (!order) notFound();

  const items: ReceiptItem[] = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    product_name: row.product_name as string,
    variant_name: (row.variant_name as string | null) ?? null,
    unit_price: Number(row.unit_price ?? 0),
    quantity: Number(row.quantity ?? 0),
    line_total: Number(row.line_total ?? 0),
    note: (row.note as string | null) ?? null,
    sort_order: Number(row.sort_order ?? 0),
    modifiers: (
      (row.order_item_modifiers as ReceiptModifier[] | null) ?? []
    ).map((modifier) => ({
      id: modifier.id,
      group_name: modifier.group_name,
      modifier_name: modifier.modifier_name,
      price: Number(modifier.price ?? 0),
    })),
  }));

  const payments: {
    id: string;
    amount: number;
    method: "cash" | "qris";
    note: string | null;
  }[] = (paymentData ?? []).map((row) => ({
    id: row.id as string,
    amount: Number(row.amount ?? 0),
    method: row.payment_method === "qris" ? "qris" : "cash",
    note: (row.note as string | null) ?? null,
  }));

  const orderType = order.order_type as OrderType;
  const status = order.status as OrderStatus;
  const totalAmount = Number(order.total ?? 0);
  const amountPaid = Number(order.amount_paid ?? totalAmount);
  const remaining = Math.max(0, totalAmount - amountPaid);
  const paymentStatus: PaymentStatus = isPaymentStatus(order.payment_status)
    ? order.payment_status
    : amountPaid >= totalAmount
      ? "paid"
      : amountPaid > 0
        ? "partial"
        : "unpaid";
  const paymentMethodKey: OrderPaymentMethod =
    order.payment_method === "qris"
      ? "qris"
      : order.payment_method === "split"
        ? "split"
        : "cash";
  const isNew = query.baru === "1";
  const shouldAutoPrint = isNew && paymentStatus === "paid";
  const hasQrisPayment = payments.some((payment) => payment.method === "qris");
  // Match what QrisCode renders: a dynamic code needs a remaining amount,
  // while the uploaded image is always shown as a fallback.
  const showQrisBlock =
    hasQrisPayment &&
    (Boolean(qris.image) || (Boolean(qris.payload) && remaining > 0));

  return (
    <div className="space-y-5">
      {shouldAutoPrint ? (
        <AutoPrintReceipt orderId={order.id as string} />
      ) : null}

      <div className="print:hidden">
        <Link
          href="/kasir"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke kasir
        </Link>
      </div>

      <div className="print:hidden">
        <Flash
          ok={
            isNew
              ? remaining > 0
                ? `Pesanan berhasil disimpan. Sisa tagihan Rp ${new Intl.NumberFormat("id-ID").format(remaining)}.`
                : "Pesanan berhasil disimpan dan dibayar. Struk dicetak otomatis."
              : null
          }
          error={null}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.02em]">
          Struk {order.order_number}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <PrintButton />
          <Link
            href={`/pesanan/${order.id}`}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-ios-separator bg-white px-4 text-[14px] font-medium shadow-ios transition hover:bg-ios-fill"
          >
            Detail pesanan
          </Link>
          <Link
            href="/kasir"
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-ios-blue px-4 text-[14px] font-medium text-white shadow-[0_1px_2px_rgba(0,122,255,0.35)] transition hover:bg-[#0071eb]"
          >
            <Plus className="h-4 w-4" />
            Pesanan baru
          </Link>
        </div>
      </div>

      <div className="receipt-print mx-auto w-full max-w-[360px] rounded-[22px] bg-white p-5 font-mono text-[13px] leading-relaxed text-ios-label shadow-ios print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <div className="text-center">
          <p className="text-[18px] font-bold tracking-[0.08em]">
            {storeSettings.storeName}
          </p>
          <p className="text-[12px]">Struk pembayaran</p>
        </div>

        <div className="my-3 border-t border-dashed border-ios-label/40" />

        <div className="space-y-0.5 text-[12px]">
          <div className="flex justify-between gap-2">
            <span>No. pesanan</span>
            <span className="font-semibold">{order.order_number}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Waktu</span>
            <span>{formatDateTime(order.created_at as string)}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Kasir</span>
            <span>{(order.cashier_name as string) || "Kasir"}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Tipe</span>
            <span>{ORDER_TYPE_LABEL[orderType]}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span>Pembayaran</span>
            <span>{PAYMENT_METHOD_LABEL[paymentMethodKey]}</span>
          </div>
          {paymentStatus !== "paid" ? (
            <div className="flex justify-between gap-2">
              <span>Status bayar</span>
              <span>{PAYMENT_STATUS_LABEL[paymentStatus]}</span>
            </div>
          ) : null}
          {orderType === "dine_in" && order.table_number ? (
            <div className="flex justify-between gap-2">
              <span>Meja</span>
              <span>{order.table_number as string}</span>
            </div>
          ) : null}
          {order.customer_name ? (
            <div className="flex justify-between gap-2">
              <span>Pelanggan</span>
              <span>{order.customer_name as string}</span>
            </div>
          ) : null}
        </div>

        <div className="my-3 border-t border-dashed border-ios-label/40" />

        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <div className="flex justify-between gap-2">
                <span className="font-semibold">{item.product_name}</span>
                <span>{formatRupiah(item.line_total)}</span>
              </div>
              <p className="text-[12px] text-ios-secondary">
                {item.quantity} x {formatRupiah(item.unit_price)}
                {item.variant_name ? ` · ${item.variant_name}` : ""}
              </p>
              {item.modifiers.length > 0 ? (
                <ul className="pl-2 text-[12px] text-ios-secondary">
                  {item.modifiers.map((modifier) => (
                    <li key={modifier.id} className="flex justify-between gap-2">
                      <span>+ {modifier.modifier_name}</span>
                      <span>
                        {modifier.price > 0
                          ? formatRupiah(modifier.price * item.quantity)
                          : "-"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {item.note ? (
                <p className="text-[12px] text-ios-secondary italic">
                  Catatan: {item.note}
                </p>
              ) : null}
            </li>
          ))}
        </ul>

        <div className="my-3 border-t border-dashed border-ios-label/40" />

        <div className="space-y-1">
          <div className="flex justify-between gap-2">
            <span>Subtotal</span>
            <span>{formatRupiah(Number(order.subtotal ?? 0))}</span>
          </div>
          {Number(order.service_amount ?? 0) > 0 ? (
            <div className="flex justify-between gap-2">
              <span>Biaya layanan</span>
              <span>{formatRupiah(Number(order.service_amount ?? 0))}</span>
            </div>
          ) : null}
          {Number(order.tax_amount ?? 0) > 0 ? (
            <div className="flex justify-between gap-2">
              <span>Pajak</span>
              <span>{formatRupiah(Number(order.tax_amount ?? 0))}</span>
            </div>
          ) : null}
          {Number(order.discount_amount ?? 0) > 0 ? (
            <div className="flex justify-between gap-2">
              <span>
                Diskon
                {order.voucher_code ? ` (${order.voucher_code as string})` : ""}
              </span>
              <span>−{formatRupiah(Number(order.discount_amount ?? 0))}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-2 text-[15px] font-bold">
            <span>TOTAL</span>
            <span>{formatRupiah(totalAmount)}</span>
          </div>
          {payments.map((payment) => (
            <div key={payment.id} className="flex justify-between gap-2">
              <span>
                {PAYMENT_METHOD_LABEL[payment.method]}
                {payment.note ? ` · ${payment.note}` : ""}
              </span>
              <span>{formatRupiah(payment.amount)}</span>
            </div>
          ))}
          {remaining > 0 ? (
            <>
              <div className="flex justify-between gap-2">
                <span>Dibayar</span>
                <span>{formatRupiah(amountPaid)}</span>
              </div>
              <div className="flex justify-between gap-2 font-semibold">
                <span>Sisa tagihan</span>
                <span>{formatRupiah(remaining)}</span>
              </div>
            </>
          ) : null}
          {Number(order.change_amount ?? 0) > 0 ? (
            <div className="flex justify-between gap-2">
              <span>Kembali</span>
              <span>{formatRupiah(Number(order.change_amount ?? 0))}</span>
            </div>
          ) : null}
        </div>

        {showQrisBlock ? (
          <>
            <div className="my-3 border-t border-dashed border-ios-label/40" />
            <div className="text-center">
              <p className="text-[12px] font-semibold">Pembayaran QRIS</p>
              <QrisCode
                payload={qris.payload}
                amount={remaining}
                image={qris.image}
                size={180}
                className="mx-auto mt-2 w-[150px] rounded-lg"
                alt="Kode QRIS toko"
              />
              <p className="mt-1 text-[11px] text-ios-secondary">
                {remaining > 0 && qris.payload
                  ? `Pindai kode QRIS ini untuk melunasi sisa tagihan Rp ${new Intl.NumberFormat("id-ID").format(remaining)}`
                  : "Pindai kode QRIS ini untuk pembayaran"}
              </p>
            </div>
          </>
        ) : null}

        {order.notes ? (
          <>
            <div className="my-3 border-t border-dashed border-ios-label/40" />
            <p className="text-[12px]">Catatan: {order.notes as string}</p>
          </>
        ) : null}

        <div className="my-3 border-t border-dashed border-ios-label/40" />

        <div className="text-center text-[12px]">
          <p>
            Status: {ORDER_STATUS_LABEL[status]}
            {paymentStatus !== "paid"
              ? ` · ${PAYMENT_STATUS_LABEL[paymentStatus]}`
              : ""}
          </p>
          {storeSettings.receiptText ? (
            <p className="mt-2 whitespace-pre-line">
              {storeSettings.receiptText}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function ReceiptSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-5 w-36 animate-pulse rounded-lg bg-ios-fill-strong print:hidden" />
      <div className="mx-auto h-[560px] w-full max-w-[360px] animate-pulse rounded-[22px] bg-white/70 print:hidden" />
    </div>
  );
}
