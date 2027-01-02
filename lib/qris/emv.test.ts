import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildDynamicQrisPayload,
  crc16CcittFalse,
  normalizeQrisText,
  parseQrisTags,
  validateStaticQrisPayload,
} from "./emv.ts";

function tlv(tag: string, value: string) {
  return `${tag}${String(value.length).padStart(2, "0")}${value}`;
}

function withCrc(body: string) {
  const withoutCrc = `${body}6304`;
  return `${withoutCrc}${crc16CcittFalse(withoutCrc)}`;
}

function staticBody() {
  return (
    tlv("00", "01") +
    tlv("01", "11") +
    tlv("53", "360") +
    tlv("58", "ID") +
    tlv("59", "TOKO JUARA") +
    tlv("60", "BEKASI")
  );
}

function makeStaticPayload() {
  return withCrc(staticBody());
}

test("CRC-16/CCITT-FALSE matches the standard check value", () => {
  assert.equal(crc16CcittFalse("123456789"), "29B1");
});

test("parseQrisTags splits valid pairs and rejects broken payloads", () => {
  assert.deepEqual(parseQrisTags(tlv("00", "01") + tlv("53", "360")), [
    { tag: "00", value: "01" },
    { tag: "53", value: "360" },
  ]);
  for (const broken of ["", "0002", "00020199", "00ab01"]) {
    assert.equal(parseQrisTags(broken), null, broken);
  }
});

test("validateStaticQrisPayload accepts a valid payload after cleaning whitespace", () => {
  const payload = makeStaticPayload();
  assert.equal(normalizeQrisText(" 000201\n\t"), "000201");
  const result = validateStaticQrisPayload(` ${payload}\n`);
  assert.deepEqual(result, { payload, error: null });
});

test("validateStaticQrisPayload rejects a bad CRC", () => {
  const payload = makeStaticPayload();
  const result = validateStaticQrisPayload(`${payload.slice(0, -4)}0000`);
  assert.equal(result.payload, null);
  assert.match(result.error ?? "", /Checksum/);
});

test("validateStaticQrisPayload rejects non-QRIS inputs", () => {
  assert.equal(validateStaticQrisPayload("").payload, null);
  assert.equal(validateStaticQrisPayload("https://example.com").payload, null);
  assert.equal(validateStaticQrisPayload("x".repeat(1501)).payload, null);

  const wrongCurrency = withCrc(
    tlv("00", "01") + tlv("53", "840") + tlv("58", "US") + tlv("59", "A") + tlv("60", "B"),
  );
  assert.match(validateStaticQrisPayload(wrongCurrency).error ?? "", /Rupiah/);
});

test("validateStaticQrisPayload rejects wrong type, missing merchant info, or missing checksum", () => {
  const wrongType = withCrc(tlv("00", "01") + tlv("01", "13") + tlv("53", "360") + tlv("58", "ID") + tlv("59", "A") + tlv("60", "B"));
  assert.match(validateStaticQrisPayload(wrongType).error ?? "", /jenis/);

  const noMerchant = withCrc(tlv("00", "01") + tlv("53", "360"));
  assert.match(validateStaticQrisPayload(noMerchant).error ?? "", /merchant/);

  // A checksum tag that is not last is rejected.
  const crcNotLast = `${tlv("00", "01")}${tlv("63", "ABCD")}${tlv("53", "360")}`;
  assert.match(validateStaticQrisPayload(crcNotLast).error ?? "", /tag 63/);
});

test("buildDynamicQrisPayload sets tag 01 to 12, fills tag 54, and rebuilds CRC", () => {
  const dynamic = buildDynamicQrisPayload(makeStaticPayload(), 25000);
  assert.ok(dynamic);
  const tags = parseQrisTags(dynamic);
  assert.ok(tags);
  const values = new Map(tags.map((item) => [item.tag, item.value]));
  assert.equal(values.get("01"), "12");
  assert.equal(values.get("54"), "25000");
  assert.equal(values.get("63"), crc16CcittFalse(dynamic.slice(0, -4)));

  const order = tags.map((item) => Number(item.tag));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(validateStaticQrisPayload(dynamic).error, null);
});

test("buildDynamicQrisPayload replaces a stale tag 54", () => {
  const first = buildDynamicQrisPayload(makeStaticPayload(), 15000)!;
  const second = buildDynamicQrisPayload(first, 72500);
  assert.ok(second);
  const values = new Map(
    parseQrisTags(second)!.map((item) => [item.tag, item.value]),
  );
  assert.equal(values.get("54"), "72500");
  assert.equal(validateStaticQrisPayload(second).error, null);
});

test("buildDynamicQrisPayload rejects invalid amounts and payloads", () => {
  const payload = makeStaticPayload();
  for (const amount of [0, -1000, 1000.5, Number.NaN, 99999999999999]) {
    assert.equal(buildDynamicQrisPayload(payload, amount), null, String(amount));
  }
  assert.equal(buildDynamicQrisPayload("not-a-qris", 25000), null);
});
