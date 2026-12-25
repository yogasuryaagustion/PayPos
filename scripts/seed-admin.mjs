// Creates the first administrator account.
// Usage: node scripts/seed-admin.mjs
// Reads credentials from .env.local.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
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

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const email = env.SEED_ADMIN_EMAIL || "admin@paypos.id";
const password = env.SEED_ADMIN_PASSWORD;

if (!url || !serviceKey || !password) {
  console.error("Missing Supabase or seed admin values in .env.local");
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Find an existing account with this email.
const { data: list, error: listError } = await supabase.auth.admin.listUsers({
  page: 1,
  perPage: 1000,
});
if (listError) {
  console.error("listUsers failed:", listError.message);
  process.exit(1);
}

let user = list.users.find(
  (u) => u.email?.toLowerCase() === email.toLowerCase(),
);
let created = false;

if (!user) {
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Administrator" },
  });
  if (error) {
    console.error("createUser failed:", error.message);
    process.exit(1);
  }
  user = data.user;
  created = true;
  console.log("Created admin user:", email);
} else {
  console.log("Admin user already exists:", email);
}

// The signup trigger assigns "kasir"; switch this account to "admin".
const { error: roleError } = await supabase
  .from("user_roles")
  .upsert({ user_id: user.id, role_id: "admin" }, { onConflict: "user_id,role_id" });
if (roleError) {
  console.error("assign role failed:", roleError.message);
  process.exit(1);
}

const { error: removeError } = await supabase
  .from("user_roles")
  .delete()
  .eq("user_id", user.id)
  .neq("role_id", "admin");
if (removeError) {
  console.error("cleanup role failed:", removeError.message);
  process.exit(1);
}

if (created) {
  const { error: flagError } = await supabase
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", user.id);
  if (flagError) {
    console.error("set password change flag failed:", flagError.message);
    process.exit(1);
  }
}

console.log(
  created
    ? "Admin account is ready. Change the password on first sign-in."
    : "Admin account is ready.",
);
