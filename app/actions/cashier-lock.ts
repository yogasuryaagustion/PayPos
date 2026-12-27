"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { setTabletLocked } from "@/lib/auth/lock";
import { PERMISSIONS } from "@/lib/auth/permissions";
import {
  hashPin,
  isValidPinFormat,
  pinStrengthError,
  verifyPin,
} from "@/lib/auth/pin";
import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PinFormState = { error?: string };
export type PinActionResult = { error?: string };

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MS = 5 * 60 * 1000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const setPinSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, { error: "Kata sandi saat ini wajib diisi." }),
    pin: z.string(),
    confirmPin: z.string().min(1, { error: "Ulangi PIN wajib diisi." }),
  })
  .refine((data) => data.pin === data.confirmPin, {
    error: "Ulangi PIN harus sama dengan PIN baru.",
    path: ["confirmPin"],
  });

const unlockSchema = z.object({
  pin: z.string().refine(isValidPinFormat, {
    error: "PIN harus 4–6 digit angka.",
  }),
});

const switchSchema = z.object({
  userId: z.string().regex(UUID_RE, { error: "Kasir tujuan tidak valid." }),
  pin: z.string().refine(isValidPinFormat, {
    error: "PIN harus 4–6 digit angka.",
  }),
});

type AdminClient = ReturnType<typeof createAdminClient>;

type TargetProfile = {
  id: string;
  full_name: string;
  email: string | null;
};

type PinVerification =
  | { ok: true; profile: TargetProfile }
  | { ok: false; error: string };

async function userHasPermission(
  admin: AdminClient,
  userId: string,
  permission: string,
) {
  const { data: roles } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);
  const roleIds = (roles ?? [])
    .map((row) => row.role_id as string)
    .filter(Boolean);
  if (roleIds.length === 0) return false;

  const { data: permissions } = await admin
    .from("role_permissions")
    .select("permission_id")
    .in("role_id", roleIds)
    .eq("permission_id", permission)
    .limit(1);
  return (permissions ?? []).length > 0;
}

