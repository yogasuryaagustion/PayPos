"use client";

import { useActionState, useState } from "react";
import Image from "next/image";
import { LoaderCircle, QrCode, Save, Store } from "lucide-react";
import {
  updateStoreSettings,
  type SettingsFormState,
} from "@/app/actions/settings";
import { QrisCode } from "@/components/pos/qris-code";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Textarea } from "@/components/ui/input";
import { validateStaticQrisPayload } from "@/lib/qris/emv";
import type { StoreSettings } from "@/lib/settings/store";

const INITIAL_STATE: SettingsFormState = {};
const QRIS_MAX_BYTES = 1_048_576;
const QRIS_TYPES = ["image/png", "image/jpeg", "image/webp"];

function rateValue(rate: number) {
  return String(Number(rate)).replace(".", ",");
}

export function StoreSettingsForm({
  settings,
  qrisImage,
  qrisPayload,
}: {
  settings: StoreSettings;
  qrisImage: string | null;
  qrisPayload: string | null;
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

        <QrisPayloadField qrisPayload={qrisPayload} />
        <QrisImageField key={qrisImage ?? "none"} qrisImage={qrisImage} />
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

function QrisPayloadField({ qrisPayload }: { qrisPayload: string | null }) {
  const [value, setValue] = useState(qrisPayload ?? "");
  const trimmed = value.trim();
  const check = trimmed ? validateStaticQrisPayload(trimmed) : null;
  const valid = Boolean(check?.payload);

  return (
    <div className="space-y-3 rounded-2xl border border-white/65 bg-white/25 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
          <QrCode className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">
            Kode QRIS dinamis
          </h3>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ios-secondary">
            Tempel teks payload QRIS statis milik toko. Aplikasi membuat kode
            QRIS baru yang sudah berisi nominal total tagihan untuk setiap
            transaksi.
          </p>
        </div>
      </div>

      <Field label="Payload QRIS statis" htmlFor="qrisPayload">
        <Textarea
          id="qrisPayload"
          name="qrisPayload"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="000201010211..."
          autoComplete="off"
          spellCheck={false}
          maxLength={1500}
          rows={4}
          className="font-mono text-[12px] break-all"
        />
      </Field>
      <p className="text-[12px] leading-relaxed text-ios-gray">
        Cara mendapatkannya: pindai gambar QRIS statis toko dengan aplikasi
        pemindai QR yang menampilkan teks, lalu salin seluruh teks yang diawali
        000201. Kosongkan kolom ini untuk menonaktifkan QRIS dinamis.
      </p>
      {check?.error ? (
        <p className="text-[12px] font-medium text-ios-red">{check.error}</p>
      ) : null}
      {valid ? (
        <div className="flex items-center gap-3 rounded-xl bg-white/70 p-3">
          <QrisCode
            payload={check?.payload ?? null}
            amount={10000}
            image={null}
            size={144}
            className="w-36 shrink-0"
            alt="Pratinjau QRIS dinamis"
          />
          <p className="text-[12px] leading-relaxed text-ios-secondary">
            Pratinjau kode QRIS dinamis untuk contoh nominal Rp 10.000. Nominal
            asli mengikuti total tagihan di kasir.
          </p>
        </div>
      ) : null}
    </div>
  );
}

function QrisImageField({ qrisImage }: { qrisImage: string | null }) {
  const [qrisPreview, setQrisPreview] = useState<string | null>(qrisImage);
  const [removeQris, setRemoveQris] = useState(false);
  const [qrisError, setQrisError] = useState<string | null>(null);

  function handleQrisFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!QRIS_TYPES.includes(file.type)) {
      setQrisError("Format gambar QRIS harus PNG, JPG, atau WebP.");
      event.target.value = "";
      return;
    }
    if (file.size > QRIS_MAX_BYTES) {
      setQrisError("Ukuran gambar QRIS maksimal 1 MB.");
      event.target.value = "";
      return;
    }
    setQrisError(null);
    setRemoveQris(false);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setQrisPreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handleRemoveQris(event: React.ChangeEvent<HTMLInputElement>) {
    const checked = event.target.checked;
    setRemoveQris(checked);
    if (checked) {
      const input = document.getElementById("qrisImage");
      if (input instanceof HTMLInputElement) input.value = "";
      setQrisPreview(qrisImage);
      setQrisError(null);
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-white/65 bg-white/25 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
          <QrCode className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">
            Gambar QRIS toko (cadangan)
          </h3>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ios-secondary">
            Dipakai bila payload QRIS dinamis belum diisi. Tampil di layar
            kasir dan struk pesanan yang memiliki pembayaran QRIS.
          </p>
        </div>
      </div>

      {removeQris && qrisPreview ? (
        <p className="rounded-xl bg-ios-fill px-3.5 py-3 text-[13px] text-ios-secondary">
          Gambar QRIS akan dihapus saat pengaturan disimpan.
        </p>
      ) : qrisPreview ? (
        <div className="flex items-center gap-3 rounded-xl bg-white/70 p-3">
          <Image
            src={qrisPreview}
            alt="Pratinjau gambar QRIS toko"
            width={160}
            height={160}
            unoptimized
            className="h-32 w-32 shrink-0 rounded-xl bg-white object-contain"
          />
          <p className="text-[12px] leading-relaxed text-ios-secondary">
            Pratinjau gambar QRIS yang akan tampil di kasir dan struk.
          </p>
        </div>
      ) : (
        <p className="rounded-xl bg-ios-fill px-3.5 py-3 text-[13px] text-ios-secondary">
          Belum ada gambar QRIS. Kasir tetap bisa mencatat pembayaran QRIS
          secara manual.
        </p>
      )}

      <Field label="Unggah gambar QRIS" htmlFor="qrisImage">
        <input
          id="qrisImage"
          name="qrisImage"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleQrisFile}
          className="block w-full cursor-pointer rounded-2xl border border-white/85 bg-white/55 px-3.5 py-2.5 text-[13px] text-ios-secondary file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-white file:px-3.5 file:py-1.5 file:text-[12px] file:font-semibold file:text-ios-label"
        />
      </Field>
      <p className="text-[12px] leading-relaxed text-ios-gray">
        Format PNG, JPG, atau WebP. Maksimal 1 MB.
      </p>
      {qrisError ? (
        <p className="text-[12px] font-medium text-ios-red">{qrisError}</p>
      ) : null}
      {qrisPreview ? (
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ios-secondary">
          <input
            type="checkbox"
            name="removeQris"
            value="1"
            checked={removeQris}
            onChange={handleRemoveQris}
            className="h-4 w-4 accent-ios-blue"
          />
          Hapus gambar QRIS
        </label>
      ) : null}
    </div>
  );
}
