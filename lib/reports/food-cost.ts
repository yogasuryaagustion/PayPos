import {
  isWasteReason,
  WASTE_REASON_LABEL,
  type WasteReason,
} from "@/lib/inventory/waste";

export type FoodCostWasteInput = {
  id: string;
  inventoryItemId: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  reason: WasteReason;
  note: string | null;
  createdByName: string;
  createdAt: string;
};

export type FoodCostSummary = {
  theoreticalHpp: number;
  wasteTotal: number;
  wasteCount: number;
  opnameShortageCost: number;
  opnameShortageCount: number;
  opnameSurplusCost: number;
  opnameSurplusCount: number;
  extraCost: number;
  actualFoodCost: number;
  theoreticalPercent: number;
  foodCostPercent: number;
  extraPercent: number;
  byReason: {
    reason: WasteReason;
    label: string;
    count: number;
    cost: number;
  }[];
  byItem: {
    inventoryItemId: string;
    itemName: string;
    unit: string;
    quantity: number;
    count: number;
    cost: number;
  }[];
};

function percent(part: number, whole: number) {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

export function summarizeFoodCost(input: {
  theoreticalHpp: number;
  itemRevenue: number;
  waste: FoodCostWasteInput[];
  opnameAdjustments: { inventoryItemId: string; quantity: number }[];
  unitCostByItem: Map<string, number>;
}): FoodCostSummary {
  const theoreticalHpp = Math.max(0, Math.round(input.theoreticalHpp));
  const itemRevenue = Math.max(0, Math.round(input.itemRevenue));

  const reasonMap = new Map<WasteReason, { count: number; cost: number }>();
  const itemMap = new Map<
    string,
    { itemName: string; unit: string; quantity: number; count: number; cost: number }
  >();
  let wasteTotal = 0;

  for (const row of input.waste) {
    const cost = Math.max(0, Math.round(Number(row.totalCost ?? 0)));
    const quantity = Number(row.quantity ?? 0);
    wasteTotal += cost;

    const reason: WasteReason = isWasteReason(row.reason) ? row.reason : "other";
    const reasonEntry = reasonMap.get(reason) ?? { count: 0, cost: 0 };
    reasonEntry.count += 1;
    reasonEntry.cost += cost;
    reasonMap.set(reason, reasonEntry);

    const itemEntry = itemMap.get(row.inventoryItemId) ?? {
      itemName: row.itemName || "Bahan",
      unit: row.unit || "",
      quantity: 0,
      count: 0,
      cost: 0,
    };
    itemEntry.quantity += quantity;
    itemEntry.count += 1;
    itemEntry.cost += cost;
    itemMap.set(row.inventoryItemId, itemEntry);
  }

  const shortageByItem = new Map<string, number>();
  const surplusByItem = new Map<string, number>();
  for (const row of input.opnameAdjustments) {
    const quantity = Number(row.quantity ?? 0);
    if (!Number.isFinite(quantity) || quantity === 0) continue;
    const map = quantity < 0 ? shortageByItem : surplusByItem;
    const itemId = row.inventoryItemId;
    map.set(itemId, (map.get(itemId) ?? 0) + Math.abs(quantity));
  }

  let opnameShortageCost = 0;
  for (const [itemId, quantity] of shortageByItem) {
    opnameShortageCost += Math.round(
      quantity * (input.unitCostByItem.get(itemId) ?? 0),
    );
  }
  let opnameSurplusCost = 0;
  for (const [itemId, quantity] of surplusByItem) {
    opnameSurplusCost += Math.round(
      quantity * (input.unitCostByItem.get(itemId) ?? 0),
    );
  }

  const extraCost = wasteTotal + opnameShortageCost;
  const actualFoodCost = theoreticalHpp + extraCost;

  const byReason = Array.from(reasonMap.entries())
    .map(([reason, entry]) => ({
      reason,
      label: WASTE_REASON_LABEL[reason],
      count: entry.count,
      cost: entry.cost,
    }))
    .sort((a, b) => b.cost - a.cost);

  const byItem = Array.from(itemMap.entries())
    .map(([inventoryItemId, entry]) => ({
      inventoryItemId,
      itemName: entry.itemName,
      unit: entry.unit,
      quantity: entry.quantity,
      count: entry.count,
      cost: entry.cost,
    }))
    .sort((a, b) => b.cost - a.cost || a.itemName.localeCompare(b.itemName));

  return {
    theoreticalHpp,
    wasteTotal,
    wasteCount: input.waste.length,
    opnameShortageCost,
    opnameShortageCount: shortageByItem.size,
    opnameSurplusCost,
    opnameSurplusCount: surplusByItem.size,
    extraCost,
    actualFoodCost,
    theoreticalPercent: percent(theoreticalHpp, itemRevenue),
    foodCostPercent: percent(actualFoodCost, itemRevenue),
    extraPercent: percent(extraCost, itemRevenue),
    byReason,
    byItem,
  };
}
