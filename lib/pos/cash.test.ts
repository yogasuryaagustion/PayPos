import { test } from "node:test";
import assert from "node:assert/strict";
import { cashMovementEffect, summarizeCashMovements } from "./cash.ts";

test("cashMovementEffect gives the sign for each movement type", () => {
  assert.equal(cashMovementEffect("in", 50000), 50000);
  assert.equal(cashMovementEffect("out", 20000), -20000);
  assert.equal(cashMovementEffect("deposit", 100000), -100000);
  assert.equal(cashMovementEffect("unknown", 10000), 0);
});

test("summarizeCashMovements totals each type and ignores unknown types", () => {
  assert.deepEqual(
    summarizeCashMovements([
      { movement_type: "in", amount: 100000 },
      { movement_type: "in", amount: 5000 },
      { movement_type: "out", amount: 25000 },
      { movement_type: "deposit", amount: 50000 },
      { movement_type: "other", amount: 9999 },
    ]),
    { cashIn: 105000, cashOut: 25000, deposit: 50000, net: 30000 },
  );
  assert.deepEqual(summarizeCashMovements([]), {
    cashIn: 0,
    cashOut: 0,
    deposit: 0,
    net: 0,
  });
});
