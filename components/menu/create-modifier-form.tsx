"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createModifier, type FormState } from "@/app/actions/menu";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export function CreateModifierForm({ groupId }: { groupId: string }) {
  const [state, formAction, pending] = useActionState(
    createModifier,
    INITIAL_STATE,
  );

  return (
    <form
      action={formAction}
      className="mt-4 rounded-2xl border border-white/60 bg-white/30 p-4 backdrop-blur-sm"
    >
      <input type="hidden" name="groupId" value={groupId} />
      <p className="mb-3 text-[13px] font-medium text-ios-secondary">
        Tambah pilihan
      </p>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Nama pilihan" htmlFor="modifier-name">
          <Input
            id="modifier-name"
            name="name"
            placeholder="Contoh: Keju"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Harga tambahan" htmlFor="modifier-price">
          <Input
            id="modifier-price"
            name="price"
            inputMode="numeric"
            placeholder="0"
            autoComplete="off"
            required
          />
        </Field>
        <Button
          type="submit"
          disabled={pending}
          className="h-10 rounded-full px-5"
        >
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
