"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actorLabel, writeAuditLog } from "@/lib/audit/log";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { UUID_RE } from "@/lib/menu/format";
import { createAdminClient } from "@/lib/supabase/admin";

export type CreateUserState = { error?: string; success?: string };
export type ResetPasswordState = { error?: string; success?: string };

const ROLES = ["admin", "manager", "kasir", "kitchen"] as const;

const createUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, { error: "Nama minimal 2 karakter." })
    .max(80, { error: "Nama terlalu panjang." }),
  email: z.email({ error: "Email tidak valid." }),
  password: z
    .string()
    .min(8, { error: "Kata sandi minimal 8 karakter." })
    .max(72, { error: "Kata sandi terlalu panjang." }),
  roleId: z.enum(ROLES, { error: "Peran tidak dikenal." }),
});

const resetPasswordSchema = z
  .object({
    userId: z.string().regex(UUID_RE, { error: "Pengguna tidak valid." }),
    password: z
      .string()
      .min(8, { error: "Kata sandi sementara minimal 8 karakter." })
      .max(72, { error: "Kata sandi sementara terlalu panjang." }),
    confirmPassword: z
      .string()
      .min(1, { error: "Ulangi kata sandi sementara wajib diisi." }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    error: "Ulangi kata sandi sementara harus sama dengan kata sandi sementara.",
    path: ["confirmPassword"],
  });

function back(message: string, key: "ok" | "error" = "ok"): never {
  redirect(`/pengguna?${key}=${encodeURIComponent(message)}`);
}

export async function createUser(
  _prev: CreateUserState,
  formData: FormData,
): Promise<CreateUserState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.usersManage)) {
    return { error: "Anda tidak punya akses untuk menambah pengguna." };
  }

  const parsed = createUserSchema.safeParse({
    fullName: String(formData.get("fullName") ?? ""),
    email: String(formData.get("email") ?? "").toLowerCase(),
    password: String(formData.get("password") ?? ""),
    roleId: String(formData.get("roleId") ?? ""),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
  });

  if (error || !data.user) {
    const message = error?.message ?? "";
    if (/already|registered|exists/i.test(message)) {
      return { error: "Email sudah terdaftar." };
    }
    return { error: "Gagal membuat pengguna. Coba lagi." };
  }

  // The signup trigger assigns "kasir"; set the chosen role instead.
  await admin.from("user_roles").delete().eq("user_id", data.user.id);
  const [{ error: roleError }, { error: flagError }] = await Promise.all([
    admin.from("user_roles").insert({
      user_id: data.user.id,
      role_id: parsed.data.roleId,
    }),
    admin
      .from("profiles")
      .update({ must_change_password: true })
      .eq("id", data.user.id),
  ]);

  if (roleError) {
    return { error: "Pengguna dibuat, tetapi peran gagal disimpan." };
  }
  if (flagError) {
    return {
      error:
        "Pengguna dibuat, tetapi status wajib ganti sandi gagal disimpan. Reset sandi untuk mencoba lagi.",
    };
  }

  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Pengguna ${parsed.data.email} dibuat dengan peran ${parsed.data.roleId}.`,
    entityType: "user",
    entityLabel: parsed.data.email,
    details: {
      userId: data.user.id,
      email: parsed.data.email,
      fullName: parsed.data.fullName,
      roleId: parsed.data.roleId,
    },
  });

  revalidatePath("/pengguna");
  return {
    success: `Pengguna ${parsed.data.email} berhasil dibuat. Pengguna wajib mengganti kata sandi saat pertama masuk.`,
  };
}

export async function resetUserPassword(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.usersManage)) {
    return { error: "Anda tidak punya akses untuk mereset kata sandi." };
  }

  const parsed = resetPasswordSchema.safeParse({
    userId: String(formData.get("userId") ?? ""),
    password: String(formData.get("password") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  if (parsed.data.userId === session.user.id) {
    return {
      error:
        "Gunakan halaman Ganti kata sandi untuk mengubah sandi akun sendiri.",
    };
  }

  const admin = createAdminClient();
  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id, email, is_active, must_change_password")
    .eq("id", parsed.data.userId)
    .maybeSingle();

  if (targetError || !target) {
    return { error: "Pengguna tidak ditemukan." };
  }

  const previousFlag = Boolean(target.must_change_password);
  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: true })
    .eq("id", target.id);
  if (flagError) {
    return { error: "Gagal menandai pengguna wajib ganti sandi. Coba lagi." };
  }

  const { error: passwordError } = await admin.auth.admin.updateUserById(
    target.id,
    { password: parsed.data.password },
  );
  if (passwordError) {
    await admin
      .from("profiles")
      .update({ must_change_password: previousFlag })
      .eq("id", target.id);
    return { error: "Gagal mereset kata sandi. Coba lagi." };
  }

  // A reset password invalidates any old tablet PIN for this account.
  await admin.from("cashier_pins").delete().eq("user_id", target.id);

  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Kata sandi ${(target.email as string) || target.id} direset. Pengguna wajib mengganti sandi saat masuk berikutnya. PIN kasir dihapus.`,
    entityType: "user",
    entityLabel: (target.email as string) || (target.id as string),
    details: { userId: target.id, cashierPinCleared: true },
  });

  revalidatePath("/pengguna");
  const targetEmail = (target.email as string) || "pengguna";
  const inactiveNote =
    target.is_active === false
      ? " Aktifkan akun agar pengguna bisa masuk."
      : "";
  return {
    success: `Kata sandi ${targetEmail} direset. Pengguna wajib mengganti sandi saat masuk berikutnya. PIN kasir akun tersebut dihapus.${inactiveNote}`,
  };
}

