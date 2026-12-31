import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { updateOrderStatus } from "@/app/actions/pos";
import { AddPaymentForm } from "@/components/pos/add-payment-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Textarea } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import {
  formatDateTime,
  isPaymentStatus,
  NEXT_STATUSES,
  ORDER_STATUS_BADGE,
  ORDER_STATUS_LABEL,
  ORDER_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_BADGE,
  PAYMENT_STATUS_LABEL,
  type OrderPaymentMethod,
  type OrderStatus,
  type OrderType,
  type PaymentStatus,
} from "@/lib/pos/order";
import { getStoreQris } from "@/lib/settings/store";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Detail pesanan",
};

export default function OrderDetailPage({
  params,
  searchParams,
}: PageProps<"/pesanan/[id]">) {
  return (
    <Suspense fallback={<OrderDetailSkeleton />}>
      <OrderDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type OrderItemModifier = {
  id: string;
  group_name: string | null;
  modifier_name: string;
  price: number;
};

type OrderItemData = {
  id: string;
  productName: string;
  variantName: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  note: string | null;
  modifiers: OrderItemModifier[];
};

const NEXT_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu",
  preparing: "Mulai proses",
  ready: "Tandai siap",
  completed: "Selesaikan pesanan",
  refunded: "Refund pesanan",
  cancelled: "Batalkan pesanan",
};

const AUDIT_ACTION_LABEL: Record<string, string> = {
  cancel: "Pembatalan",
  refund: "Refund",
  discount: "Diskon",
  payment: "Pembayaran",
};

type PaymentRow = {
  id: string;
  amount: number;
  method: "cash" | "qris";
  paidAt: string;
  cashierName: string;
  note: string | null;
};

type AuditLog = {
  id: string;
  action: string;
  amount: number;
  reason: string;
  actorName: string;
  createdAt: string;
};

async function OrderDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, session, query] = await Promise.all([
    params,
    requirePermission(PERMISSIONS.ordersView),
    searchParams,
  ]);

  if (!UUID_RE.test(id)) notFound();

  const supabase = await createClient();
  const [
    { data: order },
    { data: itemsData },
    { data: auditData },
    { data: paymentData },
    qris,
  ] = await Promise.all([
      supabase
        .from("orders")
        .select(
          "id, order_number, order_type, table_number, customer_name, notes, status, subtotal, service_amount, tax_amount, discount_amount, discount_type, voucher_code, discount_reason, discount_approved_by_name, total, paid_amount, change_amount, amount_paid, payment_status, payment_method, created_at, cashier_name",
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
      supabase
        .from("order_audit_logs")
        .select("id, action, amount, reason, actor_name, created_at")
        .eq("order_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("order_payments")
        .select("id, amount, payment_method, paid_at, cashier_name, note")
        .eq("order_id", id)
        .order("paid_at"),
      getStoreQris(supabase),
    ]);

  if (!order) notFound();

  const items: OrderItemData[] = (itemsData ?? []).map((row) => ({
    id: row.id as string,
    productName: row.product_name as string,
    variantName: (row.variant_name as string | null) ?? null,
    unitPrice: Number(row.unit_price ?? 0),
    quantity: Number(row.quantity ?? 0),
    lineTotal: Number(row.line_total ?? 0),
    note: (row.note as string | null) ?? null,
    modifiers: (
      (row.order_item_modifiers as OrderItemModifier[] | null) ?? []
    ).map((modifier) => ({
      id: modifier.id,
      group_name: modifier.group_name,
      modifier_name: modifier.modifier_name,
      price: Number(modifier.price ?? 0),
    })),
  }));

  const auditLogs: AuditLog[] = (auditData ?? []).map((row) => ({
    id: row.id as string,
    action: String(row.action ?? ""),
    amount: Number(row.amount ?? 0),
    reason: String(row.reason ?? ""),
    actorName: String(row.actor_name ?? ""),
    createdAt: row.created_at as string,
  }));

  const payments: PaymentRow[] = (paymentData ?? []).map((row) => ({
    id: row.id as string,
    amount: Number(row.amount ?? 0),
    method: row.payment_method === "qris" ? "qris" : "cash",
    paidAt: row.paid_at as string,
    cashierName: (row.cashier_name as string) || "Kasir",
    note: (row.note as string | null) ?? null,
  }));

  const status = order.status as OrderStatus;
  const orderType = order.order_type as OrderType;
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
  const nextStatuses = NEXT_STATUSES[status];
  const regularNextStatuses = nextStatuses.filter(
    (next) => next !== "cancelled",
  );
  const canManage = session.permissions.includes(PERMISSIONS.ordersManage);
  const canCancel = canManage && nextStatuses.includes("cancelled");
  const canRefund =
    session.permissions.includes(PERMISSIONS.ordersRefund) &&
    status === "completed";
  const canTakePayment =
    session.permissions.includes(PERMISSIONS.paymentsManage) &&
    status !== "cancelled" &&
    status !== "refunded" &&
    remaining > 0;

  const ok = typeof query.ok === "string" ? query.ok : null;
  const error = typeof query.error === "string" ? query.error : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/pesanan"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke pesanan
        </Link>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[32px] leading-tight font-bold tracking-[-0.035em]">
              {order.order_number}
            </h1>
            <Badge className={ORDER_STATUS_BADGE[status]}>
              {ORDER_STATUS_LABEL[status]}
            </Badge>
            <Badge className={PAYMENT_STATUS_BADGE[paymentStatus]}>
              {PAYMENT_STATUS_LABEL[paymentStatus]}
            </Badge>
          </div>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            {formatDateTime(order.created_at as string)} ·{" "}
            {ORDER_TYPE_LABEL[orderType]}
            {orderType === "dine_in" && order.table_number
              ? ` · Meja ${order.table_number}`
              : ""}
          </p>
        </div>
        <Link
          href={`/kasir/struk/${order.id}`}
          className="inline-flex h-11 items-center justify-center rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
        >
          Lihat struk
        </Link>
      </header>

      <Flash ok={ok} error={error} />

      {canManage && regularNextStatuses.length > 0 ? (
        <Card>
          <CardTitle>Ubah status</CardTitle>
          <CardDescription>
            Status saat ini: {ORDER_STATUS_LABEL[status]}.
          </CardDescription>
          <div className="mt-4 flex flex-wrap gap-2">
            {regularNextStatuses.map((next) => (
              <form key={next} action={updateOrderStatus}>
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="status" value={next} />
                <Button
                  type="submit"
                  variant={next === "completed" ? "primary" : "secondary"}
                  className="rounded-full px-5"
                >
                  {NEXT_STATUS_LABEL[next]}
                </Button>
              </form>
            ))}
          </div>
        </Card>
      ) : null}

      {canCancel ? (
        <Card>
          <CardTitle>Batalkan pesanan</CardTitle>
          <CardDescription>
            Pesanan dibatalkan tidak dihitung dalam penjualan. Stok bahan dari
            resep akan dikembalikan.
          </CardDescription>
          <form action={updateOrderStatus} className="mt-4 space-y-3">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="cancelled" />
            <div className="max-w-xl space-y-1.5">
              <label
                htmlFor="cancel-reason"
                className="block text-[13px] font-medium text-ios-secondary"
              >
                Alasan pembatalan
              </label>
              <Textarea
                id="cancel-reason"
                name="reason"
                required
                minLength={3}
                maxLength={300}
                placeholder="Contoh: pelanggan membatalkan pesanan"
              />
            </div>
            <ConfirmButton
              type="submit"
              variant="danger"
              className="rounded-full px-5"
              confirm="Batalkan pesanan ini? Pesanan yang dibatalkan tidak dihitung dalam penjualan dan stok bahan dikembalikan."
            >
              Batalkan pesanan
            </ConfirmButton>
          </form>
        </Card>
      ) : null}

      {canRefund ? (
        <Card>
          <CardTitle>Refund pesanan</CardTitle>
          <CardDescription>
            Pesanan sudah selesai. Refund mengembalikan dana penuh{" "}
            {formatRupiah(Number(order.total ?? 0))}, memulihkan stok bahan,
            dan mencatat alasan di jejak audit.
          </CardDescription>
          <form action={updateOrderStatus} className="mt-4 space-y-3">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="refunded" />
            <div className="max-w-xl space-y-1.5">
              <label
                htmlFor="refund-reason"
                className="block text-[13px] font-medium text-ios-secondary"
              >
                Alasan refund
              </label>
              <Textarea
                id="refund-reason"
                name="reason"
                required
                minLength={3}
                maxLength={300}
                placeholder="Contoh: pesanan salah, pelanggan komplain"
              />
            </div>
            <ConfirmButton
              type="submit"
              variant="danger"
              className="rounded-full px-5"
              confirm={`Refund pesanan ini sebesar ${formatRupiah(Number(order.total ?? 0))}? Status pesanan akan menjadi Refund dan stok bahan dikembalikan.`}
            >
              Refund pesanan
            </ConfirmButton>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardTitle>Item pesanan</CardTitle>
        <CardDescription>
          {items.length} item · Kasir {(order.cashier_name as string) || "Kasir"}
        </CardDescription>

        <ul className="mt-4 divide-y divide-white/55">
          {items.map((item) => (
            <li key={item.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{item.productName}</p>
                  <p className="text-[13px] text-ios-secondary">
                    {item.quantity} x {formatRupiah(item.unitPrice)}
                    {item.variantName ? ` · ${item.variantName}` : ""}
                  </p>
                  {item.modifiers.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-[13px] text-ios-secondary">
                      {item.modifiers.map((modifier) => (
                        <li key={modifier.id}>
                          + {modifier.modifier_name}
                          {modifier.group_name
                            ? ` (${modifier.group_name})`
                            : ""}
                          {modifier.price > 0
                            ? ` · ${formatRupiah(modifier.price * item.quantity)}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {item.note ? (
                    <p className="mt-1 text-[13px] text-ios-secondary italic">
                      Catatan: {item.note}
                    </p>
                  ) : null}
                </div>
                <span className="shrink-0 text-[15px] font-semibold">
                  {formatRupiah(item.lineTotal)}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <dl className="mt-4 space-y-2 border-t border-white/55 pt-4 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-ios-secondary">Subtotal</dt>
            <dd>{formatRupiah(Number(order.subtotal ?? 0))}</dd>
          </div>
          {Number(order.service_amount ?? 0) > 0 ? (
            <div className="flex justify-between">
              <dt className="text-ios-secondary">Biaya layanan</dt>
              <dd>{formatRupiah(Number(order.service_amount ?? 0))}</dd>
            </div>
          ) : null}
          {Number(order.tax_amount ?? 0) > 0 ? (
            <div className="flex justify-between">
              <dt className="text-ios-secondary">Pajak</dt>
              <dd>{formatRupiah(Number(order.tax_amount ?? 0))}</dd>
            </div>
          ) : null}
          {Number(order.discount_amount ?? 0) > 0 ? (
            <div className="flex justify-between text-[#14833b]">
              <dt>
                Diskon{" "}
                {order.voucher_code
                  ? `(voucher ${order.voucher_code as string})`
                  : "(manual)"}
                {order.discount_approved_by_name
                  ? ` · disetujui ${order.discount_approved_by_name as string}`
                  : ""}
              </dt>
              <dd className="font-semibold">
                −{formatRupiah(Number(order.discount_amount ?? 0))}
              </dd>
            </div>
          ) : null}
          {order.discount_reason ? (
            <p className="text-[12px] text-ios-secondary">
              Keterangan diskon: {order.discount_reason as string}
            </p>
          ) : null}
          <div className="flex justify-between text-[18px] font-bold">
            <dt>Total</dt>
            <dd>{formatRupiah(totalAmount)}</dd>
          </div>
          <div className="space-y-2 border-t border-white/55 pt-3">
            <div className="flex justify-between">
              <dt className="text-ios-secondary">Metode pembayaran</dt>
              <dd>{PAYMENT_METHOD_LABEL[paymentMethodKey]}</dd>
            </div>
            {payments.length > 0 ? (
              <ul className="space-y-1.5 rounded-2xl bg-ios-fill px-3.5 py-3">
                {payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="flex items-start justify-between gap-3 text-[13px]"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {PAYMENT_METHOD_LABEL[payment.method]}
                      </p>
                      <p className="text-[12px] text-ios-secondary">
                        {formatDateTime(payment.paidAt)} · {payment.cashierName}
                        {payment.note ? ` · ${payment.note}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold">
                      {formatRupiah(payment.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-ios-secondary">Total dibayar</dt>
              <dd className="font-semibold">{formatRupiah(amountPaid)}</dd>
            </div>
            {remaining > 0 ? (
              <div className="flex justify-between font-semibold text-[#b25e00]">
                <dt>Sisa tagihan</dt>
                <dd>{formatRupiah(remaining)}</dd>
              </div>
            ) : null}
            {Number(order.change_amount ?? 0) > 0 ? (
              <div className="flex justify-between">
                <dt className="text-ios-secondary">Total kembalian</dt>
                <dd>{formatRupiah(Number(order.change_amount ?? 0))}</dd>
              </div>
            ) : null}
          </div>
        </dl>
      </Card>

      {canTakePayment ? (
        <Card>
          <CardTitle>Catat pembayaran</CardTitle>
          <CardDescription>
            Sisa tagihan {formatRupiah(remaining)}. Catat pelunasan tunai atau
            QRIS untuk pesanan ini.
          </CardDescription>
          <AddPaymentForm
            key={`${order.id as string}-${remaining}`}
            orderId={order.id as string}
            remaining={remaining}
            qrisImage={qris.payload ? null : qris.image}
            qrisPayload={qris.payload}
          />
        </Card>
      ) : null}

      {order.customer_name || order.notes ? (
        <Card>
          <CardTitle>Catatan</CardTitle>
          <dl className="mt-3 space-y-2 text-[14px]">
            {order.customer_name ? (
              <div>
                <dt className="text-[13px] text-ios-secondary">Pelanggan</dt>
                <dd className="font-medium">
                  {order.customer_name as string}
                </dd>
              </div>
            ) : null}
            {order.notes ? (
              <div>
                <dt className="text-[13px] text-ios-secondary">
                  Catatan pesanan
                </dt>
                <dd>{order.notes as string}</dd>
              </div>
            ) : null}
          </dl>
        </Card>
      ) : null}

      {auditLogs.length > 0 ? (
        <Card>
          <CardTitle>Jejak audit</CardTitle>
          <CardDescription>
            Catatan pembatalan, refund, diskon, dan pembayaran untuk pesanan
            ini.
          </CardDescription>
          <ul className="mt-4 divide-y divide-white/55">
            {auditLogs.map((log) => (
              <li key={log.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      className={
                        log.action === "refund"
                          ? "bg-ios-purple/10 text-ios-purple"
                          : log.action === "payment"
                            ? "bg-ios-blue-soft text-ios-blue"
                            : log.action === "discount"
                              ? "bg-ios-orange/15 text-[#b25e00]"
                              : "bg-ios-red/10 text-ios-red"
                      }
                    >
                      {AUDIT_ACTION_LABEL[log.action] ?? log.action}
                    </Badge>
                    <span className="text-[13px] font-medium">
                      {log.actorName || "Sistem"}
                    </span>
                    {log.amount > 0 ? (
                      <span className="text-[13px] font-semibold">
                        {formatRupiah(log.amount)}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-[12px] text-ios-secondary">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] text-ios-secondary">
                  Keterangan: {log.reason}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function OrderDetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-40 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-9 w-64 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[120px] animate-pulse rounded-[22px] bg-white/70" />
      <div className="h-[320px] animate-pulse rounded-[22px] bg-white/70" />
    </div>
  );
}
