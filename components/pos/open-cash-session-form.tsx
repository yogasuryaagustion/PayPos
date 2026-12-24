"use client";

import { useActionState } from "react";
import { LoaderCircle, Wallet } from "lucide-react";
import { openCashSession, type FormState } from "@/app/actions/pos";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function OpenCashSessionForm() {
  const [state, formAction, pending] = useActionState(
    openCashSession,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-green/15 text-[#1f8f3f]">
          <Wallet className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
            Buka sesi kas
          </h2>
          <p className="text-[13px] text-ios-secondary">
            Masukkan uang tunai di laci kas sebelum transaksi pertama.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Modal awal (Rp)" htmlFor="opening-cash">
          <Input
            id="opening-cash"
            name="openingCash"
            inputMode="numeric"
            placeholder="Contoh: 200000"
            autoComplete="off"
            required
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Wallet className="h-4 w-4" />
          )}
          Buka sesi kas
        </Button>
      </div>
    </form>
  );
}
