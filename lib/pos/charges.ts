export type OrderChargeRates = {
  taxRate: number;
  serviceRate: number;
};

export type OrderCharges = {
  subtotal: number;
  serviceAmount: number;
  taxAmount: number;
  total: number;
};

/**
 * Calculates service charge and tax for an order.
 * Service charge applies to the subtotal; tax applies to subtotal + service.
 */
export function computeOrderCharges(
  rawSubtotal: number,
  rates: OrderChargeRates,
): OrderCharges {
  const subtotal = Math.max(0, Math.round(rawSubtotal));
  const serviceRate = Math.min(100, Math.max(0, rates.serviceRate));
  const taxRate = Math.min(100, Math.max(0, rates.taxRate));

  const serviceAmount = Math.round((subtotal * serviceRate) / 100);
  const taxAmount = Math.round(
    ((subtotal + serviceAmount) * taxRate) / 100,
  );

  return {
    subtotal,
    serviceAmount,
    taxAmount,
    total: subtotal + serviceAmount + taxAmount,
  };
}

export function formatRate(rate: number) {
  return Number(rate)
    .toFixed(2)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}
