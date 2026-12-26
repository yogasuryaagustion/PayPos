// Validates environment variables before a production build or deploy.
// Usage: node scripts/check-production-env.mjs [path-to-env-file]
// Default file: .env.production

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const file = resolve(process.argv[2] || ".env.production");
const errors = [];
const warnings = [];

function loadFile(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const i = trimmed.indexOf("=");
    if (i < 0) continue;
    const key = trimmed.slice(0, i).trim();
    let value = trimmed.slice(i + 1).trim();
    value = value.replace(/^(['"])(.*)\1$/, "$2");
    env[key] = value;
  }
  return env;
}

if (!existsSync(file)) {
  console.error(`File environment tidak ditemukan: ${file}`);
  console.error("Salin .env.production.example menjadi .env.production lalu isi nilainya.");
  process.exit(1);
}

// Process environment overrides the file, matching how hosting platforms inject values.
const data = { ...loadFile(file), ...process.env };

function value(key) {
  return String(data[key] ?? "").trim();
}

const PLACEHOLDER_RE = /(<[^>]+>|your-|example|changeme|change-this|placeholder)/i;

function requireKey(key) {
  const v = value(key);
  if (!v) {
    errors.push(`${key} wajib diisi.`);
    return "";
  }
  if (PLACEHOLDER_RE.test(v)) {
    errors.push(`${key} masih berisi contoh/placeholder.`);
  }
  return v;
}

const siteUrl = requireKey("NEXT_PUBLIC_SITE_URL");
if (siteUrl) {
  try {
    const url = new URL(siteUrl);
    if (url.protocol !== "https:") {
      errors.push("NEXT_PUBLIC_SITE_URL wajib memakai https:// di produksi.");
    }
    if (["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
      errors.push("NEXT_PUBLIC_SITE_URL tidak boleh localhost di produksi.");
    }
    if (url.pathname !== "/" || url.search || url.hash) {
      warnings.push("NEXT_PUBLIC_SITE_URL sebaiknya hanya origin, tanpa path/query.");
    }
  } catch {
    errors.push("NEXT_PUBLIC_SITE_URL bukan URL yang valid.");
  }
}

const supabaseUrl = requireKey("NEXT_PUBLIC_SUPABASE_URL");
if (supabaseUrl) {
  try {
    const url = new URL(supabaseUrl);
    if (url.protocol !== "https:") {
      errors.push("NEXT_PUBLIC_SUPABASE_URL wajib memakai https://.");
    }
    if (url.hostname !== "localhost" && !url.hostname.endsWith(".supabase.co")) {
      warnings.push("NEXT_PUBLIC_SUPABASE_URL bukan domain *.supabase.co.");
    }
  } catch {
    errors.push("NEXT_PUBLIC_SUPABASE_URL bukan URL yang valid.");
  }
}

const publishable = requireKey("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
const serviceRole = requireKey("SUPABASE_SERVICE_ROLE_KEY");
if (publishable && serviceRole && publishable === serviceRole) {
  errors.push("SUPABASE_SERVICE_ROLE_KEY tidak boleh sama dengan publishable key.");
}
if (data.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
  errors.push("Jangan pernah memberi prefix NEXT_PUBLIC_ pada service-role key.");
}

const dbUrl = requireKey("SUPABASE_DB_URL");
if (dbUrl) {
  if (!/^postgres(ql)?:\/\//.test(dbUrl)) {
    errors.push("SUPABASE_DB_URL harus berupa connection string PostgreSQL.");
  }
  if (!dbUrl.includes("sslmode=require")) {
    errors.push("SUPABASE_DB_URL wajib berisi sslmode=require.");
  }
  if (dbUrl.includes(":6543/")) {
    errors.push("SUPABASE_DB_URL untuk backup harus memakai port session pooler 5432, bukan 6543.");
  }
}
requireKey("SUPABASE_DB_PASSWORD");

const encryptionKey = requireKey("NEXT_SERVER_ACTIONS_ENCRYPTION_KEY");
if (encryptionKey) {
  const bytes = Buffer.from(encryptionKey, "base64");
  if (![16, 24, 32].includes(bytes.length) || !/^[A-Za-z0-9+/]+={0,2}$/.test(encryptionKey)) {
    errors.push(
      "NEXT_SERVER_ACTIONS_ENCRYPTION_KEY harus base64 dari 16, 24, atau 32 byte (contoh: openssl rand -base64 32).",
    );
  }
}

if (data.SEED_ADMIN_PASSWORD) {
  warnings.push(
    "SEED_ADMIN_PASSWORD ada di environment ini. Hapus setelah akun admin dibuat; jangan dipakai di runtime produksi.",
  );
}

const summary = [
  ["NEXT_PUBLIC_SITE_URL", value("NEXT_PUBLIC_SITE_URL") || "(kosong)"],
  ["NEXT_PUBLIC_SUPABASE_URL", value("NEXT_PUBLIC_SUPABASE_URL") || "(kosong)"],
  ["SUPABASE_SERVICE_ROLE_KEY", value("SUPABASE_SERVICE_ROLE_KEY") ? "(terisi)" : "(kosong)"],
  ["SUPABASE_DB_URL", value("SUPABASE_DB_URL") ? "(terisi)" : "(kosong)"],
  ["NEXT_SERVER_ACTIONS_ENCRYPTION_KEY", encryptionKey ? "(terisi)" : "(kosong)"],
];

console.log(`Memeriksa environment produksi: ${file}`);
for (const [key, shown] of summary) {
  console.log(`  ${key}: ${shown}`);
}
for (const message of warnings) console.warn(`PERINGATAN: ${message}`);

if (errors.length > 0) {
  console.error(`\nGAGAL: ${errors.length} masalah ditemukan.`);
  for (const message of errors) console.error(`  - ${message}`);
  process.exit(1);
}

console.log("\nLULUS: environment produksi siap dipakai.");
