"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { clearTabletLock } from "@/lib/auth/lock";
import { getSessionForPasswordChange } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { error?: string };
export type ChangePasswordState = { error?: string; success?: string };

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, { error: "Kata sandi saat ini wajib diisi." }),
    newPassword: z
      .string()
      .min(8, { error: "Kata sandi baru minimal 8 karakter." })
      .max(72, { error: "Kata sandi baru terlalu panjang." }),
    confirmPassword: z
      .string()
      .min(1, { error: "Ulangi kata sandi baru wajib diisi." }),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    error: "Ulangi kata sandi baru harus sama dengan kata sandi baru.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    error: "Kata sandi baru harus berbeda dari kata sandi saat ini.",
    path: ["newPassword"],
  });

const loginSchema = z.object({
  email: z.email({ error: "Email tidak valid." }),
  password: z.string().min(6, { error: "Kata sandi minimal 6 karakter." }),
});

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { error: "Email atau kata sandi salah." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("must_change_password")
    .eq("id", data.user.id)
    .maybeSingle();

  await clearTabletLock();
  redirect(profile?.must_change_password ? "/ganti-sandi" : "/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await clearTabletLock();
  redirect("/login");
}

export async function changePassword(
  _prev: ChangePasswordState,
  formData: FormData,
): Promise<ChangePasswordState> {
  const session = await getSessionForPasswordChange();
  if (!session) {
    return { error: "Sesi Anda sudah berakhir. Silakan masuk lagi." };
  }

  const parsed = changePasswordSchema.safeParse({
    currentPassword: String(formData.get("currentPassword") ?? ""),
    newPassword: String(formData.get("newPassword") ?? ""),
    confirmPassword: String(formData.get("confirmPassword") ?? ""),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Data tidak valid." };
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

  // Update through the user's session so the current login stays active.
  const supabase = await createClient();
  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });
  if (updateError) {
    const message = updateError.message?.toLowerCase() ?? "";
    if (message.includes("weak")) {
      return {
        error: "Kata sandi baru terlalu lemah. Gunakan kombinasi yang lebih kuat.",
      };
    }
    return { error: "Gagal menyimpan kata sandi baru. Coba lagi." };
  }

  const admin = createAdminClient();
  const { error: flagError } = await admin
    .from("profiles")
    .update({ must_change_password: false })
    .eq("id", session.user.id);
  if (flagError) {
    return {
      error:
        "Kata sandi diperbarui, tetapi status wajib ganti gagal disimpan. Coba lagi.",
    };
  }

  revalidatePath("/ganti-sandi");

  if (session.mustChangePassword) {
    redirect("/dashboard");
  }

  return { success: "Kata sandi berhasil diperbarui." };
}
