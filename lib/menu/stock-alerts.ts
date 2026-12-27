import type { SupabaseClient } from "@supabase/supabase-js";

export type MenuStockAlertIngredient = {
  id: string;
  name: string;
  unit: string;
  stock: number;
};

export type MenuStockAlert = {
  productId: string;
  productName: string;
  ingredients: MenuStockAlertIngredient[];
};

type StockAlertRow = {
  product_id?: unknown;
  product_name?: unknown;
  ingredient_id?: unknown;
  ingredient_name?: unknown;
  unit?: unknown;
  stock?: unknown;
};

/**
 * Reads active menus affected by out-of-stock recipe ingredients.
 * Uses the narrow read-only RPC so all operational roles can see warnings.
 */
export async function getMenuStockAlerts(
  supabase: SupabaseClient,
): Promise<MenuStockAlert[]> {
  const { data, error } = await supabase.rpc("menu_stock_alerts");
  if (error || !Array.isArray(data)) return [];

  const grouped = new Map<
    string,
    {
      productName: string;
      ingredients: Map<string, MenuStockAlertIngredient>;
    }
  >();

  for (const raw of data as StockAlertRow[]) {
    const productId = String(raw.product_id ?? "");
    const productName = String(raw.product_name ?? "");
    const ingredientId = String(raw.ingredient_id ?? "");
    const ingredientName = String(raw.ingredient_name ?? "");
    if (!productId || !productName || !ingredientId || !ingredientName) {
      continue;
    }

    const entry = grouped.get(productId) ?? {
      productName,
      ingredients: new Map<string, MenuStockAlertIngredient>(),
    };
    entry.ingredients.set(ingredientId, {
      id: ingredientId,
      name: ingredientName,
      unit: String(raw.unit ?? ""),
      stock: Number(raw.stock ?? 0),
    });
    grouped.set(productId, entry);
  }

  return Array.from(grouped.entries())
    .map(([productId, entry]) => ({
      productId,
      productName: entry.productName,
      ingredients: Array.from(entry.ingredients.values()).sort((a, b) =>
        a.name.localeCompare(b.name, "id"),
      ),
    }))
    .sort((a, b) => a.productName.localeCompare(b.productName, "id"));
}

/** Builds a map of productId to the out-of-stock ingredient names. */
export function stockIssueMap(alerts: MenuStockAlert[]) {
  return new Map(
    alerts.map((alert) => [
      alert.productId,
      alert.ingredients.map((ingredient) => ingredient.name).join(", "),
    ]),
  );
}

export function stockIssueSummary(alert: MenuStockAlert) {
  return alert.ingredients.map((ingredient) => ingredient.name).join(", ");
}
