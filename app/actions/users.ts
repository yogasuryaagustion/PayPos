"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { getSession } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";

export type CreateUserState = { error?: string; success?: string };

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
    .min(8, { error: "Kata sandi minimal 8 karakter." }),
  roleId: z.enum(ROLES, { error: "Peran tidak dikenal." }),
});

async function canManageUsers() {
  const session = await getSession();
  return Boolean(session?.permissions.includes(PERMISSIONS.usersManage));
}

function back(message: string, key: "ok" | "error" = "ok"): never {
  redirect(`/pengguna?${key}=${encodeURIComponent(message)}`);
}

export async function createUser(
  _prev: CreateUserState,
  formData: FormData,
): Promise<CreateUserState> {
  if (!(await canManageUsers())) {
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
  const { error: roleError } = await admin
    .from("user_roles")
    .insert({ user_id: data.user.id, role_id: parsed.data.roleId });

  if (roleError) {
    return { error: "Pengguna dibuat, tetapi peran gagal disimpan." };
  }

  revalidatePath("/pengguna");
  return { success: `Pengguna ${parsed.data.email} berhasil dibuat.` };
}

export async function setUserRole(formData: FormData) {
  if (!(await canManageUsers())) back("Anda tidak punya akses.", "error");

  const userId = String(formData.get("userId") ?? "");
  const roleId = String(formData.get("roleId") ?? "");

  if (!userId || !ROLES.includes(roleId as (typeof ROLES)[number])) {
    back("Data peran tidak valid.", "error");
  }

  const session = await getSession();
  if (session?.profile.id === userId) {
    back("Anda tidak dapat mengubah peran sendiri.", "error");
  }

  const admin = createAdminClient();
  await admin.from("user_roles").delete().eq("user_id", userId);
  const { error } = await admin
    .from("user_roles")
    .insert({ user_id: userId, role_id: roleId });

  if (error) back("Gagal menyimpan peran. Coba lagi.", "error");

  revalidatePath("/pengguna");
  back("Peran pengguna diperbarui.");
}

export async function toggleUserActive(formData: FormData) {
  if (!(await canManageUsers())) back("Anda tidak punya akses.", "error");

  const userId = String(formData.get("userId") ?? "");
  const nextActive = formData.get("active") === "true";

  if (!userId) back("Pengguna tidak valid.", "error");

  const session = await getSession();
  if (session?.profile.id === userId) {
    back("Anda tidak dapat menonaktifkan akun sendiri.", "error");
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ is_active: nextActive })
    .eq("id", userId);

  if (error) back("Gagal mengubah status pengguna.", "error");

  revalidatePath("/pengguna");
  back(nextActive ? "Pengguna diaktifkan." : "Pengguna dinonaktifkan.");
}
