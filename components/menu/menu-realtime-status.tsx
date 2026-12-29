"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { createClient } from "@/lib/supabase/client";

/**
 * Keeps the menu product list current when another device or user changes
 * products, categories, or product variants.
 */
export function MenuRealtimeStatus({ className }: { className?: string }) {
  const router = useRouter();
  const [connection, setConnection] = useState<
    "connecting" | "live" | "offline"
  >("connecting");
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      router.refresh();
    }, 300);
  }, [router]);

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    function onEvent() {
      if (!active) return;
      scheduleRefresh();
    }

    async function connect() {
      // Cookies hold the session; pass its token to Realtime before joining so
      // RLS select policies apply to postgres_changes events.
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) await supabase.realtime.setAuth(token);
      if (!active) return;

      channel = supabase
        .channel("menu-products")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "products" },
          onEvent,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "categories" },
          onEvent,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "product_variants" },
          onEvent,
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") setConnection("live");
          else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setConnection("offline");
          }
        });
    }

    void connect();

    return () => {
      active = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [scheduleRefresh]);

  return (
    <span
      role="status"
      aria-live="polite"
      title={
        connection === "live"
          ? "Daftar produk diperbarui otomatis saat ada perubahan dari perangkat lain."
          : connection === "connecting"
            ? "Menghubungkan pembaruan otomatis…"
            : "Pembaruan otomatis terputus. Muat ulang halaman untuk melihat data terbaru."
      }
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] font-semibold",
        connection === "live"
          ? "text-[#14833b]"
          : connection === "connecting"
            ? "text-ios-secondary"
            : "text-ios-red",
        className,
      )}
    >
      {connection === "connecting" ? (
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <span
          className={cn(
            "h-1.5 w-1.5 rounded-full",
            connection === "live" ? "bg-[#22a854]" : "bg-ios-red",
          )}
        />
      )}
      {connection === "live"
        ? "Realtime aktif"
        : connection === "connecting"
          ? "Menghubungkan realtime…"
          : "Realtime terputus"}
    </span>
  );
}
