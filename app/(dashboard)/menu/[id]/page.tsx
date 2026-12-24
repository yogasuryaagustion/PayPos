import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Layers, SlidersHorizontal } from "lucide-react";
import {
  deleteProduct,
  deleteVariant,
  setProductModifierGroups,
  toggleProductActive,
  updateProduct,
  updateVariant,
} from "@/app/actions/menu";
import { CreateVariantForm } from "@/components/menu/create-variant-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Detail produk",
};

export default function ProductDetailPage({
  params,
  searchParams,
}: PageProps<"/menu/[id]">) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ProductDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

type VariantData = { id: string; name: string; price: number };
type ModifierOption = { id: string; name: string; price: number };
type ModifierGroupData = {
  id: string;
  name: string;
  description: string | null;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  isActive: boolean;
  options: ModifierOption[];
};

async function ProductDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, session, query] = await Promise.all([
    params,
    requirePermission(PERMISSIONS.productsView),
    searchParams,
  ]);

  if (!UUID_RE.test(id)) notFound();

  const canManage = session.permissions.includes(PERMISSIONS.productsManage);
  const supabase = await createClient();

  const [
    { data: product },
    { data: variantsData },
    { data: categoriesData },
    { data: groupsData },
    { data: optionsData },
    { data: linksData },
  ] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, description, base_price, is_active, category_id")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("product_variants")
      .select("id, name, price")
      .eq("product_id", id)
      .order("sort_order")
      .order("name"),
    supabase
      .from("categories")
      .select("id, name")
      .order("sort_order")
      .order("name"),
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
    supabase
      .from("product_modifier_groups")
      .select("group_id")
      .eq("product_id", id),
  ]);

  if (!product) notFound();

  const categories = (categoriesData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
  }));

  const variants: VariantData[] = (variantsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    price: Number(row.price ?? 0),
  }));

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

  const groups: ModifierGroupData[] = (groupsData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    isRequired: Boolean(row.is_required),
    minSelect: Number(row.min_select ?? 0),
    maxSelect: Number(row.max_select ?? 1),
    isActive: Boolean(row.is_active),
    options: optionsByGroup.get(row.id as string) ?? [],
  }));

  const linkedGroupIds = new Set(
    (linksData ?? []).map((row) => row.group_id as string),
  );
  const linkedGroups = groups.filter((group) => linkedGroupIds.has(group.id));

  const ok = typeof query.ok === "string" ? query.ok : null;
  const error = typeof query.error === "string" ? query.error : null;

  const productId = product.id as string;
  const productName = product.name as string;
  const productDescription = (product.description as string | null) ?? "";
  const basePrice = Number(product.base_price ?? 0);
  const isActive = Boolean(product.is_active);
  const categoryId = (product.category_id as string | null) ?? "";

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

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">
              {productName}
            </h1>
            <Badge
              className={
                isActive
                  ? "bg-ios-green/15 text-[#1f8f3f]"
                  : "bg-ios-red/10 text-ios-red"
              }
            >
              {isActive ? "Aktif" : "Nonaktif"}
            </Badge>
          </div>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            Harga dasar {formatRupiah(basePrice)}
          </p>
        </div>
        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            <form action={toggleProductActive}>
              <input type="hidden" name="id" value={productId} />
              <input
                type="hidden"
                name="active"
                value={isActive ? "false" : "true"}
              />
              <Button type="submit" variant="secondary">
                {isActive ? "Nonaktifkan produk" : "Aktifkan produk"}
              </Button>
            </form>
            <form action={deleteProduct}>
              <input type="hidden" name="id" value={productId} />
              <ConfirmButton
                type="submit"
                variant="danger"
                confirm={`Hapus produk "${productName}" beserta variasi dan pengaturan toppingnya?`}
              >
                Hapus produk
              </ConfirmButton>
            </form>
          </div>
        ) : null}
      </header>

      <Flash ok={ok} error={error} />

      <Card>
        <CardTitle>Informasi produk</CardTitle>
        <CardDescription>
          Nama, kategori, dan harga dasar yang tampil di kasir.
        </CardDescription>

        {canManage ? (
          <form action={updateProduct} className="mt-4 space-y-4">
            <input type="hidden" name="id" value={productId} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama produk" htmlFor="edit-product-name">
                <Input
                  id="edit-product-name"
                  name="name"
                  defaultValue={productName}
                  required
                  maxLength={80}
                  autoComplete="off"
                />
              </Field>
              <Field label="Kategori" htmlFor="edit-product-category">
                <Select
                  id="edit-product-category"
                  name="categoryId"
                  defaultValue={categoryId}
                >
                  <option value="">Tanpa kategori</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Harga dasar" htmlFor="edit-product-price">
                <Input
                  id="edit-product-price"
                  name="basePrice"
                  inputMode="numeric"
                  defaultValue={String(basePrice)}
                  required
                  autoComplete="off"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Deskripsi (opsional)" htmlFor="edit-product-description">
                  <Textarea
                    id="edit-product-description"
                    name="description"
                    defaultValue={productDescription}
                    maxLength={300}
                  />
                </Field>
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit">Simpan produk</Button>
            </div>
          </form>
        ) : (
          <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
            <div>
              <dt className="text-[13px] text-ios-secondary">Kategori</dt>
              <dd className="font-medium">
                {categories.find((c) => c.id === categoryId)?.name ??
                  "Tanpa kategori"}
              </dd>
            </div>
            <div>
              <dt className="text-[13px] text-ios-secondary">Harga dasar</dt>
              <dd className="font-medium">{formatRupiah(basePrice)}</dd>
            </div>
            {productDescription ? (
              <div className="sm:col-span-2">
                <dt className="text-[13px] text-ios-secondary">Deskripsi</dt>
                <dd className="mt-0.5">{productDescription}</dd>
              </div>
            ) : null}
          </dl>
        )}
      </Card>

      <Card>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-teal/20 text-[#1a7ea8]">
            <Layers className="h-[18px] w-[18px]" />
          </span>
          <div>
            <CardTitle>Variasi &amp; harga</CardTitle>
            <CardDescription>
              {canManage
                ? "Ukuran atau porsi dengan harga sendiri. Kosongkan bila menu hanya punya satu harga."
                : "Ukuran atau porsi dengan harga sendiri."}
            </CardDescription>
          </div>
        </div>

        {variants.length > 0 ? (
          <ul className="mt-4 space-y-2">
            {variants.map((variant) => (
              <li key={variant.id}>
                {canManage ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <form
                      action={updateVariant}
                      className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <input type="hidden" name="id" value={variant.id} />
                      <input
                        type="hidden"
                        name="productId"
                        value={productId}
                      />
                      <Input
                        name="name"
                        defaultValue={variant.name}
                        aria-label={`Nama variasi ${variant.name}`}
                        maxLength={80}
                        required
                        className="h-10 text-[14px] sm:max-w-[240px]"
                      />
                      <Input
                        name="price"
                        inputMode="numeric"
                        defaultValue={String(variant.price)}
                        aria-label={`Harga variasi ${variant.name}`}
                        required
                        className="h-10 text-[14px] sm:max-w-[160px]"
                      />
                      <Button type="submit" variant="secondary" size="sm">
                        Simpan
                      </Button>
                    </form>
                    <form action={deleteVariant}>
                      <input type="hidden" name="id" value={variant.id} />
                      <input
                        type="hidden"
                        name="productId"
                        value={productId}
                      />
                      <ConfirmButton
                        type="submit"
                        variant="danger"
                        size="sm"
                        confirm={`Hapus variasi "${variant.name}"?`}
                      >
                        Hapus
                      </ConfirmButton>
                    </form>
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-2xl border border-ios-separator/70 px-3.5 py-2.5 text-[14px]">
                    <span className="font-medium">{variant.name}</span>
                    <span>{formatRupiah(variant.price)}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-2xl border border-white/60 bg-white/30 px-4 py-3.5 text-[14px] text-ios-secondary">
            Belum ada variasi. Produk memakai harga dasar.
          </p>
        )}

        {canManage ? <CreateVariantForm productId={productId} /> : null}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-purple/10 text-ios-purple">
            <SlidersHorizontal className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0 flex-1">
            <CardTitle>Topping &amp; modifier</CardTitle>
            <CardDescription>
              {canManage
                ? "Pilih grup topping yang boleh ditambahkan untuk produk ini."
                : "Grup topping yang tersedia untuk produk ini."}
            </CardDescription>
          </div>
          <Link
            href="/menu/topping"
            className="text-[14px] font-medium text-ios-blue hover:underline"
          >
            {canManage ? "Kelola grup" : "Lihat grup topping"}
          </Link>
        </div>

        {!canManage ? (
          linkedGroups.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-white/60 bg-white/30 px-4 py-3.5 text-[14px] text-ios-secondary">
              Produk ini tidak memakai topping.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {linkedGroups.map((group) => (
                <li
                  key={group.id}
                  className="rounded-2xl border border-white/65 bg-white/30 px-3.5 py-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold">
                      {group.name}
                    </span>
                    {group.isRequired ? (
                      <Badge className="bg-ios-orange/15 text-[#b25e00]">
                        Wajib
                      </Badge>
                    ) : null}
                    <Badge>
                      Pilih {group.minSelect}–{group.maxSelect}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[13px] text-ios-secondary">
                    {optionsSummary(group)}
                  </p>
                </li>
              ))}
            </ul>
          )
        ) : groups.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-white/60 bg-white/30 px-4 py-3.5 text-[14px] text-ios-secondary">
            Belum ada grup topping. Buat grup di halaman Grup topping terlebih
            dahulu.
          </p>
        ) : (
          <form action={setProductModifierGroups} className="mt-4 space-y-2">
            <input type="hidden" name="productId" value={productId} />
            <ul className="space-y-2">
              {groups.map((group) => (
                <li key={group.id}>
                  <label
                    className={`flex items-start gap-3 rounded-2xl border border-white/65 bg-white/30 px-3.5 py-3 ${
                      canManage ? "cursor-pointer hover:bg-white/50" : ""
                    }`}
                  >
                    <input
                      type="checkbox"
                      name="groupIds"
                      value={group.id}
                      defaultChecked={linkedGroupIds.has(group.id)}
                      disabled={!canManage}
                      className="mt-0.5 h-4 w-4 accent-[#007aff]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-semibold">
                          {group.name}
                        </span>
                        {group.isRequired ? (
                          <Badge className="bg-ios-orange/15 text-[#b25e00]">
                            Wajib
                          </Badge>
                        ) : null}
                        {!group.isActive ? (
                          <Badge className="bg-ios-red/10 text-ios-red">
                            Nonaktif
                          </Badge>
                        ) : null}
                        <Badge>
                          Pilih {group.minSelect}–{group.maxSelect}
                        </Badge>
                      </span>
                      <span className="mt-1 block text-[13px] text-ios-secondary">
                        {optionsSummary(group)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {canManage ? (
              <div className="flex justify-end pt-1">
                <Button type="submit">Simpan topping</Button>
              </div>
            ) : null}
          </form>
        )}
      </Card>
    </div>
  );
}

function optionsSummary(group: ModifierGroupData) {
  return group.options.length > 0
    ? group.options
        .map((option) =>
          option.price > 0
            ? `${option.name} (+${formatRupiah(option.price)})`
            : option.name,
        )
        .join(", ")
    : "Belum ada pilihan.";
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-36 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-9 w-64 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[280px] animate-pulse rounded-[22px] bg-white/70" />
      <div className="h-[220px] animate-pulse rounded-[22px] bg-white/70" />
    </div>
  );
}
