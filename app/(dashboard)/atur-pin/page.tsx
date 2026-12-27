import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { PinSettingsForm } from "@/components/pos/pin-settings-form";
import { Card, CardTitle } from "@/components/ui/card";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "PIN kasir",
};

export default function PinSettingsPage() {
  return (
    <Suspense fallback={<PinSettingsSkeleton />}>
      <PinSettingsContent />
    </Suspense>
  );
}

async function PinSettingsContent() {
  await requirePermission(PERMISSIONS.posUse);
  const supabase = await createClient();
  const { data: hasPin } = await supabase.rpc("has_cashier_pin");

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/kasir"
        className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ios-blue hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Kembali ke kasir
      </Link>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          PIN kasir
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          PIN dipakai untuk membuka layar kasir yang terkunci dan berganti kasir
          cepat di tablet.
        </p>
      </header>

      <PinSettingsForm hasPin={Boolean(hasPin)} />

      <Card className="bg-white/55">
        <CardTitle className="flex items-center gap-2 text-[16px]">
          <ShieldCheck className="h-[18px] w-[18px] text-ios-blue" />
          Cara kerja PIN
        </CardTitle>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-ios-secondary">
          <li>PIN 4–6 digit angka. Angka sama semua atau berurutan ditolak.</li>
          <li>
            Layar kasir terkunci otomatis setelah 5 menit tanpa aktivitas.
          </li>
          <li>
            PIN salah 5 kali berturut-turut mengunci layar selama 5 menit.
          </li>
          <li>
            Ganti kasir cepat memakai PIN kasir tujuan. Sesi di tablet berpindah
            ke akun kasir tersebut dan tercatat di jejak audit.
          </li>
          <li>
            Menyimpan PIN wajib memverifikasi kata sandi akun yang sedang masuk.
          </li>
          <li>
            Reset kata sandi, penonaktifan akun, atau perubahan peran tanpa izin
            kasir akan menghapus PIN akun tersebut.
          </li>
        </ul>
      </Card>
    </div>
  );
}

function PinSettingsSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="h-5 w-36 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[360px] animate-pulse rounded-[22px] bg-white/55" />
    </div>
  );
}
