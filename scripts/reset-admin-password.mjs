// Resets the password of an existing admin account with the service role key.
// Usage: node scripts/reset-admin-password.mjs
// Optional: node scripts/reset-admin-password.mjs --email=admin@paypos.id
// Reads Supabase credentials from .env.local. Asks for the new password in
// the terminal without showing it. The account must change it again on the
// next sign-in.

import { readFileSync } from "node:fs";
import readline from "node:readline";
import { createClient } from "@supabase/supabase-js";

const DEFAULT_ADMIN_EMAIL = "admin@paypos.id";
const DEFAULT_INITIAL_PASSWORD = "PayPos2026!admin";

function loadEnv() {
  let raw;
  try {
    raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
  } catch {
    throw new Error("File .env.local tidak ditemukan di folder proyek.");
  }
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const i = line.indexOf("=");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    const value = line
      .slice(i + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    env[key] = value;
  }
  return env;
}

function readArg(name) {
  const prefix = `--${name}=`;
  const arg = process.argv.slice(2).find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

function askHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(
        new Error(
          "Jalankan skrip ini di terminal interaktif, atau isi NEW_ADMIN_PASSWORD.",
        ),
      );
      return;
    }
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    let muted = false;
    let answered = false;
    const write = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (text) => {
      if (!muted) write(text);
    };
    rl.on("SIGINT", () => {
      muted = false;
      write("\n");
      rl.close();
    });
    rl.on("close", () => {
      if (!answered) reject(new Error("Dibatalkan. Tidak ada perubahan."));
    });
    rl.question(question, (answer) => {
      answered = true;
      muted = false;
      write("\n");
      rl.close();
      resolve(answer);
    });
    muted = true;
  });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

let env;
try {
  env = loadEnv();
} catch (error) {
  fail(error instanceof Error ? error.message : "Gagal membaca .env.local.");
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  fail("NEXT_PUBLIC_SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY kosong di .env.local");
}

const email = (
  readArg("email") ||
  env.SEED_ADMIN_EMAIL ||
  DEFAULT_ADMIN_EMAIL
).trim();

let password = process.env.NEW_ADMIN_PASSWORD;
if (!password) {
  try {
    password = await askHidden(`Kata sandi baru untuk ${email}: `);
    const confirm = await askHidden("Ulangi kata sandi baru: ");
    if (password !== confirm) {
      fail("Kata sandi baru tidak sama. Tidak ada perubahan.");
    }
  } catch (error) {
    fail(error instanceof Error ? error.message : "Gagal membaca kata sandi.");
  }
}

if (password.length < 8) {
  fail("Kata sandi baru minimal 8 karakter.");
}
if (password.length > 72) {
  fail("Kata sandi baru maksimal 72 karakter.");
}
if (password === DEFAULT_INITIAL_PASSWORD) {
  fail("Kata sandi baru tidak boleh sama dengan kata sandi bawaan.");
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const PAGE_SIZE = 1000;
const MAX_PAGES = 20;
let user = null;
for (let page = 1; page <= MAX_PAGES; page++) {
  const { data: list, error: listError } =
    await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
  if (listError) {
    fail(`Gagal membaca daftar pengguna: ${listError.message}`);
  }
  user = list.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase(),
  );
  if (user || list.users.length < PAGE_SIZE) break;
}
if (!user) {
  fail(`Akun dengan email ${email} tidak ditemukan.`);
}

const { error: updateError } = await supabase.auth.admin.updateUserById(
  user.id,
  { password },
);
if (updateError) {
  fail(`Gagal mengubah kata sandi: ${updateError.message}`);
}

const { error: flagError } = await supabase
  .from("profiles")
  .update({ must_change_password: true })
  .eq("id", user.id);
if (flagError) {
  console.error(
    `Kata sandi berhasil diubah, tetapi status wajib ganti gagal disimpan: ${flagError.message}`,
  );
  console.error("Masuk dengan kata sandi baru, lalu ubah lagi dari menu Ganti kata sandi.");
  process.exit(1);
}

console.log(`Kata sandi ${email} berhasil direset.`);
console.log("Pengguna wajib mengganti kata sandi saat masuk berikutnya.");
console.log("Keluar dari perangkat lain yang masih memakai akun ini, lalu masuk lagi.");
