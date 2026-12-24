import { Suspense, type ReactNode } from "react";
import { io } from "next/cache";
import { AppShell } from "@/components/layout/app-shell";
import {
  CurrentUser,
  CurrentUserSkeleton,
} from "@/components/layout/current-user";
import { SidebarFallback, SidebarSlot } from "@/components/layout/sidebar-slot";

async function HeaderDate() {
  await io();
  const label = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  return (
    <span className="hidden text-[15px] font-medium text-ios-secondary lg:inline">
      {label}
    </span>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell
      sidebarSlot={
        <Suspense fallback={<SidebarFallback />}>
          <SidebarSlot />
        </Suspense>
      }
      dateSlot={
        <Suspense
          fallback={
            <span className="hidden h-5 w-44 animate-pulse rounded-lg bg-ios-fill-strong lg:block" />
          }
        >
          <HeaderDate />
        </Suspense>
      }
      userSlot={
        <Suspense fallback={<CurrentUserSkeleton />}>
          <CurrentUser />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
