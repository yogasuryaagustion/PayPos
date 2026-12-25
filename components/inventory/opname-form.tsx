"use client";

import { useActionState, useMemo, useState } from "react";
import { ClipboardCheck, LoaderCircle } from "lucide-react";
import { saveStockOpname, type FormState } from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Field, Input } from "@/components/ui/input";
import { formatQuantity } from "@/lib/inventory/format";
import { cn } from "@/lib/cn";

const INITIAL_STATE: FormState = {};

export type OpnameItemOption = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  unitCost: number;
};

export function OpnameForm({ items }: { items: OpnameItemOption[] }) {
  const [state, formAction, pending] = useActionState(
    saveStockOpname,
    INITIAL_STATE,
  );
  const [counts, setCounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((item) => [item.id, String(item.stock)])),
  );

  const changes = useMemo(() => {
    return items
      .map((item) => {
        const raw = (counts[item.id] ?? "").trim().replace(",", ".");
        if (raw === "") return null;
        const counted = Number(raw);
        if (!Number.isFinite(counted) || counted < 0) return null;
        const delta = Math.round((counted - item.stock) * 1000) / 1000;
        if (Math.abs(delta) < 0.0001) return null;
        return { item, counted, delta };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [counts, items]);

  return (
    <form action={formAction} className="ios-card p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
          <ClipboardCheck className="h-[18px] w-[18px]" />
        </span>
        <div>
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
            Hitung stok fisik
          </h2>
          <p className="mt-0.5 text-[13px] text-ios-secondary">
            Isi jumlah hasil hitung. Stok yang berbeda akan disesuaikan dan
            dicatat sebagai penyesuaian stok opname.
          </p>
        </div>
      </div>

      {state.error ? <InlineAlert message={state.error} /> : null}
      {state.success ? <InlineSuccess message={state.success} /> : null}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead>
            <tr className="border-b border-white/55 text-[12px] text-ios-secondary">
              <th className="py-2 pr-3 font-medium">Bahan</th>
              <th className="py-2 pr-3 font-medium">Stok sistem</th>
              <th className="py-2 pr-3 font-medium">Hasil hitung</th>
              <th className="py-2 font-medium">Selisih</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/45">
            {items.map((item) => {
              const raw = (counts[item.id] ?? "").trim().replace(",", ".");
              const counted = raw === "" ? Number.NaN : Number(raw);
              const delta = Number.isFinite(counted)
                ? Math.round((counted - item.stock) * 1000) / 1000
                : 0;
              return (
                <tr key={item.id}>
                  <td className="py-2.5 pr-3">
                    <span className="font-medium">{item.name}</span>
                    <span className="ml-1.5 text-[12px] text-ios-secondary">
                      ({item.unit})
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 text-ios-secondary">
                    {formatQuantity(item.stock)} {item.unit}
                  </td>
                  <td className="py-2.5 pr-3">
                    <Input
                      name={`count_${item.id}`}
                      inputMode="decimal"
                      value={counts[item.id] ?? ""}
                      onChange={(event) =>
                        setCounts((current) => ({
                          ...current,
                          [item.id]: event.target.value,
                        }))
                      }
                      aria-label={`Hasil hitung ${item.name}`}
                      className="h-9 w-28 text-[13px]"
                    />
                  </td>
                  <td
                    className={cn(
                      "py-2.5 font-semibold",
                      Math.abs(delta) < 0.0001
                        ? "text-ios-secondary"
                        : delta > 0
                          ? "text-[#1f8f3f]"
                          : "text-ios-red",
                    )}
                  >
                    {Math.abs(delta) < 0.0001
                      ? "—"
                      : `${delta > 0 ? "+" : ""}${formatQuantity(delta)} ${item.unit}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-ios-secondary">
          Belum ada bahan aktif untuk dihitung.
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Catatan opname (opsional)" htmlFor="opname-note">
          <Input
            id="opname-note"
            name="note"
            placeholder="Contoh: opname akhir bulan"
            autoComplete="off"
            maxLength={200}
          />
        </Field>
        <Button
          type="submit"
          disabled={pending || items.length === 0 || changes.length === 0}
          className="rounded-full px-5"
        >
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : (
            <>
              <ClipboardCheck className="h-4 w-4" />
              Simpan opname ({changes.length} selisih)
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
