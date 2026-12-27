export const PERMISSIONS = {
  dashboardView: "dashboard.view",
  usersManage: "users.manage",
  productsView: "products.view",
  productsManage: "products.manage",
  productsAvailability: "products.availability",
  posUse: "pos.use",
  ordersView: "orders.view",
  ordersManage: "orders.manage",
  ordersRefund: "orders.refund",
  kitchenView: "kitchen.view",
  inventoryView: "inventory.view",
  inventoryManage: "inventory.manage",
  paymentsManage: "payments.manage",
  discountsManage: "discounts.manage",
  discountsApprove: "discounts.approve",
  reportsView: "reports.view",
  expensesManage: "expenses.manage",
  auditView: "audit.view",
  settingsManage: "settings.manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  manager: "Manajer",
  kasir: "Kasir",
  kitchen: "Dapur",
};

export const ROLE_BADGE: Record<string, string> = {
  admin: "bg-ios-blue-soft text-ios-blue",
  manager: "bg-ios-purple/10 text-ios-purple",
  kasir: "bg-ios-green/15 text-[#1f8f3f]",
  kitchen: "bg-ios-orange/15 text-[#b25e00]",
};

export function roleLabel(role: string) {
  return ROLE_LABELS[role] ?? role;
}

export function hasPermission(
  permissions: readonly string[],
  permission: string,
) {
  return permissions.includes(permission);
}
