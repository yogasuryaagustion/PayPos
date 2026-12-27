import type { Metadata } from "next";
import { Suspense } from "react";
import { Lock, LogOut } from "lucide-react";
import { logout } from "@/app/actions/auth";
import {
  LockScreen,
  type LockSwitchTarget,
} from "@/components/pos/lock-screen";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePasswordSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Layar terkunci",
};

type SwitchTargetRow = { user_id: string; full_name: string | null };

export default function LockPage() {
  return (
    <Suspense fallback={<LockFallback />}>
      <LockContent />
    </Suspense>
  );
}

async function LockContent() {
  const session = await requirePasswordSession();

  if (session.mustChangePassword) {
    return (
      <BlockedLockScreen message="Akun ini wajib mengganti kata sandi. Keluar lalu masuk lagi untuk mengganti kata sandi." />
    );
  }
  if (!session.permissions.includes(PERMISSIONS.posUse)) {
    return (
      <BlockedLockScreen message="Akun ini tidak punya akses kasir. Keluar lalu masuk dengan akun yang punya akses kasir." />
    );
  }

  const supabase = await createClient();
  const [{ data: targetsData }, { data: hasPinData }] = await Promise.all([
    supabase.rpc("get_cashier_switch_targets"),
    supabase.rpc("has_cashier_pin"),
  ]);

  const targets: LockSwitchTarget[] = (
    (targetsData ?? []) as SwitchTargetRow[]
  )
    .filter((row) => row.user_id && row.user_id !== session.user.id)
    .map((row) => ({
      id: row.user_id,
      name: row.full_name || "Kasir",
    }));

  return (
    <LockScreen
      currentUser={{
        id: session.user.id,
        name: session.profile.full_name || session.profile.email || "Kasir",
      }}
      targets={targets}
      hasPin={Boolean(hasPinData)}
    />
  );
}

function BlockedLockScreen({ message }: { message: string }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />
      <div className="ios-card w-full max-w-[420px] bg-white/75 p-6 text-center">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[19px] bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white shadow-[0_14px_30px_-10px_rgba(0,122,255,0.75)]">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-[24px] font-bold tracking-[-0.03em]">
          Layar terkunci
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ios-secondary">
          {message}
        </p>
        <form action={logout} className="mt-5">
          <Button type="submit" variant="secondary" className="w-full">
            <LogOut className="h-4 w-4" />
            Keluar
          </Button>
        </form>
      </div>
    </main>
  );
}

function LockFallback() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />
      <div className="w-full max-w-[880px]">
        <div className="mx-auto h-14 w-14 animate-pulse rounded-[19px] bg-white/70" />
        <div className="mx-auto mt-4 h-8 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="h-[420px] animate-pulse rounded-[22px] bg-white/70" />
          <div className="h-[420px] animate-pulse rounded-[22px] bg-white/60" />
        </div>
      </div>
    </main>
  );
}
