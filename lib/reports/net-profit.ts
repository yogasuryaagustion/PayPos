export type NetProfitSummary = {
  netSales: number;
  actualFoodCost: number;
  operatingExpenses: number;
  netProfit: number;
  netProfitPercent: number;
};

/**
 * Simple net profit: net sales minus actual food cost and operating expenses.
 */
export function summarizeNetProfit(input: {
  netSales: number;
  actualFoodCost: number;
  operatingExpenses: number;
}): NetProfitSummary {
  const netSales = Math.max(0, Math.round(Number(input.netSales ?? 0)));
  const actualFoodCost = Math.max(
    0,
    Math.round(Number(input.actualFoodCost ?? 0)),
  );
  const operatingExpenses = Math.max(
    0,
    Math.round(Number(input.operatingExpenses ?? 0)),
  );
  const netProfit = netSales - actualFoodCost - operatingExpenses;
  return {
    netSales,
    actualFoodCost,
    operatingExpenses,
    netProfit,
    netProfitPercent:
      netSales > 0 ? Math.round((netProfit / netSales) * 1000) / 10 : 0,
  };
}
