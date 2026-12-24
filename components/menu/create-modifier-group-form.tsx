"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createModifierGroup, type FormState } from "@/app/actions/menu";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function CreateModifierGroupForm() {
  const [state, formAction, pending] = useActionState(
    createModifierGroup,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          Tambah grup topping
        </h2>
        <p className="mt-1 text-[13px] text-ios-secondary">
          Grup mengatur pilihan tambahan, misalnya Level Pedas atau Extra
          Topping.
        </p>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama grup" htmlFor="group-name">
          <Input
            id="group-name"
            name="name"
            placeholder="Contoh: Level Pedas"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Deskripsi (opsional)" htmlFor="group-description">
          <Textarea
            id="group-description"
            name="description"
            placeholder="Keterangan singkat untuk kasir"
            maxLength={300}
          />
        </Field>
        <Field label="Minimum pilihan" htmlFor="group-min">
          <Select id="group-min" name="minSelect" defaultValue="0">
            {Array.from({ length: 11 }, (_, i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Maksimum pilihan" htmlFor="group-max">
          <Select id="group-max" name="maxSelect" defaultValue="1">
            {Array.from({ length: 10 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[14px]">
        <input
          type="checkbox"
          name="isRequired"
          className="h-4 w-4 cursor-pointer accent-[#007aff]"
        />
        Wajib dipilih untuk produk yang memakai grup ini
      </label>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={pending} className="rounded-full px-5">
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Tambah grup
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
