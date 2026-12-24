import type { OrderStatus, OrderType } from "./order";

export type KitchenItemModifier = {
  id: string;
  name: string;
  price: number;
};

export type KitchenItem = {
  id: string;
  productName: string;
  categoryName: string | null;
  itemType: "food" | "drink";
  variantName: string | null;
  quantity: number;
  note: string | null;
  modifiers: KitchenItemModifier[];
};

export type KitchenOrder = {
  id: string;
  orderNumber: string;
  orderType: OrderType;
  tableNumber: string | null;
  customerName: string | null;
  notes: string | null;
  status: OrderStatus;
  createdAt: string;
  items: KitchenItem[];
};

export type KitchenFilter = "all" | "food" | "drink";

/** Next preparation status and the button label for the kitchen screen. */
export const KITCHEN_ACTION: Partial<
  Record<OrderStatus, { next: OrderStatus; label: string }>
> = {
  pending: { next: "preparing", label: "Mulai masak" },
  preparing: { next: "ready", label: "Tandai siap" },
  ready: { next: "completed", label: "Selesai diambil" },
};

export const KITCHEN_COLUMNS: { status: OrderStatus; title: string; tone: string }[] = [
  { status: "pending", title: "Menunggu", tone: "bg-ios-orange/15 text-[#b25e00]" },
  { status: "preparing", title: "Diproses", tone: "bg-ios-blue-soft text-ios-blue" },
  { status: "ready", title: "Siap", tone: "bg-ios-teal/20 text-[#1a7ea8]" },
];
