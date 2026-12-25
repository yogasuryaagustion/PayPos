"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createVoucher, type VoucherFormState } from "@/app/actions/discounts";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

const INITIAL_STATE: VoucherFormState = {};

export function CreateVoucherForm() {
  const [state, formAction, pending] = useActionState(
    createVoucher,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card space-y-4 p-5">
      <div>
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          Buat voucher baru
        </h2>
        <p className="mt-1 text-[13px] text-ios-secondary">
          Kasir memakai kode voucher di halaman kasir. Kode tidak membedakan
          huruf besar dan kecil.
        </p>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kode voucher" htmlFor="voucher-code">
          <Input
            id="voucher-code"
            name="code"
            placeholder="Contoh: HEMAT10"
            autoComplete="off"
            minLength={3}
            maxLength={24}
            required
          />
        </Field>
        <Field label="Nama voucher" htmlFor="voucher-name">
          <Input
            id="voucher-name"
            name="name"
            placeholder="Contoh: Promo akhir pekan"
            autoComplete="off"
            minLength={2}
            maxLength={80}
            required
          />
        </Field>
        <Field label="Jenis diskon" htmlFor="voucher-type">
          <Select id="voucher-type" name="discountType" defaultValue="percent">
            <option value="percent">Persen dari subtotal</option>
            <option value="fixed">Nominal rupiah</option>
          </Select>
        </Field>
        <Field
          label="Nilai diskon"
          htmlFor="voucher-value"
          hint="Isi 10 untuk 10% atau 10000 untuk Rp 10.000."
        >
          <Input
            id="voucher-value"
            name="discountValue"
            inputMode="numeric"
            placeholder="Contoh: 10"
            autoComplete="off"
            required
          />
        </Field>
        <Field
          label="Minimal pembelian (Rp)"
          htmlFor="voucher-min"
          hint="Isi 0 bila tanpa minimal."
        >
          <Input
            id="voucher-min"
            name="minPurchase"
            inputMode="numeric"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
        <Field
          label="Batas diskon persen (Rp)"
          htmlFor="voucher-max"
          hint="Opsional, hanya untuk diskon persen. Isi 0 bila tanpa batas."
        >
          <Input
            id="voucher-max"
            name="maxDiscount"
            inputMode="numeric"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
        <Field label="Berlaku mulai" htmlFor="voucher-start" hint="Opsional.">
          <Input id="voucher-start" name="startsAt" type="date" />
        </Field>
        <Field label="Berlaku sampai" htmlFor="voucher-end" hint="Opsional.">
          <Input id="voucher-end" name="endsAt" type="date" />
        </Field>
        <Field
          label="Batas pemakaian"
          htmlFor="voucher-limit"
          hint="Jumlah pesanan maksimal. Isi 0 bila tanpa batas."
        >
          <Input
            id="voucher-limit"
            name="usageLimit"
            inputMode="numeric"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
        <label
          htmlFor="voucher-active"
          className="flex items-center gap-2.5 self-end rounded-xl border border-white/70 bg-white/35 px-3.5 py-3 text-[13px] font-medium"
        >
          <input
            id="voucher-active"
            name="isActive"
            type="checkbox"
            defaultChecked
            className="h-4 w-4 accent-[#007aff]"
          />
          Langsung aktifkan voucher
        </label>
      </div>

      <Field label="Keterangan (opsional)" htmlFor="voucher-description">
        <Textarea
          id="voucher-description"
          name="description"
          placeholder="Contoh: berlaku untuk semua menu"
          maxLength={200}
          className="min-h-[60px]"
        />
      </Field>

      <div className="flex justify-end">
        <Button type="submit" disabled={pending} className="rounded-full px-5">
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Buat voucher
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
