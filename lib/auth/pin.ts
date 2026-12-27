import "server-only";

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const PIN_RE = /^\d{4,6}$/;
const KEY_LENGTH = 32;
const SEQUENCES = ["0123456789", "9876543210"];

export function isValidPinFormat(pin: string) {
  return PIN_RE.test(pin);
}

export function pinStrengthError(pin: string): string | null {
  if (!isValidPinFormat(pin)) {
    return "PIN harus 4–6 digit angka.";
  }
  if (/^(\d)\1+$/.test(pin)) {
    return "PIN tidak boleh memakai angka yang sama semua.";
  }
  if (SEQUENCES.some((sequence) => sequence.includes(pin))) {
    return "PIN tidak boleh berurutan, misalnya 1234 atau 9876.";
  }
  return null;
}

export function hashPin(pin: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPin(pin: string, stored: string) {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[1], "hex");
    const expected = Buffer.from(parts[2], "hex");
    if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;
    const actual = scryptSync(pin, salt, expected.length);
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
