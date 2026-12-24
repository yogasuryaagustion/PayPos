import {
  BarChart3,
  Boxes,
  ChefHat,
  LayoutDashboard,
  ReceiptText,
  ShoppingCart,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** When set, the module is not built yet and the item is shown disabled. */
  phase?: string;
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Utama",
    items: [{ href: "/dashboard", label: "Dasbor", icon: LayoutDashboard }],
  },
  {
    title: "Operasional",
    items: [
      { href: "/kasir", label: "Kasir", icon: ShoppingCart },
      { href: "/pesanan", label: "Pesanan", icon: ReceiptText },
      { href: "/menu", label: "Menu", icon: UtensilsCrossed },
      { href: "/dapur", label: "Dapur", icon: ChefHat },
      { href: "/inventaris", label: "Inventaris", icon: Boxes },
    ],
  },
  {
    title: "Lainnya",
    items: [
      { href: "/laporan", label: "Laporan", icon: BarChart3 },
      { href: "/pengguna", label: "Pengguna", icon: Users },
    ],
  },
];
