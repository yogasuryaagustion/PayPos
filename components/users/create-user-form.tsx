"use client";

import { useActionState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, UserPlus } from "lucide-react";
import { createUser, type CreateUserState } from "@/app/actions/users";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";

const INITIAL_STATE: CreateUserState = {};

export function CreateUserForm({
  roles,
}: {
  roles: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(
    createUser,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
          <UserPlus className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
            Tambah pengguna
          </h2>
          <p className="text-[13px] text-ios-secondary">
            Buat akun staf dan pilih perannya.
          </p>
        </div>
      </div>

      {state.error ? (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.error}</span>
        </div>
      ) : null}

      {state.success ? (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-xl bg-ios-green/15 px-3.5 py-3 text-[13px] font-medium text-[#1f8f3f]"
        >
          <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{state.success}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama lengkap" htmlFor="fullName">
          <Input
            id="fullName"
            name="fullName"
            placeholder="Contoh: Siti Rahma"
            autoComplete="off"
            required
            minLength={2}
            maxLength={80}
          />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            placeholder="nama@toko.id"
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Kata sandi" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            placeholder="Minimal 8 karakter"
            autoComplete="new-password"
            required
            minLength={8}
          />
        </Field>
        <Field label="Peran" htmlFor="roleId">
          <Select id="roleId" name="roleId" defaultValue="kasir" required>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <p className="mt-3 text-[12px] leading-relaxed text-ios-secondary">
        Pengguna wajib mengganti kata sandi sementara ini saat pertama masuk.
      </p>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <UserPlus className="h-4 w-4" />
              Tambah pengguna
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
