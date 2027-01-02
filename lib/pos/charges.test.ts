import { test } from "node:test";
import assert from "node:assert/strict";
import { computeOrderCharges } from "./charges.ts";

test("computeOrderCharges adds service charge and tax after the discount", () => {
  assert.deepEqual(computeOrderCharges(100000, { taxRate: 11, serviceRate: 5 }), {
    subtotal: 100000,
    discountAmount: 0,
    serviceAmount: 5000,
    taxAmount: 11550,
    total: 116550,
  });
  assert.deepEqual(
    computeOrderCharges(100000, { taxRate: 11, serviceRate: 5 }, 20000),
    {
      subtotal: 100000,
      discountAmount: 20000,
      serviceAmount: 4000,
      taxAmount: 9240,
      total: 93240,
    },
  );
});

test("computeOrderCharges rounds amounts to whole Rupiah", () => {
  const charges = computeOrderCharges(33333, { taxRate: 11, serviceRate: 5 });
  // Service: 33333 * 5% = 1666.65 -> 1667. Tax: 34999 * 11% = 3849.89 -> 3850.
  assert.equal(charges.serviceAmount, 1667);
  assert.equal(charges.taxAmount, 3850);
  assert.equal(charges.total, 38850);
});

test("computeOrderCharges clamps discount to the subtotal", () => {
  const charges = computeOrderCharges(50000, { taxRate: 10, serviceRate: 0 }, 80000);
  assert.equal(charges.discountAmount, 50000);
  assert.equal(charges.total, 0);
});

test("computeOrderCharges clamps out-of-range rates and negative inputs", () => {
  const negative = computeOrderCharges(10000, { taxRate: -5, serviceRate: -2 });
  assert.equal(negative.serviceAmount, 0);
  assert.equal(negative.taxAmount, 0);
  assert.equal(negative.total, 10000);

  const excessive = computeOrderCharges(10000, { taxRate: 150, serviceRate: 200 });
  assert.equal(excessive.serviceAmount, 10000);
  assert.equal(excessive.taxAmount, 20000);
  assert.equal(excessive.total, 40000);

  const negativeInputs = computeOrderCharges(-5000, { taxRate: 11, serviceRate: 5 }, -1000);
  assert.equal(negativeInputs.subtotal, 0);
  assert.equal(negativeInputs.discountAmount, 0);
  assert.equal(negativeInputs.total, 0);
});
