"use client";

import { useEffect } from "react";

/**
 * Opens the browser print dialog once after a new paid order receipt renders.
 * Clears the `baru=1` flag first so refreshing or revisiting the page does not
 * print the same receipt again.
 */
export function AutoPrintReceipt({ orderId }: { orderId: string }) {
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const triggerPrint = () => {
      if (cancelled) return;
      timer = window.setTimeout(() => {
        if (cancelled) return;
        window.history.replaceState(
          window.history.state,
          "",
          `/kasir/struk/${orderId}`,
        );
        window.print();
      }, 350);
    };

    if (document.readyState === "complete") {
      triggerPrint();
    } else {
      window.addEventListener("load", triggerPrint, { once: true });
    }

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      window.removeEventListener("load", triggerPrint);
    };
  }, [orderId]);

  return null;
}
