import type { SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_STORE_NAME = "PayPos";
export const DEFAULT_RECEIPT_TEXT = "Terima kasih telah berkunjung.";

export type StoreSettings = {
  storeName: string;
  taxRate: number;
  serviceRate: number;
  receiptText: string;
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: DEFAULT_STORE_NAME,
  taxRate: 0,
  serviceRate: 0,
  receiptText: DEFAULT_RECEIPT_TEXT,
};

type StoreSettingsRow = {
  store_name?: unknown;
  tax_rate?: unknown;
  service_rate?: unknown;
  receipt_text?: unknown;
};

function clampRate(value: unknown) {
  const rate = Number(value ?? 0);
  if (!Number.isFinite(rate)) return 0;
  return Math.min(100, Math.max(0, rate));
}

/** Converts a database row into safe store settings with defaults. */
export function parseStoreSettings(row: unknown): StoreSettings {
  const data = (row ?? {}) as StoreSettingsRow;
  const name =
    typeof data.store_name === "string" ? data.store_name.trim() : "";

  return {
    storeName: name || DEFAULT_STORE_NAME,
    taxRate: clampRate(data.tax_rate),
    serviceRate: clampRate(data.service_rate),
    receiptText:
      typeof data.receipt_text === "string"
        ? data.receipt_text
        : DEFAULT_RECEIPT_TEXT,
  };
}

/** Reads the single store settings row; falls back to defaults if absent. */
export async function getStoreSettings(
  client: SupabaseClient,
): Promise<StoreSettings> {
  const { data } = await client
    .from("store_settings")
    .select("store_name, tax_rate, service_rate, receipt_text")
    .eq("id", 1)
    .maybeSingle();

  return parseStoreSettings(data);
}