export async function setUserRole(formData: FormData) {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.usersManage)) {
    back("Anda tidak punya akses.", "error");
  }

  const userId = String(formData.get("userId") ?? "");
  const roleId = String(formData.get("roleId") ?? "");

  if (!userId || !ROLES.includes(roleId as (typeof ROLES)[number])) {
    back("Data peran tidak valid.", "error");
  }

  if (session.profile.id === userId) {
    back("Anda tidak dapat mengubah peran sendiri.", "error");
  }

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("email, full_name")
    .eq("id", userId)
    .maybeSingle();
  const { data: previousRoles } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);
  const previousRole = (previousRoles ?? []).map((row) => row.role_id).join(", ");

  await admin.from("user_roles").delete().eq("user_id", userId);
  const { error } = await admin
    .from("user_roles")
    .insert({ user_id: userId, role_id: roleId });

  if (error) back("Gagal menyimpan peran. Coba lagi.", "error");

  const { data: rolePermission } = await admin
    .from("role_permissions")
    .select("permission_id")
    .eq("role_id", roleId)
    .eq("permission_id", PERMISSIONS.posUse)
    .maybeSingle();
  const pinCleared = !rolePermission;
  if (pinCleared) {
    await admin.from("cashier_pins").delete().eq("user_id", userId);
  }

  const label = (target?.email as string) || userId;
  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Peran ${label} diubah dari ${previousRole || "-"} menjadi ${roleId}.${pinCleared ? " PIN kasir dihapus karena peran baru tidak punya akses kasir." : ""}`,
    entityType: "user",
    entityLabel: label,
    details: { userId, previousRole, newRole: roleId, cashierPinCleared: pinCleared },
  });

  revalidatePath("/pengguna");
  back("Peran pengguna diperbarui.");
}

export async function toggleUserActive(formData: FormData) {
  const session = await getSession();
  if (!session?.permissions.includes(PERMISSIONS.usersManage)) {
    back("Anda tidak punya akses.", "error");
  }

  const userId = String(formData.get("userId") ?? "");
  const nextActive = formData.get("active") === "true";

  if (!userId) back("Pengguna tidak valid.", "error");

  if (session.profile.id === userId) {
    back("Anda tidak dapat menonaktifkan akun sendiri.", "error");
  }

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();
  const { error } = await admin
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", userId);

  if (error) back("Gagal mengubah status pengguna.", "error");

  if (!nextActive) {
    await admin.from("cashier_pins").delete().eq("user_id", userId);
  }

  const label = (target?.email as string) || userId;
  await writeAuditLog(admin, {
    action: "user",
    actorId: session.user.id,
    actorName: actorLabel(session.profile),
    reason: `Akun ${label} ${nextActive ? "diaktifkan" : "dinonaktifkan"}.${!nextActive ? " PIN kasir dihapus." : ""}`,
    entityType: "user",
    entityLabel: label,
    details: { userId, isActive: nextActive, cashierPinCleared: !nextActive },
  });

  revalidatePath("/pengguna");
  back(nextActive ? "Pengguna diaktifkan." : "Pengguna dinonaktifkan.");
}
