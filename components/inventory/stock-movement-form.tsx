"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { recordStockMovement, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import {
  formatQuantity,
  type MovementType,
} from "@/lib/inventory/format";

const INITIAL_STATE: FormState = {};

export type MovementItemOption = {
  id: string;
  name: string;
  unit: string;
  stock: number;
};

const TYPE_OPTIONS: { value: MovementType; label: string }[] = [
  { value: "in", label: "Stok masuk" },
  { value: "out", label: "Stok keluar" },
  { value: "adjustment", label: "Penyesuaian (stok hasil hitung)" },
];

export function StockMovementForm({ items }: { items: MovementItemOption[] }) {
  const [state, formAction, pending] = useActionState(
    recordStockMovement,
    INITIAL_STATE,
  );
  const [type, setType] = useState<MovementType>("in");

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
          Catat pergerakan stok
        </h2>
        <p className="mt-1 text-[13px] text-ios-secondary">
          Tambah, kurangi, atau sesuaikan stok bahan dengan hasil hitung.
        </p>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bahan" htmlFor="movement-item">
          <Select id="movement-item" name="itemId" defaultValue="" required>
            <option value="" disabled>
              Pilih bahan
            </option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({formatQuantity(item.stock)} {item.unit})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Jenis" htmlFor="movement-type">
          <Select
            id="movement-type"
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value as MovementType)}
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={type === "adjustment" ? "Stok hasil hitung" : "Jumlah"}
          htmlFor="movement-quantity"
        >
          <Input
            id="movement-quantity"
            name="quantity"
            inputMode="decimal"
            placeholder={type === "adjustment" ? "Contoh: 4750" : "Contoh: 500"}
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Catatan (opsional)" htmlFor="movement-note">
          <Input
            id="movement-note"
            name="note"
            placeholder="Contoh: pembelian supplier"
            autoComplete="off"
            maxLength={200}
          />
        </Field>
      </div>

      <div className="mt-5 flex justify-end">
        <Button
          type="submit"
          disabled={pending || items.length === 0}
          className="rounded-full px-5"
        >
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Simpan pergerakan
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
