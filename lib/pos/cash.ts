export type CashMovementType = "in" | "out" | "deposit";

export const CASH_MOVEMENT_LABEL: Record<CashMovementType, string> = {
  in: "Kas masuk",
  out: "Kas keluar",
  deposit: "Setoran",
};

export const CASH_MOVEMENT_HINT: Record<CashMovementType, string> = {
  in: "Tambahan uang tunai di laci, misalnya kembalian dari pemilik.",
  out: "Uang tunai keluar untuk pembelian kecil atau keperluan toko.",
  deposit: "Uang tunai disetor ke bank atau disimpan pemilik.",
};

export function isCashMovementType(value: unknown): value is CashMovementType {
  return value === "in" || value === "out" || value === "deposit";
}

/** Signed effect of a cash movement on the drawer. */
export function cashMovementEffect(type: string, amount: number) {
  if (type === "in") return amount;
  if (type === "out" || type === "deposit") return -amount;
  return 0;
}

export type CashMovementSummary = {
  cashIn: number;
  cashOut: number;
  deposit: number;
  net: number;
};

export function summarizeCashMovements(
  rows: { movement_type: string; amount: number }[],
): CashMovementSummary {
  const summary: CashMovementSummary = {
    cashIn: 0,
    cashOut: 0,
    deposit: 0,
    net: 0,
  };
  for (const row of rows) {
    const amount = Number(row.amount ?? 0);
    if (row.movement_type === "in") summary.cashIn += amount;
    else if (row.movement_type === "out") summary.cashOut += amount;
    else if (row.movement_type === "deposit") summary.deposit += amount;
    summary.net += cashMovementEffect(row.movement_type, amount);
  }
  return summary;
}
