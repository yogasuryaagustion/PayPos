"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Lock } from "lucide-react";
import { closeCashSession, type FormState } from "@/app/actions/pos";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/flash";
import { Field, Input, Textarea } from "@/components/ui/input";
import { formatRupiah } from "@/lib/menu/format";

const INITIAL_STATE: FormState = {};

export function CloseCashSessionForm({
  sessionId,
  expectedCash,
}: {
  sessionId: string;
  expectedCash: number;
}) {
  const [state, formAction, pending] = useActionState(
    closeCashSession,
    INITIAL_STATE,
  );
  const [closingCash, setClosingCash] = useState(String(expectedCash));

  const digits = closingCash.replace(/[^0-9]/g, "");
  const counted = digits ? Number(digits) : 0;
  const difference = counted - expectedCash;

  return (
    <form action={formAction} className="mt-5 border-t border-ios-separator/70 pt-5">
      <input type="hidden" name="sessionId" value={sessionId} />

      {state.error ? <InlineAlert message={state.error} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Uang fisik di laci (Rp)" htmlFor="closing-cash">
          <Input
            id="closing-cash"
            name="closingCash"
            inputMode="numeric"
            value={closingCash}
            onChange={(event) => setClosingCash(event.target.value)}
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Catatan (opsional)" htmlFor="closing-notes">
          <Textarea
            id="closing-notes"
            name="notes"
            placeholder="Contoh: selisih karena kembalian"
            maxLength={300}
            className="min-h-[44px]"
          />
        </Field>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ios-fill px-4 py-3.5 text-[14px]">
        <div>
          <p className="text-ios-secondary">Uang seharusnya</p>
          <p className="font-semibold">{formatRupiah(expectedCash)}</p>
        </div>
        <div className="text-right">
          <p className="text-ios-secondary">Selisih</p>
          <p
            className={
              difference === 0
                ? "font-semibold text-[#1f8f3f]"
                : difference > 0
                  ? "font-semibold text-[#b25e00]"
                  : "font-semibold text-ios-red"
            }
          >
            {difference > 0 ? "+" : ""}
            {formatRupiah(difference)}
          </p>
        </div>
      </div>

      <div className="mt-4 flex justify-end">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Lock className="h-4 w-4" />
          )}
          Tutup sesi kas
        </Button>
      </div>
    </form>
  );
}
