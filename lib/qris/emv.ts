/**
 * EMVCo QRIS payload helpers.
 * A static QRIS is a TLV string. A dynamic QRIS is the same string with
 * tag 01 set to "12", tag 54 filled with the amount, and tag 63 (CRC) rebuilt.
 */

export type QrisTag = { tag: string; value: string };

export const QRIS_PAYLOAD_MAX_LENGTH = 1500;

/** Removes line breaks and tabs that scanners or copy-paste can add. */
export function normalizeQrisText(value: string): string {
  return value.replace(/[\r\n\t]+/g, "").trim();
}

/** CRC-16/CCITT-FALSE, the checksum used by EMVCo QRIS tag 63. */
export function crc16CcittFalse(text: string): string {
  let crc = 0xffff;
  for (let index = 0; index < text.length; index += 1) {
    crc ^= text.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc =
        (crc & 0x8000) !== 0
          ? ((crc << 1) ^ 0x1021) & 0xffff
          : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Splits a TLV payload into tag/value pairs. Returns null if broken. */
export function parseQrisTags(payload: string): QrisTag[] | null {
  const tags: QrisTag[] = [];
  let index = 0;
  while (index < payload.length) {
    if (index + 4 > payload.length) return null;
    const tag = payload.slice(index, index + 2);
    const lengthText = payload.slice(index + 2, index + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) return null;
    const length = Number(lengthText);
    const start = index + 4;
    const end = start + length;
    if (length <= 0 || end > payload.length) return null;
    tags.push({ tag, value: payload.slice(start, end) });
    index = end;
  }
  return tags.length > 0 ? tags : null;
}

export type QrisValidationResult = {
  payload: string | null;
  error: string | null;
};

/**
 * Checks that a string is a complete static QRIS payload from Indonesia.
 * Returns the normalized payload when valid.
 */
export function validateStaticQrisPayload(
  input: string,
): QrisValidationResult {
  const payload = normalizeQrisText(input);
  if (!payload) {
    return { payload: null, error: "Payload QRIS kosong." };
  }
  if (payload.length > QRIS_PAYLOAD_MAX_LENGTH) {
    return {
      payload: null,
      error: `Payload QRIS terlalu panjang (maksimal ${QRIS_PAYLOAD_MAX_LENGTH} karakter).`,
    };
  }
  if (!/^[\x20-\x7e]+$/.test(payload)) {
    return {
      payload: null,
      error: "Payload QRIS berisi karakter yang tidak didukung.",
    };
  }
  if (!payload.startsWith("000201")) {
    return {
      payload: null,
      error:
        "Payload QRIS tidak valid. Teks harus diawali 000201 dan berasal dari QRIS toko.",
    };
  }

  const tags = parseQrisTags(payload);
  if (!tags) {
    return {
      payload: null,
      error: "Struktur payload QRIS rusak. Salin ulang teks QRIS secara lengkap.",
    };
  }

  const last = tags[tags.length - 1];
  if (last.tag !== "63" || last.value.length !== 4) {
    return {
      payload: null,
      error: "Payload QRIS tidak lengkap: checksum (tag 63) tidak ditemukan.",
    };
  }

  const expectedCrc = crc16CcittFalse(payload.slice(0, -4));
  if (expectedCrc !== last.value.toUpperCase()) {
    return {
      payload: null,
      error:
        "Checksum QRIS tidak cocok. Pastikan teks QRIS disalin lengkap tanpa terpotong.",
    };
  }

  const values = new Map(tags.map((item) => [item.tag, item.value]));
  if (values.get("00") !== "01") {
    return {
      payload: null,
      error: "Payload QRIS tidak valid: versi QRIS (tag 00) tidak dikenali.",
    };
  }
  const initiation = values.get("01");
  if (initiation !== undefined && initiation !== "11" && initiation !== "12") {
    return {
      payload: null,
      error: "Payload QRIS tidak valid: jenis QRIS (tag 01) tidak dikenali.",
    };
  }
  if (values.get("53") !== "360") {
    return {
      payload: null,
      error: "Payload QRIS tidak valid: mata uang harus Rupiah (360).",
    };
  }
  if (!values.has("58") || !values.has("59") || !values.has("60")) {
    return {
      payload: null,
      error:
        "Payload QRIS tidak lengkap: informasi merchant tidak ditemukan. Pastikan ini QRIS toko, bukan QR biasa.",
    };
  }

  return { payload, error: null };
}

/**
 * Builds a dynamic QRIS payload for an integer Rupiah amount.
 * Returns null if the static payload or amount is invalid.
 */
export function buildDynamicQrisPayload(
  staticPayload: string,
  amount: number,
): string | null {
  const { payload } = validateStaticQrisPayload(staticPayload);
  if (!payload) return null;

  const rounded = Math.round(amount);
  if (!Number.isFinite(amount) || rounded <= 0) return null;
  if (Math.abs(amount - rounded) > 0.0001) return null;

  const amountText = String(rounded);
  if (amountText.length > 13) return null;

  const tags = parseQrisTags(payload);
  if (!tags) return null;

  const dynamicTags = [
    ...tags.filter(
      (item) => item.tag !== "01" && item.tag !== "54" && item.tag !== "63",
    ),
    { tag: "01", value: "12" },
    { tag: "54", value: amountText },
  ].sort((a, b) => Number(a.tag) - Number(b.tag));

  let body = "";
  for (const item of dynamicTags) {
    const length = item.value.length;
    if (length <= 0 || length > 99) return null;
    body += `${item.tag}${String(length).padStart(2, "0")}${item.value}`;
  }

  const withoutCrc = `${body}6304`;
  return `${withoutCrc}${crc16CcittFalse(withoutCrc)}`;
}
