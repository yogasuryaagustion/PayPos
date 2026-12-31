import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { getStoreConfig, type StoreConfig } from "@/lib/settings/store";
import { createAdminClient } from "@/lib/supabase/admin";

type Row = Record<string, unknown>;

export type KasirMenuData = {
  categories: Row[];
  products: Row[];
  variants: Row[];
  modifierGroups: Row[];
  modifiers: Row[];
  productModifierGroups: Row[];
};

/**
 * Reads the menu data the cashier page needs: categories, products, variants,
 * modifier groups, modifiers, and their links. Cached across requests and
 * server instances; invalidated by updateTag("kasir-menu").
 */
export async function getKasirMenu(): Promise<KasirMenuData> {
  "use cache: remote";
  cacheTag("kasir-menu");
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });

  const supabase = createAdminClient();
  const [categories, products, variants, groups, modifiers, links] =
    await Promise.all([
      supabase
        .from("categories")
        .select("id, name")
        .eq("is_active", true)
        .order("sort_order")
        .order("name"),
      supabase
        .from("products")
        .select("id, name, base_price, category_id, is_active")
        .order("sort_order")
        .order("name"),
      supabase
        .from("product_variants")
        .select("id, product_id, name, price")
        .eq("is_active", true)
        .order("sort_order")
        .order("name"),
      supabase
        .from("modifier_groups")
        .select("id, name, is_required, min_select, max_select")
        .eq("is_active", true)
        .order("sort_order")
        .order("name"),
      supabase
        .from("modifiers")
        .select("id, group_id, name, price")
        .eq("is_active", true)
        .order("sort_order")
        .order("name"),
      supabase.from("product_modifier_groups").select("product_id, group_id"),
    ]);

  return {
    categories: (categories.data ?? []) as Row[],
    products: (products.data ?? []) as Row[],
    variants: (variants.data ?? []) as Row[],
    modifierGroups: (groups.data ?? []) as Row[],
    modifiers: (modifiers.data ?? []) as Row[],
    productModifierGroups: (links.data ?? []) as Row[],
  };
}

/**
 * Store settings and QRIS data, cached across requests and server instances;
 * invalidated by updateTag("store-settings").
 */
export async function getCachedStoreConfig(): Promise<StoreConfig> {
  "use cache: remote";
  cacheTag("store-settings");
  cacheLife({ stale: 300, revalidate: 60, expire: 3600 });

  return getStoreConfig(createAdminClient());
}
