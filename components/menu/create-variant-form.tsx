"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createVariant, type FormState } from "@/app/actions/menu";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function CreateVariantForm({ productId }: { productId: string }) {
  const [state, formAction, pending] = useActionState(
    createVariant,
    INITIAL_STATE,
  );

  return (
    <form
      action={formAction}
      className="mt-4 rounded-2xl border border-white/60 bg-white/30 p-4 backdrop-blur-sm"
    >
      <input type="hidden" name="productId" value={productId} />
      <p className="mb-3 text-[13px] font-medium text-ios-secondary">
        Tambah variasi
      </p>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Nama variasi" htmlFor="variant-name">
          <Input
            id="variant-name"
            name="name"
            placeholder="Contoh: Large"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Harga" htmlFor="variant-price">
          <Input
            id="variant-price"
            name="price"
            inputMode="numeric"
            placeholder="Contoh: 30000"
            autoComplete="off"
            required
          />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          Tambah
        </Button>
      </div>
    </form>
  );
}
