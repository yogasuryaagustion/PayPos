"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, ShoppingBasket } from "lucide-react";
import { recordStockPurchase, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import { formatQuantity } from "@/lib/inventory/format";
import { formatRupiah } from "@/lib/menu/format";

const INITIAL_STATE: FormState = {};

export type PurchaseItemOption = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  minStock: number;
  unitCost: number;
};

export function PurchaseForm({ items }: { items: PurchaseItemOption[] }) {
  const [state, formAction, pending] = useActionState(
    recordStockPurchase,
    INITIAL_STATE,
  );
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");

  const selected = items.find((item) => item.id === itemId) ?? null;
  const qtyValue = Number(quantity.replace(",", ".") || 0);
  const costValue = Number(unitCost.replace(/[^0-9]/g, "") || 0);
  const total = Number.isFinite(qtyValue) ? Math.round(qtyValue * costValue) : 0;

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-green/15 text-[#1f8f3f]">
          <ShoppingBasket className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
            Catat pembelian bahan
          </h2>
          <p className="mt-0.5 text-[13px] text-ios-secondary">
            Stok bertambah dan harga beli per satuan menjadi HPP baru untuk
            laporan margin.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bahan" htmlFor="purchase-item">
          <Select
            id="purchase-item"
            name="itemId"
            value={itemId}
            onChange={(event) => {
              const nextId = event.target.value;
              setItemId(nextId);
              const item = items.find((entry) => entry.id === nextId);
              if (item && item.unitCost > 0) setUnitCost(String(item.unitCost));
            }}
            required
          >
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
        <Field
          label="Jumlah dibeli"
          htmlFor="purchase-quantity"
          hint={selected ? `Satuan: ${selected.unit}` : "Pilih bahan dulu."}
        >
          <Input
            id="purchase-quantity"
            name="quantity"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            placeholder="Contoh: 1000"
            autoComplete="off"
            required
          />
        </Field>
        <Field
          label={`Harga beli per ${selected?.unit || "satuan"} (Rp)`}
          htmlFor="purchase-cost"
          hint={
            selected && selected.unitCost > 0
              ? `HPP sekarang ${formatRupiah(selected.unitCost)}/${selected.unit}.`
              : "Isi 0 bila tidak ingin mengubah HPP."
          }
        >
          <Input
            id="purchase-cost"
            name="unitCost"
            inputMode="numeric"
            value={unitCost}
            onChange={(event) => setUnitCost(event.target.value)}
            placeholder={selected ? String(selected.unitCost) : "0"}
            autoComplete="off"
          />
        </Field>
        <Field label="Catatan (opsional)" htmlFor="purchase-note">
          <Input
            id="purchase-note"
            name="note"
            placeholder="Contoh: supplier, nomor nota"
            autoComplete="off"
            maxLength={200}
          />
        </Field>
      </div>

      {selected ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ios-fill px-4 py-3 text-[13px]">
          <span className="text-ios-secondary">
            Stok {selected.name}: {formatQuantity(selected.stock)} {selected.unit}
            {qtyValue > 0
              ? ` → ${formatQuantity(selected.stock + qtyValue)} ${selected.unit}`
              : ""}
          </span>
          <span className="font-semibold">Total belanja {formatRupiah(total)}</span>
        </div>
      ) : null}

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
              <ShoppingBasket className="h-4 w-4" />
              Simpan pembelian
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
