"use client";

import { useState, useTransition, type FormEvent } from "react";
import { LoaderCircle, Trash2 } from "lucide-react";
import { recordStockWaste, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import { formatQuantity, roundQuantity } from "@/lib/inventory/format";
import { WASTE_REASONS, type WasteReason } from "@/lib/inventory/waste";
import { formatRupiah } from "@/lib/menu/format";

const INITIAL_STATE: FormState = {};

export type WasteItemOption = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  unitCost: number;
};

export function WasteForm({ items }: { items: WasteItemOption[] }) {
  const [state, setState] = useState<FormState>(INITIAL_STATE);
  const [pending, startTransition] = useTransition();
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState<WasteReason | "">("");
  const [note, setNote] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState({});
    startTransition(async () => {
      const result = await recordStockWaste({}, formData);
      setState(result);
      if (!result.error) {
        setItemId("");
        setQuantity("");
        setReason("");
        setNote("");
      }
    });
  }

  const selected = items.find((item) => item.id === itemId) ?? null;
  const rawQty = quantity.trim().replace(",", ".");
  const qty = rawQty === "" ? Number.NaN : Number(rawQty);
  const validQty = Number.isFinite(qty) && qty > 0 && qty <= 1_000_000;
  const exceedsStock =
    selected !== null && validQty && qty > selected.stock + 0.0001;
  const nextStock =
    selected !== null && validQty && reason !== "" && !exceedsStock
      ? roundQuantity(selected.stock - qty)
      : null;
  const estimatedCost =
    selected !== null && validQty
      ? Math.round(qty * selected.unitCost)
      : 0;
  const noteRequired = reason === "other";

  return (
    <form onSubmit={handleSubmit} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-red/10 text-ios-red">
          <Trash2 className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
            Catat bahan terbuang
          </h2>
          <p className="mt-0.5 text-[13px] text-ios-secondary">
            Stok berkurang otomatis. Nilai bahan memakai HPP saat dicatat dan
            masuk laporan food cost aktual.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Bahan" htmlFor="waste-item">
          <Select
            id="waste-item"
            name="itemId"
            value={itemId}
            onChange={(event) => setItemId(event.target.value)}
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
          label="Jumlah terbuang"
          htmlFor="waste-quantity"
          hint={
            selected
              ? `Satuan: ${selected.unit}. Stok tersedia ${formatQuantity(selected.stock)} ${selected.unit}.`
              : "Pilih bahan dulu."
          }
        >
          <Input
            id="waste-quantity"
            name="quantity"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            placeholder="Contoh: 1"
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Alasan" htmlFor="waste-reason">
          <Select
            id="waste-reason"
            name="reason"
            value={reason}
            onChange={(event) =>
              setReason(event.target.value as WasteReason | "")
            }
            required
          >
            <option value="" disabled>
              Pilih alasan
            </option>
            {WASTE_REASONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={noteRequired ? "Catatan (wajib)" : "Catatan (opsional)"}
          htmlFor="waste-note"
        >
          <Input
            id="waste-note"
            name="note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={
              noteRequired ? "Jelaskan bahan terbuang" : "Contoh: kemasan bocor"
            }
            autoComplete="off"
            maxLength={200}
            required={noteRequired}
          />
        </Field>
      </div>

      {selected ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-ios-fill px-4 py-3 text-[13px]">
          <span
            className={
              exceedsStock ? "font-medium text-ios-red" : "text-ios-secondary"
            }
          >
            {exceedsStock
              ? `Jumlah melebihi stok ${selected.name} (${formatQuantity(selected.stock)} ${selected.unit}).`
              : nextStock !== null
                ? `Stok ${selected.name}: ${formatQuantity(selected.stock)} → ${formatQuantity(nextStock)} ${selected.unit}`
                : `Stok ${selected.name}: ${formatQuantity(selected.stock)} ${selected.unit}`}
          </span>
          <span className="font-semibold">
            Nilai terbuang {formatRupiah(estimatedCost)}
          </span>
        </div>
      ) : null}

      {selected && selected.unitCost === 0 ? (
        <p className="mt-2 text-[12px] text-ios-secondary">
          HPP {selected.name} belum diisi, jadi nilai terbuang dihitung Rp 0.
          Lengkapi HPP lewat Belanja stok atau ubah bahan.
        </p>
      ) : null}

      <div className="mt-5 flex justify-end">
        <Button
          type="submit"
          disabled={
            pending ||
            items.length === 0 ||
            !selected ||
            !validQty ||
            !reason ||
            exceedsStock
          }
          className="rounded-full px-5"
        >
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Trash2 className="h-4 w-4" />
              Catat bahan terbuang
            </>
          )}
        </Button>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-center text-[13px] text-ios-secondary">
          Belum ada bahan aktif dengan stok tersedia.
        </p>
      ) : null}
    </form>
  );
}
