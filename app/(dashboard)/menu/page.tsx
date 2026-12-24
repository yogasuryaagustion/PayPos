import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Pencil, Search, SlidersHorizontal } from "lucide-react";
import {
  deleteCategory,
  deleteProduct,
  toggleCategoryActive,
  toggleProductActive,
  updateCategory,
} from "@/app/actions/menu";
import { CreateCategoryForm } from "@/components/menu/create-category-form";
import { CreateProductForm } from "@/components/menu/create-product-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Flash } from "@/components/ui/flash";
import { Input, Select } from "@/components/ui/input";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah, UUID_RE } from "@/lib/menu/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Menu",
};

export default function MenuPage({ searchParams }: PageProps<"/menu">) {
  return (
    <Suspense fallback={<MenuSkeleton />}>
      <MenuContent searchParams={searchParams} />
    </Suspense>
  );
}

type CategoryData = {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
};

type ProductData = {
  id: string;
  name: string;
  basePrice: number;
  isActive: boolean;
  categoryName: string | null;
  variantCount: number;
};

async function MenuContent({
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

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const kategori =
    typeof params.kategori === "string" && UUID_RE.test(params.kategori)
      ? params.kategori
      : "";

  let productQuery = supabase
    .from("products")
    .select(
      "id, name, base_price, is_active, category_id, category:categories(name)",
    )
    .order("name");

  if (q) {
    productQuery = productQuery.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  }
  if (kategori) {
    productQuery = productQuery.eq("category_id", kategori);
  }

  const [
    { data: categoriesData },
    { data: productsData },
    { data: variantRows },
  ] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, description, is_active")
      .order("sort_order")
      .order("name"),
    productQuery,
    supabase.from("product_variants").select("product_id"),
  ]);

  const categories: CategoryData[] = (categoriesData ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    isActive: Boolean(row.is_active),
  }));

  const variantCounts = new Map<string, number>();
  for (const row of variantRows ?? []) {
    const productId = row.product_id as string;
    variantCounts.set(productId, (variantCounts.get(productId) ?? 0) + 1);
  }

  const products: ProductData[] = (productsData ?? []).map((row) => {
    const relation = row.category as
      | { name?: string }
      | { name?: string }[]
      | null;
    const category = Array.isArray(relation) ? relation[0] : relation;
    return {
      id: row.id as string,
      name: row.name as string,
      basePrice: Number(row.base_price ?? 0),
      isActive: Boolean(row.is_active),
      categoryName: category?.name ?? null,
      variantCount: variantCounts.get(row.id as string) ?? 0,
    };
  });

  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;
  const isFiltered = Boolean(q || kategori);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[34px] leading-tight font-bold tracking-[-0.035em]">
            Menu
          </h1>
          <p className="mt-1.5 text-[15px] text-ios-secondary">
            {canManage
              ? "Kelola produk, kategori, harga, variasi, dan topping."
              : "Lihat daftar produk, kategori, harga, variasi, dan topping."}
          </p>
        </div>
        <Link
          href="/menu/topping"
          className="inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
        >
          <SlidersHorizontal className="h-4 w-4" />
          Grup topping
        </Link>
      </header>

      <Flash ok={ok} error={error} />

      {canManage ? (
        <CreateProductForm
          categories={categories.map((category) => ({
            id: category.id,
            name: category.name,
          }))}
        />
      ) : null}

      <Card className="p-0">
        <div className="space-y-4 px-5 pt-5 pb-4">
          <div>
            <CardTitle>Daftar produk</CardTitle>
            <CardDescription>
              {products.length} produk
              {isFiltered ? " sesuai pencarian" : " terdaftar"}.
            </CardDescription>
          </div>
          <form
            method="get"
            action="/menu"
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Cari nama produk…"
                aria-label="Cari produk"
                className="pl-10"
              />
            </div>
            <Select
              name="kategori"
              defaultValue={kategori}
              aria-label="Filter kategori"
              className="sm:w-[180px]"
            >
              <option value="">Semua kategori</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary">
              Cari
            </Button>
          </form>
        </div>

        <ul className="divide-y divide-ios-separator/70 border-t border-ios-separator/70">
          {products.map((product) => (
            <li
              key={product.id}
              className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/menu/${product.id}`}
                    className="truncate text-[15px] font-semibold text-ios-label hover:text-ios-blue"
                  >
                    {product.name}
                  </Link>
                  {product.categoryName ? (
                    <Badge className="bg-ios-blue-soft text-ios-blue">
                      {product.categoryName}
                    </Badge>
                  ) : (
                    <Badge>Tanpa kategori</Badge>
                  )}
                  <Badge
                    className={
                      product.isActive
                        ? "bg-ios-green/15 text-[#1f8f3f]"
                        : "bg-ios-red/10 text-ios-red"
                    }
                  >
                    {product.isActive ? "Aktif" : "Nonaktif"}
                  </Badge>
                </div>
                <p className="mt-1 text-[13px] text-ios-secondary">
                  {formatRupiah(product.basePrice)}
                  {product.variantCount > 0
                    ? ` · ${product.variantCount} variasi`
                    : " · tanpa variasi"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Link
                  href={`/menu/${product.id}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/85 bg-white/55 px-3.5 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {canManage ? "Atur" : "Lihat"}
                </Link>

                {canManage ? (
                  <>
                    <form action={toggleProductActive}>
                      <input type="hidden" name="id" value={product.id} />
                      <input
                        type="hidden"
                        name="active"
                        value={product.isActive ? "false" : "true"}
                      />
                      <Button
                        type="submit"
                        variant={product.isActive ? "secondary" : "primary"}
                        size="sm"
                      >
                        {product.isActive ? "Nonaktifkan" : "Aktifkan"}
                      </Button>
                    </form>
                    <form action={deleteProduct}>
                      <input type="hidden" name="id" value={product.id} />
                      <ConfirmButton
                        type="submit"
                        variant="danger"
                        size="sm"
                        confirm={`Hapus produk "${product.name}" beserta variasi dan pengaturan toppingnya?`}
                      >
                        Hapus
                      </ConfirmButton>
                    </form>
                  </>
                ) : null}
              </div>
            </li>
          ))}
          {products.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              {isFiltered
                ? "Tidak ada produk yang cocok dengan pencarian."
                : "Belum ada produk. Tambah produk pertama untuk mulai."}
            </li>
          ) : null}
        </ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <div className="px-5 pt-5 pb-4">
            <CardTitle>Kategori</CardTitle>
            <CardDescription>
              {categories.length} kategori tersedia.
            </CardDescription>
          </div>
          <ul className="divide-y divide-white/55 border-t border-white/55">
            {categories.map((category) => (
              <li key={category.id} className="space-y-2 px-5 py-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  {canManage ? (
                    <form
                      action={updateCategory}
                      className="flex w-full min-w-0 items-center gap-2"
                    >
                      <input type="hidden" name="id" value={category.id} />
                      <Input
                        name="name"
                        defaultValue={category.name}
                        aria-label={`Nama kategori ${category.name}`}
                        maxLength={80}
                        required
                        className="h-10 min-w-0 flex-1 text-[14px]"
                      />
                      <Button type="submit" variant="secondary" size="sm">
                        Simpan
                      </Button>
                    </form>
                  ) : (
                    <p className="flex-1 text-[15px] font-semibold">
                      {category.name}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    className={
                      category.isActive
                        ? "bg-ios-green/15 text-[#1f8f3f]"
                        : "bg-ios-red/10 text-ios-red"
                    }
                  >
                    {category.isActive ? "Aktif" : "Nonaktif"}
                  </Badge>

                  {canManage ? (
                    <>
                      <form action={toggleCategoryActive}>
                        <input type="hidden" name="id" value={category.id} />
                        <input
                          type="hidden"
                          name="active"
                          value={category.isActive ? "false" : "true"}
                        />
                        <Button
                          type="submit"
                          variant={
                            category.isActive ? "secondary" : "primary"
                          }
                          size="sm"
                        >
                          {category.isActive ? "Nonaktifkan" : "Aktifkan"}
                        </Button>
                      </form>
                      <form action={deleteCategory}>
                        <input type="hidden" name="id" value={category.id} />
                        <ConfirmButton
                          type="submit"
                          variant="danger"
                          size="sm"
                          confirm={`Hapus kategori "${category.name}"? Produk di dalamnya tetap ada tanpa kategori.`}
                        >
                          Hapus
                        </ConfirmButton>
                      </form>
                    </>
                  ) : null}
                </div>
                {category.description ? (
                  <p className="text-[13px] text-ios-secondary">
                    {category.description}
                  </p>
                ) : null}
              </li>
            ))}
            {categories.length === 0 ? (
              <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
                Belum ada kategori.
              </li>
            ) : null}
          </ul>
        </Card>

        {canManage ? (
          <CreateCategoryForm />
        ) : (
          <Card>
            <CardTitle>Hak akses</CardTitle>
            <CardDescription>
              Anda hanya dapat melihat menu. Hubungi administrator atau manajer
              untuk mengubah produk, kategori, variasi, dan topping.
            </CardDescription>
          </Card>
        )}
      </div>
    </div>
  );
}

function MenuSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-9 w-48 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[292px] animate-pulse rounded-[22px] bg-white/70" />
      <div className="h-[320px] animate-pulse rounded-[22px] bg-white/70" />
    </div>
  );
}
