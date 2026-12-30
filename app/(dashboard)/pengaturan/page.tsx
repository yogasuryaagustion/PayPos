import type { Metadata } from "next";
import { Suspense } from "react";
import { StoreSettingsForm } from "@/components/settings/store-settings-form";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { getStoreQris, getStoreSettings } from "@/lib/settings/store";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  await requirePermission(PERMISSIONS.settingsManage);
  const supabase = await createClient();
  const [settings, qris] = await Promise.all([
    getStoreSettings(supabase),
    getStoreQris(supabase),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Pengaturan toko
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Atur nama toko, pajak, biaya layanan, teks struk, dan QRIS dinamis
          untuk transaksi baru.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <StoreSettingsForm
          settings={settings}
          qrisImage={qris.image}
          qrisPayload={qris.payload}
        />

        <Card>
          <CardTitle>Catatan</CardTitle>
          <CardDescription>
            Perubahan berlaku untuk transaksi baru. Pesanan dan struk yang
            sudah tercatat tidak ikut berubah.
          </CardDescription>
          <ul className="mt-3 space-y-2 text-[13px] leading-relaxed text-ios-secondary">
            <li>
              Nama toko tampil di bagian atas struk pembayaran.
            </li>
            <li>
              Pajak dan biaya layanan otomatis ditambahkan ke total tagihan di
              kasir.
            </li>
            <li>
              Kode QRIS dinamis dibuat dari payload QRIS statis dan memuat
              nominal total tagihan. Kode tampil di layar kasir, halaman
              pelunasan, dan struk yang masih punya sisa tagihan.
            </li>
            <li>
              Gambar QRIS toko dipakai sebagai cadangan bila payload QRIS
              belum diisi.
            </li>
            <li>
              Hanya peran dengan izin kelola pengaturan yang dapat membuka
              halaman ini.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-64 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="h-[420px] animate-pulse rounded-[22px] bg-white/70" />
        <div className="h-[200px] animate-pulse rounded-[22px] bg-white/70" />
      </div>
    </div>
  );
}
