"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type SidebarUiState = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

const SidebarUiContext = createContext<SidebarUiState | null>(null);

export function SidebarUiProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <SidebarUiContext.Provider value={{ open, setOpen }}>
      {children}
    </SidebarUiContext.Provider>
  );
}

export function useSidebarUi() {
  const value = useContext(SidebarUiContext);
  if (!value) {
    throw new Error("useSidebarUi must be used inside SidebarUiProvider");
  }
  return value;
}
