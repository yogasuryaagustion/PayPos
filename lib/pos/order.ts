export type OrderStatus =
  | "pending"
  | "preparing"
  | "ready"
  | "completed"
  | "refunded"
  | "cancelled";

export type OrderType = "dine_in" | "takeaway";

export type PaymentMethod = "cash" | "qris";

/** Stored payment method on an order; "split" means more than one method. */
export type OrderPaymentMethod = PaymentMethod | "split";

export const PAYMENT_METHOD_LABEL: Record<OrderPaymentMethod, string> = {
  cash: "Tunai",
  qris: "QRIS",
  split: "Split / bertahap",
};

export function isPaymentMethod(value: unknown): value is PaymentMethod {
  return value === "cash" || value === "qris";
}

export type PaymentStatus = "unpaid" | "partial" | "paid";

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  unpaid: "Belum bayar",
  partial: "Dibayar sebagian",
  paid: "Lunas",
};

export const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
  unpaid: "bg-ios-red/10 text-ios-red",
  partial: "bg-ios-orange/15 text-[#b25e00]",
  paid: "bg-ios-green/15 text-[#1f8f3f]",
};

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return value === "unpaid" || value === "partial" || value === "paid";
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu",
  preparing: "Diproses",
  ready: "Siap",
  completed: "Selesai",
  refunded: "Refund",
  cancelled: "Dibatalkan",
};

export const ORDER_STATUS_BADGE: Record<OrderStatus, string> = {
  pending: "bg-ios-orange/15 text-[#b25e00]",
  preparing: "bg-ios-blue-soft text-ios-blue",
  ready: "bg-ios-teal/20 text-[#1a7ea8]",
  completed: "bg-ios-green/15 text-[#1f8f3f]",
  refunded: "bg-ios-purple/10 text-ios-purple",
  cancelled: "bg-ios-red/10 text-ios-red",
};

export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  dine_in: "Dine In",
  takeaway: "Take Away",
};

/** Next statuses allowed from each status. */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
  completed: [],
  refunded: [],
  cancelled: [],
};

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && value in ORDER_STATUS_LABEL;
}

export function isOrderType(value: unknown): value is OrderType {
  return value === "dine_in" || value === "takeaway";
}

/** Formats a timestamp in Asia/Jakarta for receipts and order lists. */
export function formatDateTime(value: string | Date) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function formatTime(value: string | Date) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