async function verifyPinForUser(
  admin: AdminClient,
  userId: string,
  pin: string,
): Promise<PinVerification> {
  const [{ data: profile }, { data: pinRow }] = await Promise.all([
    admin
      .from("profiles")
      .select("id, full_name, email, is_active, must_change_password")
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("cashier_pins")
      .select("user_id, pin_hash, failed_attempts, locked_until")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (
    !profile ||
    profile.is_active === false ||
    profile.must_change_password
  ) {
    return { ok: false, error: "Akun ini tidak dapat dipakai di kasir." };
  }

  if (!pinRow) {
    return {
      ok: false,
      error:
        "PIN belum diatur untuk akun ini. Masuk dengan email dan kata sandi untuk mengatur PIN.",
    };
  }

  const now = Date.now();
  const lockedUntil = pinRow.locked_until
    ? new Date(pinRow.locked_until as string)
    : null;
  if (lockedUntil && lockedUntil.getTime() > now) {
    const minutes = Math.max(
      1,
      Math.ceil((lockedUntil.getTime() - now) / 60_000),
    );
    return {
      ok: false,
      error: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${minutes} menit.`,
    };
  }

  const attempts = Number(pinRow.failed_attempts ?? 0);
  if (!verifyPin(pin, String(pinRow.pin_hash ?? ""))) {
    const nextAttempts = attempts + 1;
    const shouldLock = nextAttempts >= MAX_PIN_ATTEMPTS;
    const nextLockedUntil = shouldLock
      ? new Date(now + PIN_LOCK_MS).toISOString()
      : null;
    await admin
      .from("cashier_pins")
      .update({
        failed_attempts: shouldLock ? 0 : nextAttempts,
        locked_until: nextLockedUntil,
      })
      .eq("user_id", userId);

    return {
      ok: false,
      error: shouldLock
        ? "Terlalu banyak percobaan PIN salah. Coba lagi dalam 5 menit."
        : `PIN salah. Sisa ${MAX_PIN_ATTEMPTS - nextAttempts} percobaan.`,
    };
  }

  // Always clear failed attempts after a correct PIN so a stale read cannot
  // leave a counter or lock behind.
  await admin
    .from("cashier_pins")
    .update({ failed_attempts: 0, locked_until: null })
    .eq("user_id", userId);

  const email = (profile.email as string | null) ?? null;
  return {
    ok: true,
    profile: {
      id: profile.id as string,
      full_name: (profile.full_name as string) || "",
      email,
    },
  };
}

export async function setCashierPin(
  _prev: PinFormState,
  formData: FormData,
): Promise<PinFormState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.posUse)) {
    return { error: "Anda tidak punya akses untuk mengatur PIN kasir." };
  }

  const parsed = setPinSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    pin: String(formData.get("pin") ?? "").trim(),
    confirmPin: String(formData.get("confirmPin") ?? "").trim(),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  const strengthError = pinStrengthError(parsed.data.pin);
  if (strengthError) {
    return { error: strengthError };
  }

  const email = session.profile.email ?? session.user.email;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!email || !url || !key) {
    return { error: "Data akun belum lengkap. Hubungi administrator." };
  }

  // Verify the current password in a separate client so the active session
  // cookies are not replaced.
  const verifier = createSupabaseClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  const { error: verifyError } = await verifier.auth.signInWithPassword({
    email,
    password: parsed.data.currentPassword,
  });
  if (verifyError) {
    return { error: "Kata sandi saat ini salah." };
  }
  await verifier.auth.signOut({ scope: "local" }).catch(() => undefined);

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("cashier_pins")
    .select("user_id")
    .eq("user_id", session.user.id)
    .maybeSingle();

  const { error: saveError } = await admin.from("cashier_pins").upsert(
    {
      user_id: session.user.id,
      pin_hash: hashPin(parsed.data.pin),
      failed_attempts: 0,
      locked_until: null,
    },
    { onConflict: "user_id" },
  );
  if (saveError) {
    return { error: "Gagal menyimpan PIN. Coba lagi." };
  }

  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `PIN kasir ${existing ? "diubah" : "diatur"} untuk ${actorLabel(session.profile)}.`,
    entityType: "cashier_pin",
    entityLabel: session.profile.email || actorLabel(session.profile),
    details: { userId: session.user.id, changed: Boolean(existing) },
  });

  revalidatePath("/kasir");
  revalidatePath("/atur-pin");
  redirect(
    `/kasir?ok=${encodeURIComponent(
      existing
        ? "PIN kasir berhasil diubah."
        : "PIN kasir aktif. Layar kasir bisa dikunci dan kasir bisa diganti cepat.",
    )}`,
  );
}

export async function lockCashierScreen() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.permissions.includes(PERMISSIONS.posUse)) {
    redirect("/dashboard?denied=1");
  }

  const admin = createAdminClient();
  const { data: pinRow } = await admin
    .from("cashier_pins")
    .select("user_id")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (!pinRow) {
    redirect("/atur-pin");
  }

  await setTabletLocked(true);
  redirect("/kunci");
}

export async function unlockCashierScreen(
  input: { pin: string },
): Promise<PinActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.permissions.includes(PERMISSIONS.posUse)) {
    return { error: "Akun ini tidak punya akses kasir." };
  }

  const parsed = unlockSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "PIN tidak valid." };
  }

  const admin = createAdminClient();
  const check = await verifyPinForUser(
    admin,
    session.user.id,
    parsed.data.pin,
  );
  if (!check.ok) {
    return { error: check.error };
  }

  await setTabletLocked(false);
  redirect("/kasir");
}

export async function switchCashierWithPin(input: {
  userId: string;
  pin: string;
}): Promise<PinActionResult> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.permissions.includes(PERMISSIONS.posUse)) {
    return { error: "Akun ini tidak punya akses kasir." };
  }

  const parsed = switchSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  const admin = createAdminClient();
  const { userId } = parsed.data;

  if (userId === session.user.id) {
    const check = await verifyPinForUser(admin, userId, parsed.data.pin);
    if (!check.ok) return { error: check.error };
    await setTabletLocked(false);
    redirect("/kasir");
  }

  const allowed = await userHasPermission(admin, userId, PERMISSIONS.posUse);
  if (!allowed) {
    return { error: "Akun ini tidak bisa dipakai di kasir." };
  }

  const check = await verifyPinForUser(admin, userId, parsed.data.pin);
  if (!check.ok) {
    return { error: check.error };
  }

  let email = check.profile.email;
  if (!email) {
    const { data: targetAuth } = await admin.auth.admin.getUserById(userId);
    email = targetAuth?.user?.email ?? null;
  }
  if (!email) {
    return {
      error: "Email akun kasir tidak ditemukan. Hubungi administrator.",
    };
  }

  const { data: linkData, error: linkError } =
    await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    return { error: "Gagal menyiapkan sesi kasir baru. Coba lagi." };
  }

  // Replace the current browser session with the target cashier session.
  const supabase = await createClient();
  const { data: verified, error: verifyError } =
    await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" });
  if (verifyError || !verified.session) {
    return { error: "Gagal berpindah kasir. Coba lagi." };
  }

  await setTabletLocked(false);

  const fromName = actorLabel(session.profile);
  const toName = check.profile.full_name || email || "Kasir";
  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: fromName,
    reason: `Ganti kasir cepat dengan PIN: ${fromName} → ${toName}.`,
    entityType: "cashier_lock",
    entityLabel: toName,
    details: { fromUserId: session.user.id, toUserId: userId },
  });

  revalidatePath("/kasir");
  redirect("/kasir");
}
