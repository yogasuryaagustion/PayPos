"use client";

import { useActionState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { createProduct, type FormState } from "@/app/actions/menu";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/flash";
import { Field, Input, Select, Textarea } from "@/components/ui/input";

const INITIAL_STATE: FormState = {};

export type CategoryOption = { id: string; name: string };

export function CreateProductForm({
  categories,
}: {
  categories: CategoryOption[];
}) {
  const [state, formAction, pending] = useActionState(
    createProduct,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-blue-soft text-ios-blue">
          <Plus className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">
            Tambah produk
          </h2>
          <p className="text-[13px] text-ios-secondary">
            Isi nama dan harga dasar. Variasi dan topping diatur setelah produk
            dibuat.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nama produk" htmlFor="product-name">
          <Input
            id="product-name"
            name="name"
            placeholder="Contoh: Nasi Goreng Spesial"
            autoComplete="off"
            required
            maxLength={80}
          />
        </Field>
        <Field label="Kategori" htmlFor="product-category">
          <Select id="product-category" name="categoryId" defaultValue="">
            <option value="">Tanpa kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Harga dasar" htmlFor="product-price">
          <Input
            id="product-price"
            name="basePrice"
            inputMode="numeric"
            placeholder="Contoh: 25000"
            autoComplete="off"
            required
          />
        </Field>
        <Field label="Deskripsi (opsional)" htmlFor="product-description">
          <Textarea
            id="product-description"
            name="description"
            placeholder="Bahan atau catatan singkat"
            maxLength={300}
          />
        </Field>
      </div>

      <div className="mt-5 flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Tambah produk
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
