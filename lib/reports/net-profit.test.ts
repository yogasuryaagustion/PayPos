import { test } from "node:test";
import assert from "node:assert/strict";
import { summarizeNetProfit } from "./net-profit.ts";

test("summarizeNetProfit subtracts food cost and operating expenses", () => {
  assert.deepEqual(
    summarizeNetProfit({
      netSales: 1000000,
      actualFoodCost: 300000,
      operatingExpenses: 200000,
    }),
    {
      netSales: 1000000,
      actualFoodCost: 300000,
      operatingExpenses: 200000,
      netProfit: 500000,
      netProfitPercent: 50,
    },
  );
});

test("summarizeNetProfit reports negative profit and zero percent for zero sales", () => {
  const loss = summarizeNetProfit({
    netSales: 500000,
    actualFoodCost: 400000,
    operatingExpenses: 300000,
  });
  assert.equal(loss.netProfit, -200000);
  assert.equal(loss.netProfitPercent, -40);

  const empty = summarizeNetProfit({
    netSales: 0,
    actualFoodCost: 0,
    operatingExpenses: 0,
  });
  assert.equal(empty.netProfit, 0);
  assert.equal(empty.netProfitPercent, 0);
});
