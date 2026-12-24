import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import {
  deleteModifier,
  deleteModifierGroup,
  toggleModifierGroupActive,
  updateModifier,
  updateModifierGroup,
} from "@/app/actions/menu";
import { CreateModifierForm } from "@/components/menu/create-modifier-form";
import { CreateModifierGroupForm } from "@/components/menu/create-modifier-group-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Field, Input, Select } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/menu/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Grup topping",
};

export default function ToppingPage({
  searchParams,
}: PageProps<"/menu/topping">) {
  return (
    <Suspense fallback={<ToppingSkeleton />}>
      <ToppingContent searchParams={searchParams} />
    </Suspense>
  );
}

type ModifierOption = { id: string; name: string; price: number };
type GroupData = {
  id: string;
  name: string;
  description: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  isActive: boolean;
  options: ModifierOption[];
};

async function ToppingContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, params] = await Promise.all([
    requirePermission(PERMISSIONS.productsView),
    searchParams,
  ]);
  const canManage = session.permissions.includes(PERMISSIONS.productsManage);
  const supabase = await createClient();

  const [{ data: groupsData }, { data: optionsData }] = await Promise.all([
    supabase
      .from("modifier_groups")
      .select("id, name, description, is_required, min_select, max_select, is_active")
      .order("sort_order")
      .order("name"),
    supabase
      .from("modifiers")
      .select("id, group_id, name, price")
      .order("sort_order")
      .order("name"),
  ]);

  const optionsByGroup = new Map<string, ModifierOption[]>();
  for (const row of optionsData ?? []) {
    const groupId = row.group_id as string;
    const list = optionsByGroup.get(groupId) ?? [];
    list.push({
      id: row.id as string,
      name: row.name as string,
      price: Number(row.price ?? 0),
    });
    optionsByGroup.set(groupId, list);
  }

  const groups: GroupData[] = (groupsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? "",
    isRequired: Boolean(row.is_required),
    minSelect: Number(row.min_select ?? 0),
    maxSelect: Number(row.max_select ?? 1),
    isActive: Boolean(row.is_active),
    options: optionsByGroup.get(row.id as string) ?? [],
  }));

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/menu"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke menu
        </Link>
      </div>

      <header>
        <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
          Grup topping
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          {canManage
            ? "Atur pilihan tambahan seperti level pedas, saus, atau extra topping. Lalu pilih grup di halaman produk untuk memakainya."
            : "Daftar pilihan tambahan seperti level pedas, saus, atau extra topping."}
        </p>
      </header>

      <Flash ok={ok} error={error} />

      {canManage ? <CreateModifierGroupForm /> : null}

      {groups.length === 0 ? (
        <Card>
          <CardTitle>Belum ada grup topping</CardTitle>
          <CardDescription>
            Buat grup topping pertama, lalu tambahkan pilihan di dalamnya.
          </CardDescription>
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => (
            <Card key={group.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{group.name}</CardTitle>
                    <Badge
                      className={
                        group.isActive
                          ? "bg-ios-green/18 text-[#1f9d48]"
                          : "bg-ios-red/10 text-ios-red"
                      }
                    >
                      {group.isActive ? "Aktif" : "Nonaktif"}
                    </Badge>
                    {group.isRequired ? (
                      <Badge className="bg-ios-orange/15 text-[#b25e00]">
                        Wajib
                      </Badge>
                    ) : null}
                    <span className="text-[12px] font-medium text-ios-secondary">
                      Pilih {group.minSelect}–{group.maxSelect}
                    </span>
                  </div>
                  {group.description ? (
                    <CardDescription>{group.description}</CardDescription>
                  ) : null}
                </div>

                {canManage ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <form action={toggleModifierGroupActive}>
                      <input type="hidden" name="id" value={group.id} />
                      <input
                        type="hidden"
                        name="active"
                        value={group.isActive ? "false" : "true"}
                      />
                      <Button
                        type="submit"
                        variant={group.isActive ? "secondary" : "primary"}
                        size="sm"
                        className="rounded-full px-4"
                      >
                        {group.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </form>
                    <form action={deleteModifierGroup}>
                      <input type="hidden" name="id" value={group.id} />
                      <ConfirmButton
                        type="submit"
                        variant="danger"
                        size="sm"
                        className="rounded-full px-4"
                        confirm={`Hapus grup topping "${group.name}" beserta semua pilihannya?`}
                      >
                        Hapus grup
                      </ConfirmButton>
                    </form>
                  </div>
                ) : null}
              </div>

              {canManage ? (
                <details className="group mt-4 rounded-[16px] border border-white/70 bg-white/30">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-[14px] font-semibold text-ios-label">
                    Ubah pengaturan grup
                    <ChevronRight className="h-4 w-4 text-ios-secondary transition group-open:rotate-90" />
                  </summary>
                  <form
                    action={updateModifierGroup}
                    className="space-y-4 border-t border-white/60 px-4 py-4"
                  >
                    <input type="hidden" name="id" value={group.id} />
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Nama grup"
                        htmlFor={`group-name-${group.id}`}
                      >
                        <Input
                          id={`group-name-${group.id}`}
                          name="name"
                          defaultValue={group.name}
                          required
                          maxLength={80}
                          autoComplete="off"
                        />
                      </Field>
                      <Field
                        label="Deskripsi (opsional)"
                        htmlFor={`group-desc-${group.id}`}
                      >
                        <Input
                          id={`group-desc-${group.id}`}
                          name="description"
                          defaultValue={group.description}
                          maxLength={300}
                          autoComplete="off"
                        />
                      </Field>
                      <Field
                        label="Minimum pilihan"
                        htmlFor={`group-min-${group.id}`}
                      >
                        <Select
                          id={`group-min-${group.id}`}
                          name="minSelect"
                          defaultValue={String(group.minSelect)}
                        >
                          {Array.from({ length: 11 }, (_, i) => (
                            <option key={i} value={i}>
                              {i}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field
                        label="Maksimum pilihan"
                        htmlFor={`group-max-${group.id}`}
                      >
                        <Select
                          id={`group-max-${group.id}`}
                          name="maxSelect"
                          defaultValue={String(group.maxSelect)}
                        >
                          {Array.from({ length: 10 }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                              {i + 1}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>
                    <label className="flex cursor-pointer items-center gap-2.5 text-[14px]">
                      <input
                        type="checkbox"
                        name="isRequired"
                        defaultChecked={group.isRequired}
                        className="h-4 w-4 cursor-pointer accent-[#007aff]"
                      />
                      Wajib dipilih untuk produk yang memakai grup ini
                    </label>
                    <div className="flex justify-end">
                      <Button type="submit" size="sm">
                        Simpan pengaturan
                      </Button>
                    </div>
                  </form>
                </details>
              ) : null}

              <div className="mt-4">
                <p className="text-[13px] font-medium text-ios-secondary">
                  Pilihan ({group.options.length})
                </p>

                {group.options.length > 0 ? (
                  <ul className="mt-2 space-y-2">
                    {group.options.map((option) => (
                      <li key={option.id}>
                        {canManage ? (
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <form
                              action={updateModifier}
                              className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center"
                            >
                              <input type="hidden" name="id" value={option.id} />
                              <Input
                                name="name"
                                defaultValue={option.name}
                                aria-label={`Nama pilihan ${option.name}`}
                                maxLength={80}
                                required
                                className="h-10 text-[14px]"
                              />
                              <Input
                                name="price"
                                inputMode="numeric"
                                defaultValue={String(option.price)}
                                aria-label={`Harga pilihan ${option.name}`}
                                required
                                className="h-10 text-[14px]"
                              />
                              <Button
                                type="submit"
                                variant="secondary"
                                size="sm"
                                className="h-9 shrink-0 rounded-full px-4"
                              >
                                Simpan
                              </Button>
                            </form>
                            <form action={deleteModifier} className="shrink-0">
                              <input type="hidden" name="id" value={option.id} />
                              <ConfirmButton
                                type="submit"
                                variant="danger"
                                size="sm"
                                className="h-9 rounded-full px-4"
                                confirm={`Hapus pilihan "${option.name}"?`}
                              >
                                Hapus
                              </ConfirmButton>
                            </form>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between rounded-2xl border border-ios-separator/70 px-3.5 py-2.5 text-[14px]">
                            <span className="font-medium">{option.name}</span>
                            <span>
                              {option.price > 0
                                ? `+${formatRupiah(option.price)}`
                                : "Gratis"}
                            </span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 rounded-2xl border border-white/60 bg-white/30 px-4 py-3 text-[13px] text-ios-secondary">
                    Belum ada pilihan di grup ini.
                  </p>
                )}

                {canManage ? <CreateModifierForm groupId={group.id} /> : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      {!canManage ? (
        <Card>
          <CardTitle>Hak akses</CardTitle>
          <CardDescription>
            Anda hanya dapat melihat grup topping. Hubungi administrator atau
            manajer untuk mengubahnya.
          </CardDescription>
        </Card>
      ) : null}
    </div>
  );
}

function ToppingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-36 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-10 w-56 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[292px] animate-pulse rounded-[26px] bg-white/45" />
      <div className="h-[220px] animate-pulse rounded-[26px] bg-white/45" />
    </div>
  );
}
