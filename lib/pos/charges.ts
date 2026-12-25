export type OrderChargeRates = {
  taxRate: number;
  serviceRate: number;
};

export type OrderCharges = {
  subtotal: number;
  discountAmount: number;
  serviceAmount: number;
  taxAmount: number;
  total: number;
};

/**
 * Calculates discount, service charge and tax for an order.
 * The discount reduces the subtotal. Service charge and tax apply after the
 * discount, so a voucher also lowers the service charge and tax.
 */
export function computeOrderCharges(
  rawSubtotal: number,
  rates: OrderChargeRates,
  rawDiscount = 0,
): OrderCharges {
  const subtotal = Math.max(0, Math.round(rawSubtotal));
  const discountAmount = Math.min(
    subtotal,
    Math.max(0, Math.round(rawDiscount)),
  );
  const serviceRate = Math.min(100, Math.max(0, rates.serviceRate));
  const taxRate = Math.min(100, Math.max(0, rates.taxRate));
  const taxableBase = Math.max(0, subtotal - discountAmount);

  const serviceAmount = Math.round((taxableBase * serviceRate) / 100);
  const taxAmount = Math.round(
    ((taxableBase + serviceAmount) * taxRate) / 100,
  );

  return {
    subtotal,
    discountAmount,
    serviceAmount,
    taxAmount,
    total: Math.max(0, taxableBase + serviceAmount + taxAmount),
  };
}

export function formatRate(rate: number) {
  return Number(rate)
    .toFixed(2)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}
