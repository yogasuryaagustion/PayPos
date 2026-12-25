"use client";

import { useActionState, useState } from "react";
import { ArrowDownUp, LoaderCircle } from "lucide-react";
import { addCashMovement, type FormState } from "@/app/actions/pos";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import {
  CASH_MOVEMENT_HINT,
  type CashMovementType,
} from "@/lib/pos/cash";

const INITIAL_STATE: FormState = {};

const TYPE_OPTIONS: { value: CashMovementType; label: string }[] = [
  { value: "in", label: "Kas masuk" },
  { value: "out", label: "Kas keluar" },
  { value: "deposit", label: "Setoran" },
];

export function CashMovementForm({ sessionId }: { sessionId: string }) {
  const [state, formAction, pending] = useActionState(
    addCashMovement,
    INITIAL_STATE,
  );
  const [type, setType] = useState<CashMovementType>("out");

  return (
    <form action={formAction} className="mt-5 border-t border-ios-separator/70 pt-5">
      <input type="hidden" name="sessionId" value={sessionId} />
      <div className="mb-3">
        <h3 className="text-[15px] font-semibold">Kas masuk, keluar, dan setoran</h3>
        <p className="mt-0.5 text-[13px] text-ios-secondary">
          Catat uang tunai yang masuk atau keluar dari laci selama sesi berjalan.
          {CASH_MOVEMENT_HINT[type]}
        </p>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-3 sm:grid-cols-[140px_150px_1fr_auto] sm:items-end">
        <Field label="Jenis" htmlFor="cash-movement-type">
          <Select
            id="cash-movement-type"
            name="type"
            value={type}
            onChange={(event) => setType(event.target.value as CashMovementType)}
          >
            {TYPE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Nominal (Rp)" htmlFor="cash-movement-amount">
          <Input
            id="cash-movement-amount"
            name="amount"
            inputMode="numeric"
            placeholder="Contoh: 50000"
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Catatan" htmlFor="cash-movement-note">
          <Input
            id="cash-movement-note"
            name="note"
            placeholder="Contoh: beli gas, setor ke bank"
            autoComplete="off"
            minLength={2}
            maxLength={200}
            required
          />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <ArrowDownUp className="h-4 w-4" />
          )}
          Catat
        </Button>
      </div>
    </form>
  );
}
