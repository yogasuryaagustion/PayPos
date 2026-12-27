export const WASTE_REASONS = [
  { value: "spoiled", label: "Rusak / busuk" },
  { value: "expired", label: "Kedaluwarsa" },
  { value: "spilled", label: "Tumpah / tercecer" },
  { value: "overportion", label: "Kelebihan porsi" },
  { value: "other", label: "Lainnya" },
] as const;

export type WasteReason = (typeof WASTE_REASONS)[number]["value"];

export const WASTE_REASON_LABEL: Record<WasteReason, string> = {
  spoiled: "Rusak / busuk",
  expired: "Kedaluwarsa",
  spilled: "Tumpah / tercecer",
  overportion: "Kelebihan porsi",
  other: "Lainnya",
};

export const WASTE_REASON_BADGE: Record<WasteReason, string> = {
  spoiled: "bg-ios-red/10 text-ios-red",
  expired: "bg-ios-orange/15 text-[#b25e00]",
  spilled: "bg-ios-blue-soft text-ios-blue",
  overportion: "bg-ios-purple/10 text-ios-purple",
  other: "bg-ios-fill-strong text-ios-secondary",
};

export function isWasteReason(value: unknown): value is WasteReason {
  return WASTE_REASONS.some((reason) => reason.value === value);
}
