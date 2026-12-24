export type MovementType = "in" | "out" | "adjustment";

export type StockLevel = "out" | "low" | "ok";

/** Keeps stock quantities to three decimals, matching numeric(12,3). */
export function roundQuantity(value: number) {
  return Math.round(Number(value ?? 0) * 1000) / 1000;
}

export function formatQuantity(value: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(
    roundQuantity(Number(value ?? 0)),
  );
}

export function isMovementType(value: unknown): value is MovementType {
  return value === "in" || value === "out" || value === "adjustment";
}

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  in: "Stok masuk",
  out: "Stok keluar",
  adjustment: "Penyesuaian",
};

export const MOVEMENT_BADGE: Record<MovementType, string> = {
  in: "bg-ios-green/15 text-[#1f8f3f]",
  out: "bg-ios-red/10 text-ios-red",
  adjustment: "bg-ios-orange/15 text-[#b25e00]",
};

export function stockLevel(stock: number, minStock: number): StockLevel {
  if (stock <= 0) return "out";
  if (stock <= minStock) return "low";
  return "ok";
}

export const STOCK_LEVEL_LABEL: Record<StockLevel, string> = {
  out: "Habis",
  low: "Menipis",
  ok: "Aman",
};

export const STOCK_LEVEL_BADGE: Record<StockLevel, string> = {
  out: "bg-ios-red/10 text-ios-red",
  low: "bg-ios-orange/15 text-[#b25e00]",
  ok: "bg-ios-green/15 text-[#1f8f3f]",
};
