"use client";

import { useActionState } from "react";
import { LoaderCircle, Save, Store } from "lucide-react";
import {
  updateStoreSettings,
  type SettingsFormState,
} from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Textarea } from "@/components/ui/input";
import type { StoreSettings } from "@/lib/settings/store";

const INITIAL_STATE: SettingsFormState = {};

function rateValue(rate: number) {
  return String(Number(rate)).replace(".", ",");
}

export function StoreSettingsForm({
  settings,
}: {
  settings: StoreSettings;
}) {
  const [state, formAction, pending] = useActionState(
    updateStoreSettings,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
          <Store className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
            Informasi toko
          </h2>
          <p className="text-[13px] text-ios-secondary">
            Pengaturan ini dipakai di halaman kasir dan struk pembayaran.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="space-y-4">
        <Field label="Nama toko" htmlFor="storeName">
          <Input
            id="storeName"
            name="storeName"
            defaultValue={settings.storeName}
            placeholder="Contoh: Warung Nusantara"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pajak (%)" htmlFor="taxRate">
            <Input
              id="taxRate"
              name="taxRate"
              type="number"
              inputMode="decimal"
              defaultValue={rateValue(settings.taxRate)}
              placeholder="0"
              min={0}
              max={100}
              step="0.01"
            />
          </Field>
          <Field label="Biaya layanan (%)" htmlFor="serviceRate">
            <Input
              id="serviceRate"
              name="serviceRate"
              type="number"
              inputMode="decimal"
              defaultValue={rateValue(settings.serviceRate)}
              placeholder="0"
              min={0}
              max={100}
              step="0.01"
            />
          </Field>
        </div>
        <p className="-mt-2 text-[12px] leading-relaxed text-ios-secondary">
          Biaya layanan dihitung dari subtotal. Pajak dihitung dari subtotal
          ditambah biaya layanan.
        </p>

        <Field label="Teks struk" htmlFor="receiptText">
          <Textarea
            id="receiptText"
            name="receiptText"
            defaultValue={settings.receiptText}
            placeholder="Contoh: Terima kasih telah berkunjung."
            maxLength={300}
            rows={3}
          />
        </Field>
        <p className="-mt-2 text-[12px] leading-relaxed text-ios-secondary">
          Tampil di bagian bawah struk pembayaran. Kosongkan jika tidak ingin
          menampilkan teks.
        </p>
      </div>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Simpan pengaturan
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
