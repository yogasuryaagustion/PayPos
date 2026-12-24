import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Masuk",
};

export default function LoginPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />

      <div className="w-full max-w-[400px]">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[20px] bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white shadow-[0_14px_30px_-10px_rgba(0,122,255,0.75)]">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-8 w-8"
              aria-hidden="true"
            >
              <path d="M3 9l1.5-5h15L21 9" />
              <path d="M4 9v11h16V9" />
              <path d="M9 20v-6h6v6" />
            </svg>
          </div>
          <h1 className="text-[28px] font-bold tracking-[-0.03em]">
            PayPos
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            Masuk untuk mulai mengelola penjualan.
          </p>
        </div>

        <LoginForm />

        <p className="mt-5 text-center text-[12px] text-ios-gray">
          Butuh akun? Hubungi administrator toko Anda.
        </p>
      </div>
    </main>
  );
}
