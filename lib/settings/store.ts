import type { SupabaseClient } from "@supabase/supabase-js";
import { validateStaticQrisPayload } from "@/lib/qris/emv";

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

const QRIS_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

/** Keeps only safe inline QRIS image data URLs from the database. */
export function parseQrisImage(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1_500_000) return null;
  return QRIS_DATA_URL_RE.test(value) ? value : null;
}

/** Keeps only a valid static QRIS payload from the database. */
export function parseQrisPayload(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return validateStaticQrisPayload(value).payload;
}

export type StoreQris = {
  image: string | null;
  payload: string | null;
};

/** Store settings plus QRIS data, read together in one query. */
export type StoreConfig = {
  settings: StoreSettings;
  qris: StoreQris;
};

/** Reads settings and QRIS data from store_settings with a single query. */
export async function getStoreConfig(
  client: SupabaseClient,
): Promise<StoreConfig> {
  const { data } = await client
    .from("store_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  const row = (data ?? {}) as {
    qris_image?: unknown;
    qris_payload?: unknown;
  };
  return {
    settings: parseStoreSettings(row),
    qris: {
      image: parseQrisImage(row.qris_image),
      payload: parseQrisPayload(row.qris_payload),
    },
  };
}

/** Reads the uploaded QRIS image and the static QRIS payload, if any. */
export async function getStoreQris(
  client: SupabaseClient,
): Promise<StoreQris> {
  return (await getStoreConfig(client)).qris;
}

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
