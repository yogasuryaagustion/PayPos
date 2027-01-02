import { test } from "node:test";
import assert from "node:assert/strict";
import { computeVoucherDiscount } from "./calc.ts";

const percentRule = {
  discount_type: "percent" as const,
  discount_value: 10,
  min_purchase: 0,
  max_discount: null,
};

test("computeVoucherDiscount applies a percentage and rounds to whole Rupiah", () => {
  assert.equal(computeVoucherDiscount(50000, percentRule), 5000);
  assert.equal(computeVoucherDiscount(33333, percentRule), 3333);
});

test("computeVoucherDiscount caps a percentage discount", () => {
  const rule = { ...percentRule, max_discount: 3000 };
  assert.equal(computeVoucherDiscount(100000, rule), 3000);
  assert.equal(computeVoucherDiscount(20000, rule), 2000);
});

test("computeVoucherDiscount applies a fixed amount and never exceeds the subtotal", () => {
  const rule = {
    discount_type: "fixed" as const,
    discount_value: 15000,
    min_purchase: 0,
    max_discount: null,
  };
  assert.equal(computeVoucherDiscount(50000, rule), 15000);
  assert.equal(computeVoucherDiscount(10000, rule), 10000);
});

test("computeVoucherDiscount enforces the minimum purchase and rejects empty subtotals", () => {
  const rule = { ...percentRule, min_purchase: 50000 };
  assert.equal(computeVoucherDiscount(49999, rule), 0);
  assert.equal(computeVoucherDiscount(50000, rule), 5000);
  assert.equal(computeVoucherDiscount(0, percentRule), 0);
  assert.equal(computeVoucherDiscount(-1000, percentRule), 0);
});
