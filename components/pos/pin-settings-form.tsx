"use client";

import { useActionState } from "react";
import { CircleAlert, KeyRound, LoaderCircle, Lock } from "lucide-react";
import {
  setCashierPin,
  type PinFormState,
} from "@/app/actions/cashier-lock";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: PinFormState = {};

export function PinSettingsForm({ hasPin }: { hasPin: boolean }) {
  const [state, formAction, pending] = useActionState(
    setCashierPin,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card space-y-4 bg-white/75 p-6">
      <div>
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          {hasPin ? "Ubah PIN kasir" : "Atur PIN kasir"}
        </h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ios-secondary">
          {hasPin
            ? "Masukkan PIN baru. PIN lama langsung diganti setelah disimpan."
            : "Buat PIN 4–6 digit untuk mengunci layar kasir dan berganti kasir cepat."}
        </p>
      </div>

      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      <Field label="Kata sandi akun saat ini" htmlFor="currentPassword">
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
          <Input
            id="currentPassword"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            placeholder="Verifikasi dengan kata sandi akun"
            className="pl-10"
          />
        </div>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="PIN baru" htmlFor="pin" hint="4–6 digit angka.">
          <div className="relative">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
            <Input
              id="pin"
              name="pin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,6}"
              minLength={4}
              maxLength={6}
              autoComplete="off"
              required
              placeholder="••••"
              className="pl-10 tracking-[0.3em]"
            />
          </div>
        </Field>

        <Field label="Ulangi PIN baru" htmlFor="confirmPin">
          <div className="relative">
            <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
            <Input
              id="confirmPin"
              name="confirmPin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]{4,6}"
              minLength={4}
              maxLength={6}
              autoComplete="off"
              required
              placeholder="••••"
              className="pl-10 tracking-[0.3em]"
            />
          </div>
        </Field>
      </div>

      <p className="text-[12px] leading-relaxed text-ios-secondary">
        Jangan pakai angka yang sama semua atau berurutan. PIN disimpan dalam
        bentuk hash dan hanya bisa dipakai di layar kasir.
      </p>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending ? (
          <>
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Menyimpan…
          </>
        ) : hasPin ? (
          "Simpan PIN baru"
        ) : (
          "Aktifkan PIN"
        )}
      </Button>
    </form>
  );
}
