// Sends automatic owner alerts to a Telegram bot chat.
// Usage:
//   node scripts/owner-alerts.mjs          Run the alert checks once
//   node scripts/owner-alerts.mjs --test   Send a test message to the chat
//
// Reads settings from process environment, then ENV_FILE, .env.production,
// or .env.local. See deploy/alerts/README.md.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(SCRIPT_DIR, "..");
const TIME_ZONE = "Asia/Jakarta";
const RUPIAH_FORMAT = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 0,
});
const QUANTITY_FORMAT = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 3,
});

export function parseEnvFile(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 0) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    value = value.replace(/^(['"])(.*)\1$/, "$2");
    env[key] = value;
  }
  return env;
}

export function loadEnvironment(processEnv = process.env) {
  const explicit = String(processEnv.ENV_FILE ?? "").trim();
  const candidates = explicit
    ? [resolve(explicit)]
    : [
        resolve(ROOT_DIR, ".env.production"),
        resolve(ROOT_DIR, ".env.local"),
      ];
  let fileEnv = {};
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      fileEnv = parseEnvFile(candidate);
      break;
    }
  }
  return { ...fileEnv, ...processEnv };
}

function intSetting(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const parsed = Number.parseInt(text, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

export function parseConfig(env) {
  const rawLowStockTime = String(
    env.OWNER_ALERT_LOW_STOCK_TIME ?? "08:00",
  ).trim();
  let lowStockTime = rawLowStockTime;
  if (rawLowStockTime === "" || rawLowStockTime.toLowerCase() === "off") {
    lowStockTime = null;
  } else if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(lowStockTime)) {
    throw new Error(
      "OWNER_ALERT_LOW_STOCK_TIME harus berformat HH:MM (contoh 08:00) atau kosong.",
    );
  }
  return {
    supabaseUrl: String(env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim(),
    supabaseKey: String(env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim(),
    telegramToken: String(env.TELEGRAM_BOT_TOKEN ?? "").trim(),
    telegramChatId: String(env.TELEGRAM_CHAT_ID ?? "").trim(),
    lookbackHours: intSetting(env.OWNER_ALERT_LOOKBACK_HOURS, 48, {
      min: 1,
      max: 168,
    }),
    cashVarianceRp: intSetting(env.OWNER_ALERT_CASH_VARIANCE_RP, 10000),
    refundMinRp: intSetting(env.OWNER_ALERT_REFUND_MIN_RP, 50000),
    refundDailyCount: intSetting(env.OWNER_ALERT_REFUND_DAILY_COUNT, 3),
    discountMinRp: intSetting(env.OWNER_ALERT_DISCOUNT_MIN_RP, 100000),
    discountPercent: intSetting(env.OWNER_ALERT_DISCOUNT_PERCENT, 30),
    lowStockTime,
  };
}

export async function sendTelegramMessage({
  token,
  chatId,
  text,
  fetchImpl = fetch,
}) {
  if (!token || !chatId) {
    throw new Error("TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID wajib diisi.");
  }
  const safeText =
    text.length > 4000 ? `${text.slice(0, 3990)}\n...` : text;
  const response = await fetchImpl(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: safeText,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(15000),
    },
  );
  let result = null;
  try {
    result = await response.json();
  } catch {
    result = null;
  }
  if (!response.ok || !result?.ok) {
    const description =
      typeof result?.description === "string"
        ? result.description.slice(0, 200)
        : `HTTP ${response.status}`;
    throw new Error(`Telegram menolak pesan: ${description}`);
  }
}

export function formatRupiah(value) {
  return `Rp ${RUPIAH_FORMAT.format(Number(value) || 0)}`;
}

function formatQuantity(value) {
  return QUANTITY_FORMAT.format(Number(value) || 0);
}

function wibDateKey(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function wibTime(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.hour}:${parts.minute}`;
}

function wibDayRange(date) {
  const key = wibDateKey(date);
  return {
    key,
    startIso: `${key}T00:00:00+07:00`,
    endIso: `${key}T23:59:59.999+07:00`,
  };
}

function formatWibDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${formatted} WIB`;
}

function differenceLabel(difference) {
  if (difference === 0) return "Pas";
  return difference > 0
    ? `Lebih ${formatRupiah(difference)}`
    : `Kurang ${formatRupiah(Math.abs(difference))}`;
}

function checkError(error, label) {
  if (error) {
    throw new Error(`Gagal membaca ${label}: ${error.message ?? error}`);
  }
}

function stockLevel(stock, minStock) {
  if (stock <= 0) return "out";
  if (stock <= minStock) return "low";
  return "ok";
}

async function getStoreName(supabase) {
  const { data, error } = await supabase
    .from("store_settings")
    .select("store_name")
    .eq("id", 1)
    .maybeSingle();
  checkError(error, "pengaturan toko");
  const name = data?.store_name;
  return typeof name === "string" && name.trim() ? name.trim() : "PayPos";
}

async function cleanupAlertLog(supabase, now) {
  const staleClaim = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const oldLog = new Date(
    now.getTime() - 90 * 24 * 60 * 60 * 1000,
  ).toISOString();
  const { error: staleError } = await supabase
    .from("owner_alert_log")
    .delete()
    .is("sent_at", null)
    .lt("created_at", staleClaim);
  checkError(staleError, "log alert lama");
  const { error: oldError } = await supabase
    .from("owner_alert_log")
    .delete()
    .lt("created_at", oldLog);
  checkError(oldError, "log alert lama");
}

async function deliverAlert({
  supabase,
  sendMessage,
  alertType,
  dedupeKey,
  referenceId = null,
  text,
  nowIso,
}) {
  const { data: claim, error } = await supabase
    .from("owner_alert_log")
    .insert({
      alert_type: alertType,
      dedupe_key: dedupeKey,
      reference_id: referenceId,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return false;
    throw new Error(`Gagal mencatat alert ${alertType}: ${error.message}`);
  }
  let sent = false;
  try {
    await sendMessage(text);
    sent = true;
    const { error: updateError } = await supabase
      .from("owner_alert_log")
      .update({ sent_at: nowIso })
      .eq("id", claim.id);
    if (updateError) {
      throw new Error(
        `Gagal menandai alert ${alertType} terkirim: ${updateError.message}`,
      );
    }
  } catch (caught) {
    if (!sent) {
      await supabase
        .from("owner_alert_log")
        .delete()
        .eq("id", claim.id);
    }
    throw caught;
  }
  return true;
}

async function fetchPaymentsByOrder(supabase, orderIds) {
  const totals = new Map();
  for (let index = 0; index < orderIds.length; index += 100) {
    const chunk = orderIds.slice(index, index + 100);
    const { data, error } = await supabase
      .from("order_payments")
      .select("order_id, amount, payment_method")
      .in("order_id", chunk);
    checkError(error, "pembayaran pesanan");
    for (const row of data ?? []) {
      const orderId = String(row.order_id ?? "");
      const entry = totals.get(orderId) ?? { cash: 0, qris: 0 };
      const amount = Number(row.amount ?? 0);
      if (row.payment_method === "qris") entry.qris += amount;
      else entry.cash += amount;
      totals.set(orderId, entry);
    }
  }
  return totals;
}

async function buildCashSessionSummary(supabase, session) {
  const [{ data: orders, error: ordersError }, { data: movements, error: movementsError }] =
    await Promise.all([
      supabase
        .from("orders")
        .select("id, total, status")
        .eq("cash_session_id", session.id),
      supabase
        .from("cash_movements")
        .select("movement_type, amount")
        .eq("cash_session_id", session.id),
    ]);
  checkError(ordersError, "pesanan sesi kas");
  checkError(movementsError, "pergerakan kas");

  const validOrders = (orders ?? []).filter(
    (order) => order.status !== "cancelled" && order.status !== "refunded",
  );
  const orderIds = validOrders
    .map((order) => String(order.id ?? ""))
    .filter(Boolean);
  const payments = await fetchPaymentsByOrder(supabase, orderIds);
  let cashSales = 0;
  let qrisSales = 0;
  for (const orderId of orderIds) {
    const entry = payments.get(orderId);
    if (!entry) continue;
    cashSales += entry.cash;
    qrisSales += entry.qris;
  }
  let cashIn = 0;
  let cashOut = 0;
  let deposit = 0;
  for (const row of movements ?? []) {
    const amount = Number(row.amount ?? 0);
    if (row.movement_type === "in") cashIn += amount;
    else if (row.movement_type === "out") cashOut += amount;
    else if (row.movement_type === "deposit") deposit += amount;
  }
  const movementNet = cashIn - cashOut - deposit;
  const openingCash = Number(session.opening_cash ?? 0);
  const expectedCash = openingCash + cashSales + movementNet;
  const closingCash = Number(session.closing_cash ?? 0);
  return {
    orderCount: validOrders.length,
    salesTotal: validOrders.reduce(
      (sum, order) => sum + Number(order.total ?? 0),
      0,
    ),
    cashSales,
    qrisSales,
    cashIn,
    cashOut,
    deposit,
    openingCash,
    expectedCash,
    closingCash,
    difference: closingCash - expectedCash,
  };
}

function buildClosingMessage(storeName, session, summary) {
  const lines = [
    `Ringkasan tutup kasir — ${storeName}`,
    `Waktu: ${formatWibDateTime(session.closed_at)}`,
    `Ditutup oleh: ${session.closed_by_name || session.opened_by_name || "Kasir"}`,
    `Transaksi: ${summary.orderCount} pesanan`,
    `Penjualan: ${formatRupiah(summary.salesTotal)} (Tunai ${formatRupiah(summary.cashSales)}, QRIS ${formatRupiah(summary.qrisSales)})`,
    `Modal awal: ${formatRupiah(summary.openingCash)}`,
  ];
  if (summary.cashIn > 0) lines.push(`Kas masuk: ${formatRupiah(summary.cashIn)}`);
  if (summary.cashOut > 0) lines.push(`Kas keluar: ${formatRupiah(summary.cashOut)}`);
  if (summary.deposit > 0) lines.push(`Setoran: ${formatRupiah(summary.deposit)}`);
  lines.push(
    `Uang seharusnya: ${formatRupiah(summary.expectedCash)}`,
    `Uang fisik: ${formatRupiah(summary.closingCash)}`,
    `Selisih: ${differenceLabel(summary.difference)}`,
  );
  if (session.notes) lines.push(`Catatan: ${session.notes}`);
  return lines.join("\n");
}

function buildVarianceMessage(storeName, session, summary, threshold) {
  return [
    `PERINGATAN selisih kas — ${storeName}`,
    `Waktu: ${formatWibDateTime(session.closed_at)}`,
    `Ditutup oleh: ${session.closed_by_name || session.opened_by_name || "Kasir"}`,
    `Uang seharusnya: ${formatRupiah(summary.expectedCash)}`,
    `Uang fisik: ${formatRupiah(summary.closingCash)}`,
    `Selisih: ${differenceLabel(summary.difference)} (batas ${formatRupiah(threshold)})`,
    session.notes ? `Catatan: ${session.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildRefundMessage(storeName, refund) {
  return [
    `Refund tidak biasa — ${storeName}`,
    `Pesanan ${refund.order_number || "-"} direfund ${formatRupiah(refund.amount)}.`,
    `Oleh: ${refund.actor_name || "Pengguna"}`,
    `Alasan: ${refund.reason || "-"}`,
    `Waktu: ${formatWibDateTime(refund.created_at)}`,
  ].join("\n");
}

function buildRefundCountMessage(storeName, dateKey, refunds, limit) {
  const total = refunds.reduce(
    (sum, refund) => sum + Number(refund.amount ?? 0),
    0,
  );
  return [
    `Refund tidak biasa — ${storeName}`,
    `Hari ini (${dateKey}) ada ${refunds.length} refund dengan total ${formatRupiah(total)}.`,
    `Batas peringatan: lebih dari ${limit} refund per hari.`,
  ].join("\n");
}

function buildDiscountMessage(storeName, order) {
  const subtotal = Number(order.subtotal ?? 0);
  const discount = Number(order.discount_amount ?? 0);
  const percent = subtotal > 0 ? (discount / subtotal) * 100 : 0;
  const typeLabel =
    order.discount_type === "manual"
      ? "Diskon manual"
      : order.discount_type === "voucher"
        ? `Voucher ${order.voucher_code || ""}`.trim()
        : "Diskon";
  const lines = [
    `Diskon tidak biasa — ${storeName}`,
    `Pesanan ${order.order_number || "-"}: ${formatRupiah(discount)} (${percent.toFixed(1)}% dari subtotal ${formatRupiah(subtotal)}).`,
    `Jenis: ${typeLabel}`,
    `Kasir: ${order.cashier_name || "-"}`,
  ];
  if (order.discount_approved_by_name) {
    lines.push(`Disetujui oleh: ${order.discount_approved_by_name}`);
  }
  if (order.discount_reason) lines.push(`Alasan: ${order.discount_reason}`);
  lines.push(`Waktu: ${formatWibDateTime(order.created_at)}`);
  return lines.join("\n");
}

function buildLowStockMessage(storeName, items) {
  const sorted = [...items].sort((a, b) => {
    if (a.level !== b.level) return a.level === "out" ? -1 : 1;
    return a.stock - b.stock;
  });
  const lines = [
    `Stok menipis — ${storeName}`,
    `${sorted.length} bahan perlu diisi:`,
  ];
  for (const item of sorted.slice(0, 25)) {
    lines.push(
      `- ${item.name} (${item.level === "out" ? "Habis" : "Menipis"}): ${formatQuantity(item.stock)} ${item.unit} (minimum ${formatQuantity(item.minStock)} ${item.unit})`,
    );
  }
  if (sorted.length > 25) {
    lines.push(`- dan ${sorted.length - 25} bahan lain`);
  }
  return lines.join("\n");
}

export async function runOwnerAlerts({
  supabase,
  config,
  now = new Date(),
  sendMessage,
  log = console.log,
}) {
  const nowIso = now.toISOString();
  const sinceIso = new Date(
    now.getTime() - config.lookbackHours * 60 * 60 * 1000,
  ).toISOString();
  const today = wibDayRange(now);
  let sent = 0;

  await cleanupAlertLog(supabase, now);
  const storeName = await getStoreName(supabase);

  async function send(alertType, dedupeKey, referenceId, text) {
    const delivered = await deliverAlert({
      supabase,
      sendMessage,
      alertType,
      dedupeKey,
      referenceId,
      text,
      nowIso,
    });
    if (delivered) {
      sent += 1;
      log(`Alert terkirim: ${alertType} (${dedupeKey})`);
    }
  }

  // 1. Ringkasan tutup kasir and cash variance.
  const { data: sessions, error: sessionsError } = await supabase
    .from("cash_sessions")
    .select(
      "id, opened_by_name, opened_at, opening_cash, closed_by_name, closed_at, closing_cash, notes, status",
    )
    .eq("status", "closed")
    .gte("closed_at", sinceIso)
    .order("closed_at", { ascending: true })
    .limit(100);
  checkError(sessionsError, "sesi kas");

  for (const session of sessions ?? []) {
    const summary = await buildCashSessionSummary(supabase, session);
    await send(
      "cash_close",
      `cash-close:${session.id}`,
      String(session.id),
      buildClosingMessage(storeName, session, summary),
    );
    if (Math.abs(summary.difference) > config.cashVarianceRp) {
      await send(
        "cash_variance",
        `cash-variance:${session.id}`,
        String(session.id),
        buildVarianceMessage(
          storeName,
          session,
          summary,
          config.cashVarianceRp,
        ),
      );
    }
  }

  // 2. Unusual refunds: large individual refunds and too many refunds today.
  const { data: refunds, error: refundsError } = await supabase
    .from("order_audit_logs")
    .select("id, order_number, amount, reason, actor_name, created_at")
    .eq("action", "refund")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: true })
    .limit(200);
  checkError(refundsError, "refund");

  for (const refund of refunds ?? []) {
    const amount = Number(refund.amount ?? 0);
    if (config.refundMinRp > 0 && amount >= config.refundMinRp) {
      await send(
        "refund",
        `refund:${refund.id}`,
        String(refund.id),
        buildRefundMessage(storeName, refund),
      );
    }
  }

  const { data: todayRefunds, error: todayRefundsError } = await supabase
    .from("order_audit_logs")
    .select("amount")
    .eq("action", "refund")
    .gte("created_at", today.startIso)
    .lte("created_at", today.endIso)
    .limit(1000);
  checkError(todayRefundsError, "refund hari ini");
  if (
    config.refundDailyCount > 0 &&
    (todayRefunds ?? []).length > config.refundDailyCount
  ) {
    await send(
      "refund_count",
      `refund-count:${today.key}`,
      today.key,
      buildRefundCountMessage(
        storeName,
        today.key,
        todayRefunds ?? [],
        config.refundDailyCount,
      ),
    );
  }

  // 3. Unusual discounts (manual or voucher) by amount or percentage.
  const { data: discountedOrders, error: discountsError } = await supabase
    .from("orders")
    .select(
      "id, order_number, subtotal, discount_amount, discount_type, voucher_code, discount_reason, discount_approved_by_name, cashier_name, status, created_at",
    )
    .gte("created_at", sinceIso)
    .gt("discount_amount", 0)
    .order("created_at", { ascending: true })
    .limit(200);
  checkError(discountsError, "diskon");

  for (const order of discountedOrders ?? []) {
    if (order.status === "cancelled" || order.status === "refunded") continue;
    const subtotal = Number(order.subtotal ?? 0);
    const discount = Number(order.discount_amount ?? 0);
    const percent = subtotal > 0 ? (discount / subtotal) * 100 : 0;
    const unusual =
      (config.discountMinRp > 0 && discount >= config.discountMinRp) ||
      (config.discountPercent > 0 && percent >= config.discountPercent);
    if (!unusual) continue;
    await send(
      "discount",
      `discount:${order.id}`,
      String(order.id),
      buildDiscountMessage(storeName, order),
    );
  }

  // 4. Daily low-stock digest after the configured morning time.
  if (config.lowStockTime && wibTime(now) >= config.lowStockTime) {
    const { data: inventory, error: inventoryError } = await supabase
      .from("inventory_items")
      .select("id, name, unit, stock, min_stock")
      .eq("is_active", true)
      .order("name", { ascending: true })
      .limit(500);
    checkError(inventoryError, "stok bahan");

    const lowItems = (inventory ?? [])
      .map((row) => {
        const stock = Number(row.stock ?? 0);
        const minStock = Number(row.min_stock ?? 0);
        return {
          name: String(row.name ?? "Bahan"),
          unit: String(row.unit ?? ""),
          stock,
          minStock,
          level: stockLevel(stock, minStock),
        };
      })
      .filter((item) => item.level !== "ok");

    if (lowItems.length > 0) {
      await send(
        "low_stock",
        `low-stock:${today.key}`,
        today.key,
        buildLowStockMessage(storeName, lowItems),
      );
    }
  }

  return { sent };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const env = loadEnvironment();
  const config = parseConfig(env);

  if (args.has("--test")) {
    await sendTelegramMessage({
      token: config.telegramToken,
      chatId: config.telegramChatId,
      text: "Tes peringatan PayPos berhasil. Chat ini akan menerima ringkasan tutup kasir, selisih kas, refund/diskon tidak biasa, stok menipis, dan backup gagal.",
    });
    console.log("Pesan tes terkirim.");
    return;
  }

  if (!config.supabaseUrl || !config.supabaseKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi.",
    );
  }
  if (!config.telegramToken || !config.telegramChatId) {
    throw new Error("TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID wajib diisi.");
  }

  const supabase = createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const result = await runOwnerAlerts({
    supabase,
    config,
    now: new Date(),
    sendMessage: (text) =>
      sendTelegramMessage({
        token: config.telegramToken,
        chatId: config.telegramChatId,
        text,
      }),
  });
  console.log(`Selesai. ${result.sent} alert terkirim.`);
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main().catch((error) => {
    console.error("Peringatan pemilik gagal:", error?.message ?? String(error));
    process.exitCode = 1;
  });
}
