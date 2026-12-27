import {
  BarChart3,
  Boxes,
  ChefHat,
  History,
  LayoutDashboard,
  ReceiptText,
  Settings,
  ShoppingCart,
  Tag,
  Users,
  Wallet,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { PERMISSIONS, type Permission } from "@/lib/auth/permissions";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** When set, the module is not built yet and the item is shown disabled. */
  phase?: string;
  /** When set, the item is only shown to users with this permission. */
  permission?: Permission;
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Utama",
    items: [
      {
        href: "/dashboard",
        label: "Dasbor",
        icon: LayoutDashboard,
        permission: PERMISSIONS.dashboardView,
      },
    ],
  },
  {
    title: "Operasional",
    items: [
      {
        href: "/kasir",
        label: "Kasir",
        icon: ShoppingCart,
        permission: PERMISSIONS.posUse,
      },
      {
        href: "/pesanan",
        label: "Pesanan",
        icon: ReceiptText,
        permission: PERMISSIONS.ordersView,
      },
      {
        href: "/menu",
        label: "Menu",
        icon: UtensilsCrossed,
        permission: PERMISSIONS.productsView,
      },
      {
        href: "/dapur",
        label: "Dapur",
        icon: ChefHat,
        permission: PERMISSIONS.kitchenView,
      },
      {
        href: "/inventaris",
        label: "Inventaris",
        icon: Boxes,
        permission: PERMISSIONS.inventoryView,
      },
      {
        href: "/diskon",
        label: "Diskon & voucher",
        icon: Tag,
        permission: PERMISSIONS.discountsManage,
      },
    ],
  },
  {
    title: "Lainnya",
    items: [
      {
        href: "/laporan",
        label: "Laporan",
        icon: BarChart3,
        permission: PERMISSIONS.reportsView,
      },
      {
        href: "/biaya",
        label: "Biaya operasional",
        icon: Wallet,
        permission: PERMISSIONS.expensesManage,
      },
      {
        href: "/riwayat-audit",
        label: "Riwayat audit",
        icon: History,
        permission: PERMISSIONS.auditView,
      },
      {
        href: "/pengaturan",
        label: "Pengaturan",
        icon: Settings,
        permission: PERMISSIONS.settingsManage,
      },
      {
        href: "/pengguna",
        label: "Pengguna",
        icon: Users,
        permission: PERMISSIONS.usersManage,
      },
    ],
  },
];
