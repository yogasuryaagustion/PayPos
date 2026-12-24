"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Store, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { NAV_SECTIONS } from "./nav-items";
import { useSidebarUi } from "./sidebar-ui";

function NavList({
  activePath,
  permissions,
  onClose,
}: {
  activePath: string | null;
  permissions: readonly string[];
  onClose: () => void;
}) {
  const sections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => !item.permission || permissions.includes(item.permission),
    ),
  })).filter((section) => section.items.length > 0);

  return (
    <ul className="space-y-0.5">
      {sections.map((section) => (
        <li key={section.title} className="pb-6 last:pb-0">
          <p className="px-3 pb-2 text-[11px] font-semibold tracking-[0.09em] text-ios-secondary/80 uppercase">
            {section.title}
          </p>
          <ul className="space-y-1">
            {section.items.map((item) => {
              const Icon = item.icon;

              if (item.phase) {
                return (
                  <li key={item.href}>
                    <span className="flex cursor-not-allowed items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-[15px] text-ios-gray">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                      <span className="flex-1">{item.label}</span>
                      <span className="rounded-full bg-ios-fill px-2 py-0.5 text-[10px] font-semibold text-ios-gray">
                        {item.phase}
                      </span>
                    </span>
                  </li>
                );
              }

              const active =
                activePath !== null &&
                (activePath === item.href ||
                  activePath.startsWith(item.href + "/"));

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-[14px] px-3.5 py-2.5 text-[15px] font-semibold transition",
                      active
                        ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                        : "text-ios-label hover:bg-white/45",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function NavListWithPath({
  permissions,
  onClose,
}: {
  permissions: readonly string[];
  onClose: () => void;
}) {
  const pathname = usePathname();
  return (
    <NavList
      activePath={pathname}
      permissions={permissions}
      onClose={onClose}
    />
  );
}

export function Sidebar({ permissions }: { permissions: readonly string[] }) {
  const { open, setOpen } = useSidebarUi();
  const onClose = () => setOpen(false);

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pt-6 pb-6">
        <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white shadow-[0_8px_18px_-8px_rgba(0,122,255,0.8)]">
          <Store className="h-5 w-5" strokeWidth={2.2} />
        </div>
        <div className="leading-tight">
          <p className="text-[18px] font-bold tracking-[-0.02em]">PayPos</p>
          <p className="mt-0.5 text-[12px] text-ios-secondary">Sistem kasir</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-ios-secondary hover:bg-white/50 lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        <Suspense
          fallback={
            <NavList
              activePath={null}
              permissions={permissions}
              onClose={onClose}
            />
          }
        >
          <NavListWithPath permissions={permissions} onClose={onClose} />
        </Suspense>
      </nav>

      <div className="px-5 pb-5 text-[11px] text-ios-secondary/80">
        PayPos · Fase 6
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop */}
      <aside className="ios-glass-panel fixed top-5 bottom-5 left-5 z-40 hidden w-[280px] overflow-hidden rounded-[30px] lg:block">
        {content}
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "fixed inset-0 z-50 p-3 lg:hidden",
          open ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!open}
      >
        <div
          onClick={onClose}
          className={cn(
            "absolute inset-0 bg-black/25 backdrop-blur-sm transition-opacity",
            open ? "pointer-events-auto opacity-100" : "opacity-0",
          )}
        />
        <aside
          className={cn(
            "ios-glass-panel absolute inset-y-3 left-3 w-[286px] overflow-hidden rounded-[28px] transition-transform duration-250 ease-out",
            open ? "translate-x-0" : "-translate-x-[110%]",
          )}
        >
          {content}
        </aside>
      </div>
    </>
  );
}
