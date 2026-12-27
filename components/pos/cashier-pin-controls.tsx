"use client";

import { useEffect } from "react";
import Link from "next/link";
import { KeyRound, Lock, Users } from "lucide-react";
import { lockCashierScreen } from "@/app/actions/cashier-lock";
import { reloadForStaleServerAction } from "@/lib/client/stale-server-action";

const AUTO_LOCK_MS = 5 * 60 * 1000;

const HEADER_BUTTON_CLASS =
  "inline-flex h-11 items-center gap-2 rounded-full border border-white/85 bg-white/55 px-5 text-[14px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80";

export function CashierPinControls({ hasPin }: { hasPin: boolean }) {
  useEffect(() => {
    if (!hasPin) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    let locking = false;

    const arm = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (locking) return;
        locking = true;
        void lockCashierScreen().catch((caught) => {
          locking = false;
          reloadForStaleServerAction(caught);
        });
      }, AUTO_LOCK_MS);
    };

    const events = ["pointerdown", "keydown"] as const;
    for (const eventName of events) {
      window.addEventListener(eventName, arm);
    }
    arm();

    return () => {
      if (timer) clearTimeout(timer);
      for (const eventName of events) {
        window.removeEventListener(eventName, arm);
      }
    };
  }, [hasPin]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {hasPin ? (
        <>
          <form action={lockCashierScreen}>
            <button
              type="submit"
              className={HEADER_BUTTON_CLASS}
              title="Kunci layar sekarang (otomatis terkunci setelah 5 menit tanpa aktivitas)"
            >
              <Lock className="h-4 w-4" />
              Kunci layar
            </button>
          </form>
          <form action={lockCashierScreen}>
            <button type="submit" className={HEADER_BUTTON_CLASS}>
              <Users className="h-4 w-4" />
              Ganti kasir
            </button>
          </form>
          <Link
            href="/atur-pin"
            aria-label="Ubah PIN kasir"
            title="Ubah PIN kasir"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            <KeyRound className="h-4 w-4" />
          </Link>
        </>
      ) : (
        <Link href="/atur-pin" className={HEADER_BUTTON_CLASS}>
          <KeyRound className="h-4 w-4" />
          Atur PIN
        </Link>
      )}
    </div>
  );
}
