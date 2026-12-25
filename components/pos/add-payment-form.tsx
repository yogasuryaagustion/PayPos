"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Wallet } from "lucide-react";
import { addOrderPayment, type FormState } from "@/app/actions/pos";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/menu/format";
import { cn } from "@/lib/cn";
import type { PaymentMethod } from "@/lib/pos/order";

const INITIAL_STATE: FormState = {};

export function AddPaymentForm({
  orderId,
  remaining,
}: {
  orderId: string;
  remaining: number;
}) {
  const [state, formAction, pending] = useActionState(
    addOrderPayment,
    INITIAL_STATE,
  );
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState(String(Math.max(0, remaining)));

  const digits = amount.replace(/[^0-9]/g, "");
  const tendered = digits ? Number(digits) : 0;
  const applied = method === "cash" ? Math.min(tendered, remaining) : tendered;
  const change = method === "cash" ? Math.max(0, tendered - applied) : 0;
  const invalid =
    remaining > 0 &&
    (tendered <= 0 || (method === "qris" && tendered > remaining));

  return (
    <form action={formAction} className="mt-4 space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="method" value={method} />

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid grid-cols-2 gap-1 rounded-full bg-white/35 p-1 sm:max-w-[260px]">
        {(["cash", "qris"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => {
              setMethod(option);
              setAmount(String(remaining));
            }}
            aria-pressed={method === option}
            className={cn(
              "h-9 cursor-pointer rounded-full text-[13px] font-semibold transition",
              method === option
                ? "bg-white text-ios-label shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                : "text-ios-secondary hover:text-ios-label",
            )}
          >
            {option === "cash" ? "Tunai" : "QRIS"}
          </button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field
          label={method === "cash" ? "Uang tunai diterima (Rp)" : "Nominal QRIS (Rp)"}
          htmlFor="add-payment-amount"
        >
          <Input
            id="add-payment-amount"
            name="amount"
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            autoComplete="off"
            required
          />
        </Field>
        <Button type="submit" disabled={pending || invalid}>
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Wallet className="h-4 w-4" />
          )}
          Catat pembayaran
        </Button>
      </div>

      <p className="text-[13px] text-ios-secondary">
        {method === "cash" ? (
          <>
            Dicatat {formatRupiah(applied)}
            {change > 0 ? ` · kembalian ${formatRupiah(change)}` : ""} · sisa
            tagihan {formatRupiah(Math.max(0, remaining - applied))}
          </>
        ) : (
          <>
            QRIS dicatat sesuai nominal. Sisa tagihan{" "}
            {formatRupiah(Math.max(0, remaining - applied))}.
          </>
        )}
      </p>
    </form>
  );
}
