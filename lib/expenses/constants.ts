export const EXPENSE_CATEGORIES = [
  {
    value: "rent",
    label: "Sewa tempat",
    badge: "bg-ios-blue-soft text-ios-blue",
  },
  {
    value: "salary",
    label: "Gaji & upah",
    badge: "bg-ios-purple/10 text-ios-purple",
  },
  {
    value: "utilities",
    label: "Listrik & air",
    badge: "bg-ios-orange/15 text-[#b25e00]",
  },
  {
    value: "gas",
    label: "Gas",
    badge: "bg-ios-red/10 text-ios-red",
  },
  {
    value: "packaging",
    label: "Kemasan",
    badge: "bg-ios-green/15 text-[#1f8f3f]",
  },
  {
    value: "supplies",
    label: "Perlengkapan",
    badge: "bg-ios-teal/20 text-[#1a7ea8]",
  },
  {
    value: "maintenance",
    label: "Perawatan",
    badge: "bg-ios-fill-strong text-ios-secondary",
  },
  {
    value: "marketing",
    label: "Promosi",
    badge: "bg-ios-blue-soft text-ios-blue",
  },
  {
    value: "other",
    label: "Lainnya",
    badge: "bg-ios-fill-strong text-ios-secondary",
  },
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]["value"];

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  rent: "Sewa tempat",
  salary: "Gaji & upah",
  utilities: "Listrik & air",
  gas: "Gas",
  packaging: "Kemasan",
  supplies: "Perlengkapan",
  maintenance: "Perawatan",
  marketing: "Promosi",
  other: "Lainnya",
};

export const EXPENSE_CATEGORY_BADGE: Record<ExpenseCategory, string> = {
  rent: "bg-ios-blue-soft text-ios-blue",
  salary: "bg-ios-purple/10 text-ios-purple",
  utilities: "bg-ios-orange/15 text-[#b25e00]",
  gas: "bg-ios-red/10 text-ios-red",
  packaging: "bg-ios-green/15 text-[#1f8f3f]",
  supplies: "bg-ios-teal/20 text-[#1a7ea8]",
  maintenance: "bg-ios-fill-strong text-ios-secondary",
  marketing: "bg-ios-blue-soft text-ios-blue",
  other: "bg-ios-fill-strong text-ios-secondary",
};

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return EXPENSE_CATEGORIES.some((category) => category.value === value);
}
