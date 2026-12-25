import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { requirePasswordSession } from "@/lib/auth/session";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = {
  title: "Ganti kata sandi",
};

export default function ChangePasswordPage() {
  return (
    <Suspense fallback={<ChangePasswordFallback />}>
      <ChangePasswordContent />
    </Suspense>
  );
}

async function ChangePasswordContent() {
  const session = await requirePasswordSession();
  const mustChange = session.mustChangePassword;
  const name = session.profile.full_name || "Pengguna";
  const email = session.profile.email ?? session.user.email ?? "";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />

      <div className="w-full max-w-[440px]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white shadow-[0_14px_30px_-10px_rgba(0,122,255,0.75)]">
            <KeyRound className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-[28px] font-bold tracking-[-0.03em]">
            {mustChange ? "Buat kata sandi baru" : "Ganti kata sandi"}
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            {mustChange
              ? "Anda wajib mengganti kata sandi sementara sebelum melanjutkan."
              : "Perbarui kata sandi akun PayPos Anda."}
          </p>
          <p className="mt-2 text-[13px] text-ios-gray">
            {name} · {email}
          </p>
        </div>

        <ChangePasswordForm mustChange={mustChange} />

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] font-medium">
          {!mustChange ? (
            <Link href="/dashboard" className="text-ios-blue hover:underline">
              Kembali ke dasbor
            </Link>
          ) : null}
          <form action={logout}>
            <button
              type="submit"
              className="cursor-pointer text-ios-secondary transition hover:text-ios-label"
            >
              Keluar
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

function ChangePasswordFallback() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />
      <div className="w-full max-w-[440px]">
        <div className="mx-auto h-16 w-16 animate-pulse rounded-[20px] bg-white/70" />
        <div className="mx-auto mt-4 h-8 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
        <div className="mt-6 h-[360px] animate-pulse rounded-[22px] bg-white/70" />
      </div>
    </main>
  );
}
