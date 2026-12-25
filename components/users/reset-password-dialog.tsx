"use client";

import { useActionState, useEffect, useState } from "react";
import {
  CircleAlert,
  CircleCheck,
  KeyRound,
  LoaderCircle,
  X,
} from "lucide-react";
import {
  resetUserPassword,
  type ResetPasswordState,
} from "@/app/actions/users";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: ResetPasswordState = {};

export function ResetPasswordDialog({
  userId,
  userName,
  email,
  isActive,
}: {
  userId: string;
  userName: string;
  email: string;
  isActive: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  function openDialog() {
    setSession((value) => value + 1);
    setOpen(true);
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={openDialog}
        aria-haspopup="dialog"
      >
        <KeyRound className="h-3.5 w-3.5" />
        Reset sandi
      </Button>

      {open ? (
        <ResetPasswordDialogContent
          key={session}
          userId={userId}
          userName={userName}
          email={email}
          isActive={isActive}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function ResetPasswordDialogContent({
  userId,
  userName,
  email,
  isActive,
  onClose,
}: {
  userId: string;
  userName: string;
  email: string;
  isActive: boolean;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(
    resetUserPassword,
    INITIAL_STATE,
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !pending) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, pending]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/25 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !pending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`reset-password-title-${userId}`}
        className="ios-card max-h-[92vh] w-full max-w-[440px] overflow-y-auto bg-white/95 p-5 shadow-[0_24px_60px_-24px_rgba(15,30,70,0.45)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
              <KeyRound className="h-[18px] w-[18px]" />
            </span>
            <div className="min-w-0">
              <h2
                id={`reset-password-title-${userId}`}
                className="text-[17px] font-semibold tracking-[-0.01em]"
              >
                Reset kata sandi
              </h2>
              <p className="mt-0.5 truncate text-[13px] text-ios-secondary">
                {userName || "Tanpa nama"} · {email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Tutup"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-ios-secondary transition hover:bg-white/60 disabled:pointer-events-none disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {state.success ? (
          <>
            <div
              role="status"
              className="mt-4 flex items-start gap-2 rounded-xl bg-ios-green/15 px-3.5 py-3 text-[13px] font-medium text-[#1f8f3f]"
            >
              <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{state.success}</span>
            </div>
            <div className="mt-5 flex justify-end">
              <Button type="button" onClick={onClose}>
                Tutup
              </Button>
            </div>
          </>
        ) : (
          <form action={formAction} className="mt-4 space-y-4">
            <input type="hidden" name="userId" value={userId} />

            {state.error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{state.error}</span>
              </div>
            ) : null}

            {!isActive ? (
              <div className="flex items-start gap-2 rounded-xl bg-ios-orange/10 px-3.5 py-3 text-[13px] font-medium text-[#8a4a00]">
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Akun ini nonaktif. Aktifkan dulu agar pengguna bisa masuk.
                </span>
              </div>
            ) : null}

            <p className="rounded-xl bg-white/55 px-3.5 py-3 text-[12.5px] leading-relaxed text-ios-secondary">
              Masukkan kata sandi sementara. Pengguna wajib mengganti sandi ini
              saat masuk berikutnya.
            </p>

            <Field label="Kata sandi sementara" htmlFor={`reset-password-${userId}`}>
              <Input
                id={`reset-password-${userId}`}
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                autoFocus
                placeholder="Minimal 8 karakter"
              />
            </Field>

            <Field
              label="Ulangi kata sandi sementara"
              htmlFor={`reset-password-confirm-${userId}`}
            >
              <Input
                id={`reset-password-confirm-${userId}`}
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                placeholder="Ketik ulang kata sandi sementara"
              />
            </Field>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={pending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    Menyimpan…
                  </>
                ) : (
                  "Reset kata sandi"
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
