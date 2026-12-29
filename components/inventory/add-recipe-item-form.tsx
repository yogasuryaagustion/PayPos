"use client";

import { useActionState, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { addRecipeItem, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Input, Select } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export type RecipeItemOption = {
  id: string;
  name: string;
  unit: string;
};

export function AddRecipeItemForm({
  productId,
  items,
}: {
  productId: string;
  items: RecipeItemOption[];
}) {
  const [state, formAction, pending] = useActionState(
    addRecipeItem,
    INITIAL_STATE,
  );
  const [selectedId, setSelectedId] = useState("");
  const selectedUnit =
    items.find((item) => item.id === selectedId)?.unit ?? "";

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="productId" value={productId} />

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="flex min-w-0 flex-wrap items-end gap-1.5">
        <div className="min-w-0 basis-full flex-1 sm:basis-40">
          <label
            htmlFor={`recipe-item-${productId}`}
            className="mb-1 block text-[12px] font-medium text-ios-secondary"
          >
            Tambah bahan
          </label>
          <Select
            id={`recipe-item-${productId}`}
            name="inventoryItemId"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            required
            className="h-9 text-[13px]"
          >
            <option value="" disabled>
              Pilih bahan
            </option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.unit})
              </option>
            ))}
          </Select>
        </div>
        <div className="w-16">
          <label
            htmlFor={`recipe-qty-${productId}`}
            className="mb-1 block text-[12px] font-medium text-ios-secondary"
          >
            Jumlah
          </label>
          <Input
            id={`recipe-qty-${productId}`}
            name="quantity"
            inputMode="decimal"
            placeholder="0"
            autoComplete="off"
            required
            className="h-9 text-[13px]"
          />
        </div>
        <span className="flex h-9 w-8 items-center truncate text-[12px] text-ios-secondary">
          {selectedUnit}
        </span>
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={pending || items.length === 0}
          className="h-9 rounded-full px-3 text-[12px]"
        >
          {pending ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Plus className="h-3.5 w-3.5" />
          )}
          Tambah
        </Button>
      </div>
    </form>
  );
}
