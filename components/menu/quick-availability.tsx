"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PackageX, Search, X } from "lucide-react";
import { setProductAvailability } from "@/app/actions/availability";
import { Button } from "@/components/ui/button";
import { InlineAlert, InlineSuccess } from "@/components/ui/flash";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { AvailabilityProduct } from "@/lib/menu/availability";
import { createClient } from "@/lib/supabase/client";

export function QuickAvailabilityButton({
  products,
  compact = false,
}: {
  products: AvailabilityProduct[];
  compact?: boolean;
}) {
  const router = useRouter();
  const titleId = useId();
  const channelId = useId().replace(/[^a-zA-Z0-9_-]/g, "");

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Keep the quick panel current when another device changes availability.
  useEffect(() => {
    const supabase = createClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    async function connect() {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) await supabase.realtime.setAuth(token);
      if (!active) return;

      channel = supabase
        .channel(`quick-availability-${channelId}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "products" },
          () => {
            router.refresh();
          },
        )
        .subscribe();
    }

    void connect();
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [channelId, router]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !pendingId) setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, pendingId]);

  function openDialog() {
    setError(null);
    setSuccess(null);
    setQuery("");
    setOpen(true);
  }

  async function toggle(product: AvailabilityProduct) {
    if (pendingId || product.stockIssue) return;
    const nextActive = !product.isActive;
    setError(null);
    setSuccess(null);
    setPendingId(product.id);

    try {
      const result = await setProductAvailability({
        productId: product.id,
        available: nextActive,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setSuccess(result.success ?? null);
      router.refresh();
    } catch {
      setError("Gagal mengubah ketersediaan menu. Periksa koneksi lalu coba lagi.");
    } finally {
      setPendingId(null);
    }
  }

  const availableCount = products.filter(
    (item) => item.isActive && !item.stockIssue,
  ).length;
  const unavailableCount = products.length - availableCount;
  const q = query.trim().toLowerCase();
  const filtered = products.filter((item) => {
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.categoryName ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <>
      <button
        type="button"
        onClick={openDialog}
        aria-haspopup="dialog"
        title="Tandai menu yang habis"
        className={cn(
          "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border border-white/85 bg-white/55 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80",
          compact ? "h-9 rounded-[12px] px-3.5" : "h-11 rounded-full px-4",
        )}
      >
        <PackageX className="h-4 w-4" />
        Menu habis
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/25 p-4 backdrop-blur-sm sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !pendingId) {
              setOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className="ios-card flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden bg-white/95 p-5 shadow-[0_24px_60px_-24px_rgba(15,30,70,0.45)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-orange/15 text-[#b25e00]">
                  <PackageX className="h-[18px] w-[18px]" />
                </span>
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="text-[17px] font-semibold tracking-[-0.01em]"
                  >
                    Menu habis
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ios-secondary">
                    {unavailableCount} habis · {availableCount} tersedia
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!pendingId) setOpen(false);
                }}
                disabled={Boolean(pendingId)}
                aria-label="Tutup"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-ios-secondary transition hover:bg-white/60 disabled:pointer-events-none disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative mt-4">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ios-gray" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari menu…"
                aria-label="Cari menu"
                autoFocus
                className="h-10 bg-white/60 pl-9 text-[13px]"
              />
            </div>

            <div className="mt-3 min-h-0 flex-1 overflow-y-auto pr-0.5">
              {error ? <InlineAlert message={error} /> : null}
              {success ? <InlineSuccess message={success} /> : null}

              {filtered.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-white/80 bg-white/30 px-4 py-8 text-center text-[13px] text-ios-secondary">
                  {products.length === 0
                    ? "Belum ada menu."
                    : "Tidak ada menu yang cocok."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {filtered.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/60 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[14px] leading-snug font-semibold">
                          {item.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-ios-secondary">
                          {item.categoryName ? (
                            <span>{item.categoryName}</span>
                          ) : null}
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold",
                              item.isActive && !item.stockIssue
                                ? "bg-ios-green/15 text-[#1f8f3f]"
                                : "bg-ios-red/10 text-ios-red",
                            )}
                          >
                            {!item.isActive
                              ? "Habis"
                              : item.stockIssue
                                ? "Bahan habis"
                                : "Tersedia"}
                          </span>
                        </div>
                        {item.stockIssue ? (
                          <p className="mt-1 text-[12px] text-ios-red">
                            Bahan habis: {item.stockIssue}. Tersedia lagi
                            otomatis setelah stok diisi.
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant={
                          item.stockIssue
                            ? "secondary"
                            : item.isActive
                              ? "danger"
                              : "primary"
                        }
                        size="sm"
                        onClick={() => void toggle(item)}
                        disabled={Boolean(pendingId) || Boolean(item.stockIssue)}
                        title={
                          item.stockIssue
                            ? "Otomatis tersedia lagi setelah stok bahan diisi"
                            : undefined
                        }
                        className="shrink-0"
                      >
                        {pendingId === item.id ? (
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        ) : null}
                        {item.stockIssue
                          ? "Menunggu stok"
                          : item.isActive
                            ? "Tandai habis"
                            : "Tersedia"}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/55 pt-3 text-[12px] text-ios-secondary">
              <span>
                Menu habis tidak tampil di kasir. Perubahan tercatat di audit.
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={Boolean(pendingId)}
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
