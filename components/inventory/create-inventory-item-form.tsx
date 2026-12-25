"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createInventoryItem, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function CreateInventoryItemForm() {
  const [state, formAction, pending] = useActionState(
    createInventoryItem,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          Tambah bahan baku
        </h2>
        <p className="mt-1 text-[13px] text-ios-secondary">
          Isi nama, satuan, stok awal, batas minimum stok, dan harga per satuan
          untuk menghitung margin.
        </p>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama bahan" htmlFor="inventory-name">
          <Input
            id="inventory-name"
            name="name"
            placeholder="Contoh: Beras"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Satuan" htmlFor="inventory-unit">
          <Input
            id="inventory-unit"
            name="unit"
            placeholder="Contoh: gram, ml, pcs"
            autoComplete="off"
            required
            maxLength={20}
          />
        </Field>
        <Field label="Stok awal" htmlFor="inventory-stock">
          <Input
            id="inventory-stock"
            name="stock"
            inputMode="decimal"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
        <Field label="Stok minimum" htmlFor="inventory-min-stock">
          <Input
            id="inventory-min-stock"
            name="minStock"
            inputMode="decimal"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
        <Field
          label="Harga per satuan (Rp)"
          htmlFor="inventory-unit-cost"
          hint="Contoh: beras per gram Rp 12 diisi 12. Dipakai untuk HPP dan margin."
        >
          <Input
            id="inventory-unit-cost"
            name="unitCost"
            inputMode="numeric"
            placeholder="0"
            autoComplete="off"
          />
        </Field>
      </div>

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
              Tambah bahan
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
