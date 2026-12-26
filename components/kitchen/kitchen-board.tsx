"use client";

import {
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";
import { ChefHat, LoaderCircle, Volume2, VolumeX } from "lucide-react";
import {
  updateKitchenStatus,
  type KitchenFormState,
} from "@/app/actions/kitchen";
import { QuickAvailabilityButton } from "@/components/menu/quick-availability";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/flash";
import { cn } from "@/lib/cn";
import type { AvailabilityProduct } from "@/lib/menu/availability";
import {
  KITCHEN_ACTION,
  KITCHEN_COLUMNS,
  type KitchenFilter,
  type KitchenItem,
  type KitchenOrder,
} from "@/lib/pos/kitchen";
import {
  getKitchenAudioContext,
  getKitchenSoundEnabled,
  playNewOrderChime,
  setKitchenSoundEnabled,
  subscribeKitchenSound,
} from "@/lib/pos/kitchen-sound";
import { formatTime, ORDER_TYPE_LABEL } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/client";

const FILTERS: { value: KitchenFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "food", label: "Makanan" },
  { value: "drink", label: "Minuman" },
];

export function KitchenBoard({
  orders,
  now,
  products,
  canManageAvailability,
}: {
  orders: KitchenOrder[];
  now: string;
  products: AvailabilityProduct[];
  canManageAvailability: boolean;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<KitchenFilter>("all");
  const [connection, setConnection] = useState<"connecting" | "live" | "offline">(
    "connecting",
  );
  const [lastEvent, setLastEvent] = useState<string | null>(null);
  const soundEnabled = useSyncExternalStore(
    subscribeKitchenSound,
    getKitchenSoundEnabled,
    () => false,
  );
  const [audioReady, setAudioReady] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const knownOrderIds = useRef<Set<string> | null>(null);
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
      setLastEvent(new Date().toISOString());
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
        .channel("kitchen-orders")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "orders" },
          onEvent,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "order_items" },
          onEvent,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "order_item_modifiers" },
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

    connect();

    return () => {
      active = false;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      if (channel) supabase.removeChannel(channel);
    };
  }, [scheduleRefresh]);

  // Resume audio after the first user interaction; browsers block autoplay.
  useEffect(() => {
    if (!soundEnabled) return;
    let cancelled = false;

    async function unlock() {
      const context = getKitchenAudioContext(audioContextRef.current);
      if (!context) return;
      audioContextRef.current = context;
      if (context.state !== "running") {
        try {
          await context.resume();
        } catch {
          return;
        }
      }
      if (!cancelled && context.state === "running") setAudioReady(true);
    }

    void unlock();
    const onGesture = () => {
      void unlock();
    };
    window.addEventListener("pointerdown", onGesture);
    window.addEventListener("keydown", onGesture);
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [soundEnabled]);

  // Play the chime when a new pending order appears after a realtime refresh.
  useEffect(() => {
    const currentIds = new Set(orders.map((order) => order.id));
    const previousIds = knownOrderIds.current;
    knownOrderIds.current = currentIds;
    if (!previousIds || !soundEnabled) return;

    const hasNewPendingOrder = orders.some(
      (order) => order.status === "pending" && !previousIds.has(order.id),
    );
    if (!hasNewPendingOrder) return;

    const context = getKitchenAudioContext(audioContextRef.current);
    if (!context) return;
    audioContextRef.current = context;
    if (context.state === "running") playNewOrderChime(context);
  }, [orders, soundEnabled]);

  useEffect(() => {
    return () => {
      const context = audioContextRef.current;
      if (context && context.state !== "closed") {
        void context.close().catch(() => {});
      }
    };
  }, []);

  async function toggleSound() {
    if (soundEnabled) {
      setKitchenSoundEnabled(false);
      setAudioReady(false);
      const context = audioContextRef.current;
      if (context && context.state === "running") {
        void context.suspend().catch(() => {});
      }
      return;
    }

    const context = getKitchenAudioContext(audioContextRef.current);
    if (!context) return;
    audioContextRef.current = context;
    try {
      if (context.state !== "running") await context.resume();
    } catch {
      // Browsers may still block audio; the unlock effect retries on gesture.
    }
    if (context.state === "running") {
      setAudioReady(true);
      playNewOrderChime(context);
    }
    setKitchenSoundEnabled(true);
  }

  // Keep the "elapsed" clock fresh every 30 seconds.
  const [clock, setClock] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date().toISOString()), 30000);
    return () => clearInterval(timer);
  }, []);

  function visibleItems(order: KitchenOrder) {
    if (filter === "all") return order.items;
    return order.items.filter((item) => item.itemType === filter);
  }

  const filteredOrders = orders
    .map((order) => ({ order, items: visibleItems(order) }))
    .filter(({ items }) => items.length > 0);

  const activeCount = orders.length;
  const foodCount = orders.reduce(
    (sum, order) => sum + order.items.filter((i) => i.itemType === "food").length,
    0,
  );
  const drinkCount = orders.reduce(
    (sum, order) => sum + order.items.filter((i) => i.itemType === "drink").length,
    0,
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setFilter(item.value)}
              aria-pressed={filter === item.value}
              className={cn(
                "inline-flex h-10 cursor-pointer items-center justify-center rounded-full px-5 text-[14px] font-semibold transition",
                filter === item.value
                  ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                  : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-ios-secondary">
          <span>Makanan {foodCount}</span>
          <span>·</span>
          <span>Minuman {drinkCount}</span>
          <span>·</span>
          <span>Total {activeCount} pesanan</span>
        </div>
      </div>

      <div className="ios-card flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-[13px]">
        <span
          className={cn(
            "inline-flex items-center gap-2 font-semibold",
            connection === "live"
              ? "text-[#14833b]"
              : connection === "connecting"
                ? "text-ios-secondary"
                : "text-ios-red",
          )}
        >
          {connection === "connecting" ? (
            <LoaderCircle className="h-4 w-4 animate-spin" />
          ) : (
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                connection === "live" ? "bg-[#22a854]" : "bg-ios-red",
              )}
            />
          )}
          {connection === "live"
            ? "Realtime aktif · pesanan baru muncul otomatis"
            : connection === "connecting"
              ? "Menghubungkan realtime…"
              : "Realtime terputus · muat ulang manual"}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {lastEvent ? (
            <span className="text-ios-secondary">
              Diperbarui {formatTime(lastEvent)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void toggleSound()}
            aria-pressed={soundEnabled}
            title={
              soundEnabled
                ? "Matikan suara notifikasi pesanan baru"
                : "Aktifkan suara notifikasi pesanan baru"
            }
            className={cn(
              "inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[12px] border px-3.5 text-[13px] font-semibold transition",
              soundEnabled
                ? "border-[#22a854]/30 bg-ios-green/15 text-[#14833b] hover:bg-ios-green/25"
                : "border-white/85 bg-white/60 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
            )}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
            {soundEnabled ? "Suara aktif" : "Aktifkan suara"}
          </button>
          {canManageAvailability ? (
            <QuickAvailabilityButton products={products} compact />
          ) : null}
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex h-9 cursor-pointer items-center justify-center rounded-[12px] border border-white/85 bg-white/60 px-4 text-[13px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] transition hover:bg-white/80"
          >
            Muat ulang
          </button>
        </div>
      </div>

      {soundEnabled && !audioReady ? (
        <p className="text-[12px] text-ios-secondary">
          Klik di mana saja pada halaman ini agar browser mengizinkan suara
          notifikasi.
        </p>
      ) : null}

      {orders.length === 0 ? (
        <div className="ios-card px-5 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/50 text-ios-secondary">
            <ChefHat className="h-6 w-6" />
          </span>
          <p className="mt-3 text-[15px] font-semibold">Belum ada pesanan aktif</p>
          <p className="mt-1 text-[13px] text-ios-secondary">
            Pesanan baru dari kasir akan muncul di sini secara otomatis.
          </p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="ios-card px-5 py-10 text-center text-[14px] text-ios-secondary">
          Tidak ada item {filter === "food" ? "makanan" : "minuman"} pada pesanan
          aktif.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {KITCHEN_COLUMNS.map((column) => {
            const columnOrders = filteredOrders.filter(
              ({ order }) => order.status === column.status,
            );
            return (
              <section key={column.status} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                    <span
                      className={cn(
                        "inline-flex rounded-full px-3 py-1 text-[12px] font-semibold",
                        column.tone,
                      )}
                    >
                      {column.title}
                    </span>
                  </h2>
                  <span className="text-[13px] font-semibold text-ios-label">
                    {columnOrders.length} pesanan
                  </span>
                </div>

                {columnOrders.length === 0 ? (
                  <div className="rounded-[22px] border border-white/60 bg-white/30 px-4 py-8 text-center text-[13px] text-ios-secondary backdrop-blur-sm">
                    Tidak ada pesanan.
                  </div>
                ) : (
                  columnOrders.map(({ order, items }) => (
                    <KitchenOrderCard
                      key={order.id}
                      order={order}
                      items={items}
                      showSections={filter === "all"}
                      clock={clock}
                    />
                  ))
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function KitchenOrderCard({
  order,
  items,
  showSections,
  clock,
}: {
  order: KitchenOrder;
  items: KitchenItem[];
  showSections: boolean;
  clock: string;
}) {
  const [state, formAction, pending] = useActionState(
    updateKitchenStatus,
    {} as KitchenFormState,
  );
  const action = KITCHEN_ACTION[order.status];

  const elapsedMinutes = Math.max(
    0,
    Math.floor((new Date(clock).getTime() - new Date(order.createdAt).getTime()) / 60000),
  );

  const foodItems = items.filter((item) => item.itemType === "food");
  const drinkItems = items.filter((item) => item.itemType === "drink");

  return (
    <Card
      className={cn(
        "space-y-3 p-4",
        order.status === "ready" && "ring-2 ring-ios-teal/50",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[16px] font-semibold tracking-[-0.01em]">
            {order.orderNumber}
          </p>
          <p className="mt-0.5 text-[12px] text-ios-secondary">
            {formatTime(order.createdAt)} · {ORDER_TYPE_LABEL[order.orderType]}
            {order.orderType === "dine_in" && order.tableNumber
              ? ` · Meja ${order.tableNumber}`
              : ""}
            {order.customerName ? ` · ${order.customerName}` : ""}
          </p>
        </div>
        <Badge
          className={cn(
            "shrink-0 border border-white/80 bg-white/60",
            elapsedMinutes >= 15
              ? "text-ios-red"
              : "text-ios-secondary",
          )}
        >
          {elapsedMinutes} mnt
        </Badge>
      </div>

      {order.notes ? (
        <p className="rounded-xl bg-ios-orange/10 px-3 py-2 text-[13px] font-medium text-[#8a4a00]">
          Catatan: {order.notes}
        </p>
      ) : null}

      {showSections ? (
        <div className="space-y-3">
          {foodItems.length > 0 ? (
            <ItemSection
              title="Makanan"
              tone="bg-ios-orange/20 text-[#b25e00]"
              items={foodItems}
            />
          ) : null}
          {drinkItems.length > 0 ? (
            <ItemSection
              title="Minuman"
              tone="bg-ios-teal/20 text-[#1a7ea8]"
              items={drinkItems}
            />
          ) : null}
        </div>
      ) : (
        <ItemList items={items} />
      )}

      {state.error ? <InlineAlert message={state.error} /> : null}

      {action ? (
        <form action={formAction}>
          <input type="hidden" name="orderId" value={order.id} />
          <input type="hidden" name="status" value={action.next} />
          <button
            type="submit"
            disabled={pending}
            className={cn(
              "inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] px-4 text-[14px] font-semibold text-white transition active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60",
              action.next === "preparing" &&
                "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] shadow-[0_10px_20px_-8px_rgba(0,102,245,0.7)] hover:brightness-105",
              action.next === "ready" &&
                "bg-gradient-to-b from-[#2396c2] to-[#156a8f] hover:brightness-105",
              action.next === "completed" &&
                "bg-gradient-to-b from-[#2bbd63] to-[#187a34] hover:brightness-105",
            )}
          >
            {pending ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : null}
            {action.label}
          </button>
        </form>
      ) : null}
    </Card>
  );
}

function ItemSection({
  title,
  tone,
  items,
}: {
  title: string;
  tone: string;
  items: KitchenItem[];
}) {
  return (
    <div>
      <p
        className={cn(
          "mb-1.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide uppercase",
          tone,
        )}
      >
        {title} · {items.reduce((sum, item) => sum + item.quantity, 0)}
      </p>
      <ItemList items={items} />
    </div>
  );
}

function ItemList({ items }: { items: KitchenItem[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="rounded-2xl border border-white/80 bg-white/65 px-4 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]"
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-[15px] leading-snug font-semibold">
              <span className="mr-1 font-bold">{item.quantity}x</span>
              {item.productName}
            </p>
          </div>
          {item.variantName ? (
            <p className="mt-0.5 text-[12px] text-ios-secondary">
              {item.variantName}
            </p>
          ) : null}
          {item.modifiers.length > 0 ? (
            <p className="mt-0.5 text-[12px] text-ios-secondary">
              + {item.modifiers.map((modifier) => modifier.name).join(", ")}
            </p>
          ) : null}
          {item.note ? (
            <p className="mt-0.5 text-[12px] font-medium text-[#8a4a00]">
              Catatan: {item.note}
            </p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
