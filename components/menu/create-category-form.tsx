"use client";

import { useActionState } from "react";
import { FolderPlus, LoaderCircle } from "lucide-react";
import { createCategory, type FormState } from "@/app/actions/menu";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function CreateCategoryForm() {
  const [state, formAction, pending] = useActionState(
    createCategory,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
          <FolderPlus className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
            Tambah kategori
          </h2>
          <p className="text-[13px] text-ios-secondary">
            Kelompokkan menu, misalnya Makanan atau Minuman.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama kategori" htmlFor="category-name">
          <Input
            id="category-name"
            name="name"
            placeholder="Contoh: Camilan"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Deskripsi (opsional)" htmlFor="category-description">
          <Input
            id="category-description"
            name="description"
            placeholder="Keterangan singkat"
            autoComplete="off"
            maxLength={300}
          />
        </Field>
      </div>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            "Tambah"
          )}
        </Button>
      </div>
    </form>
  );
}
