export type DiscountType = "percent" | "fixed";

export type VoucherRule = {
  discount_type: DiscountType;
  discount_value: number;
  min_purchase: number;
  max_discount: number | null;
};

export function isDiscountType(value: unknown): value is DiscountType {
  return value === "percent" || value === "fixed";
}

export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = {
  percent: "Persen",
  fixed: "Nominal",
};

/** Rupiah discount produced by a voucher for a given subtotal. */
export function computeVoucherDiscount(subtotal: number, rule: VoucherRule) {
  const base = Math.max(0, Math.round(subtotal));
  if (base <= 0 || base < Math.max(0, Number(rule.min_purchase ?? 0))) return 0;

  const value = Math.max(0, Number(rule.discount_value ?? 0));
  let discount =
    rule.discount_type === "percent"
      ? Math.round((base * value) / 100)
      : Math.round(value);

  if (rule.discount_type === "percent" && rule.max_discount !== null) {
    discount = Math.min(discount, Math.max(0, Number(rule.max_discount)));
  }
  return Math.max(0, Math.min(base, discount));
}

export function formatVoucherValue(rule: {
  discount_type: string;
  discount_value: number;
  max_discount?: number | null;
}) {
  const formatter = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  });
  if (rule.discount_type === "percent") {
    const cap =
      rule.max_discount !== null && rule.max_discount !== undefined
        ? ` (maks Rp ${formatter.format(rule.max_discount)})`
        : "";
    return `${formatter.format(rule.discount_value)}%${cap}`;
  }
  return `Rp ${formatter.format(rule.discount_value)}`;
}
