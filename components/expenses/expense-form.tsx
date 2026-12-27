"use client";

import { useState, useTransition, type FormEvent } from "react";
import { LoaderCircle, Plus, Wallet } from "lucide-react";
import {
  createOperatingExpense,
  type ExpenseFormState,
} from "@/app/actions/expenses";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import { EXPENSE_CATEGORIES } from "@/lib/expenses/constants";
import { formatRupiah } from "@/lib/menu/format";

const INITIAL_STATE: ExpenseFormState = {};

export function ExpenseForm({ defaultDate }: { defaultDate: string }) {
  const [state, setState] = useState<ExpenseFormState>(INITIAL_STATE);
  const [pending, startTransition] = useTransition();
  const [expenseDate, setExpenseDate] = useState(defaultDate);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState({});
    startTransition(async () => {
      const result = await createOperatingExpense({}, formData);
      setState(result);
      if (!result.error) {
        setAmount("");
        setNote("");
      }
    });
  }

  const amountNumber = amount ? Number(amount) : 0;
  const canSubmit =
    expenseDate !== "" &&
    category !== "" &&
    Number.isFinite(amountNumber) &&
    amountNumber > 0 &&
    amountNumber <= 1_000_000_000;

  return (
    <form onSubmit={handleSubmit} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
          <Wallet className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
            Catat biaya operasional
          </h2>
          <p className="mt-0.5 text-[13px] text-ios-secondary">
            Catat pengeluaran toko agar laba bersih di laporan sesuai kondisi
            sebenarnya.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tanggal biaya" htmlFor="expense-date">
            <Input
              id="expense-date"
              name="expenseDate"
              type="date"
              value={expenseDate}
              onChange={(event) => setExpenseDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Kategori" htmlFor="expense-category">
            <Select
              id="expense-category"
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              required
            >
              <option value="" disabled>
                Pilih kategori
              </option>
              {EXPENSE_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Jumlah (Rp)"
          htmlFor="expense-amount"
          hint={
            amountNumber > 0
              ? `Nilai: ${formatRupiah(amountNumber)}`
              : "Masukkan angka tanpa titik atau koma."
          }
        >
          <Input
            id="expense-amount"
            name="amount"
            inputMode="numeric"
            value={amount}
            onChange={(event) =>
              setAmount(event.target.value.replace(/[^0-9]/g, "").slice(0, 10))
            }
            placeholder="Contoh: 500000"
            autoComplete="off"
            required
          />
        </Field>

        <Field label="Keterangan (opsional)" htmlFor="expense-note">
          <Input
            id="expense-note"
            name="note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Contoh: sewa ruko Agustus"
            autoComplete="off"
            maxLength={200}
          />
        </Field>
      </div>

      <div className="mt-5 flex justify-end">
        <Button
          type="submit"
          disabled={pending || !canSubmit}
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
              Simpan biaya
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
