"use client";

import type { ReactNode } from "react";
import { Menu } from "lucide-react";
import { SidebarUiProvider, useSidebarUi } from "./sidebar-ui";

export function AppShell({
  sidebarSlot,
  dateSlot,
  userSlot,
  children,
}: {
  sidebarSlot: ReactNode;
  dateSlot: ReactNode;
  userSlot: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidebarUiProvider>
      <ShellFrame sidebarSlot={sidebarSlot} dateSlot={dateSlot} userSlot={userSlot}>
        {children}
      </ShellFrame>
    </SidebarUiProvider>
  );
}

function ShellFrame({
  sidebarSlot,
  dateSlot,
  userSlot,
  children,
}: {
  sidebarSlot: ReactNode;
  dateSlot: ReactNode;
  userSlot: ReactNode;
  children: ReactNode;
}) {
  const { setOpen } = useSidebarUi();

  return (
    <div className="min-h-screen">
      {sidebarSlot}

      <div className="flex min-h-screen flex-col lg:pl-[320px]">
        <div className="px-4 pt-4 lg:px-5 lg:pt-5">
          <header className="ios-glass-panel sticky top-4 z-30 flex h-[72px] items-center gap-3 rounded-[24px] px-4 lg:px-6">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-ios-label hover:bg-white/50 lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="text-[15px] font-semibold tracking-[-0.01em] lg:hidden">
              PayPos
            </p>
            {dateSlot}
            <div className="flex-1" />
            {userSlot}
          </header>
        </div>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
