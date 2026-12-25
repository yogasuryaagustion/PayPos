"use client";

import { useActionState } from "react";
import {
  CircleAlert,
  CircleCheck,
  LoaderCircle,
  Lock,
} from "lucide-react";
import {
  changePassword,
  type ChangePasswordState,
} from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: ChangePasswordState = {};

export function ChangePasswordForm({ mustChange }: { mustChange: boolean }) {
  const [state, formAction, pending] = useActionState(
    changePassword,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card space-y-4 bg-white/75 p-6">
      {mustChange ? (
        <div className="flex items-start gap-2 rounded-xl bg-ios-orange/10 px-3.5 py-3 text-[13px] font-medium text-[#8a4a00]">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Anda wajib mengganti kata sandi sebelum membuka halaman lain.
          </span>
        </div>
      ) : null}

      {state.error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      {state.success ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl bg-ios-green/15 px-3.5 py-3 text-[13px] font-medium text-[#1f8f3f]"
        >
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.success}</span>
        </div>
      ) : null}

      <Field label="Kata sandi saat ini" htmlFor="currentPassword">
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
          <Input
            id="currentPassword"
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            autoFocus
            placeholder="Masukkan sandi saat ini"
            className="pl-10"
          />
        </div>
      </Field>

      <Field label="Kata sandi baru" htmlFor="newPassword">
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
          <Input
            id="newPassword"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            placeholder="Minimal 8 karakter"
            className="pl-10"
          />
        </div>
      </Field>

      <Field label="Ulangi kata sandi baru" htmlFor="confirmPassword">
        <div className="relative">
          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            placeholder="Ketik ulang kata sandi baru"
            className="pl-10"
          />
        </div>
      </Field>

      <p className="text-[12px] leading-relaxed text-ios-secondary">
        Minimal 8 karakter. Gunakan kata sandi baru yang berbeda dari kata
        sandi saat ini.
      </p>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Menyimpan…
          </>
        ) : (
          "Simpan kata sandi"
        )}
      </Button>
    </form>
  );
}
