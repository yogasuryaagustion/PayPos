"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  LoaderCircle,
  Minus,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { previewVoucher } from "@/app/actions/discounts";
import { createOrder } from "@/app/actions/pos";
import { QuickAvailabilityButton } from "@/components/menu/quick-availability";
import { QrisCode, resolveQris } from "@/components/pos/qris-code";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/flash";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/menu/format";
import {
  computeVoucherDiscount,
  type DiscountType,
} from "@/lib/discounts/calc";
import type { AvailabilityProduct } from "@/lib/menu/availability";
import type { MenuStockAlert } from "@/lib/menu/stock-alerts";
import { computeOrderCharges, formatRate } from "@/lib/pos/charges";
import type { OrderType, PaymentMethod } from "@/lib/pos/order";
import type {
  PosCategory,
  PosCharges,
  PosModifierGroup,
  PosProduct,
} from "@/lib/pos/types";
import { cn } from "@/lib/cn";

type CartModifier = { id: string; name: string; price: number; groupName: string };

type CartLine = {
  key: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantName: string | null;
  unitPrice: number;
  modifiers: CartModifier[];
  quantity: number;
  note: string;
};

type DialogSelection = {
  variantId: string | null;
  modifierIds: string[];
  quantity: number;
  note: string;
};

type DialogState = {
  product: PosProduct;
  editingKey: string | null;
  initial?: DialogSelection;
};

function startPrice(product: PosProduct) {
  if (product.variants.length === 0) return product.basePrice;
  return Math.min(...product.variants.map((variant) => variant.price));
}

function lineKey(
  productId: string,
  variantId: string | null,
  modifierIds: string[],
  note: string,
) {
  return `${productId}|${variantId ?? ""}|${[...modifierIds].sort().join(",")}|${note}`;
}

function lineUnitPrice(line: CartLine) {
  return (
    line.unitPrice + line.modifiers.reduce((sum, item) => sum + item.price, 0)
  );
}

function requiredMin(group: PosModifierGroup) {
  return group.isRequired
    ? Math.max(1, group.minSelect)
    : Math.max(0, group.minSelect);
}

function paymentSuggestions(total: number) {
  if (total <= 0) return [];
  const candidates = [10_000, 20_000, 50_000, 100_000]
    .map((step) => Math.ceil(total / step) * step)
    .filter((value) => value > total);
  return Array.from(new Set(candidates)).slice(0, 3);
}

type AppliedVoucher = {
  code: string;
  name: string;
  discountType: DiscountType;
  discountValue: number;
  minPurchase: number;
  maxDiscount: number | null;
};

export function PosClient({
  products,
  availabilityProducts,
  stockAlerts,
  categories,
  charges,
  canApproveDiscounts,
  canManageAvailability,
  qrisImage,
  qrisPayload,
}: {
  products: PosProduct[];
  availabilityProducts: AvailabilityProduct[];
  stockAlerts: MenuStockAlert[];
  categories: PosCategory[];
  charges: PosCharges;
  canApproveDiscounts: boolean;
  canManageAvailability: boolean;
  qrisImage: string | null;
  qrisPayload: string | null;
}) {
  const stockBlockedByProduct = useMemo(
    () =>
      new Map(
        stockAlerts.map((alert) => [
          alert.productId,
          alert.ingredients.map((ingredient) => ingredient.name),
        ]),
      ),
    [stockAlerts],
  );
  const router = useRouter();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("dine_in");
  const [tableNumber, setTableNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [notes, setNotes] = useState("");
  const [paidInput, setPaidInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "qris" | "split">(
    "cash",
  );
  const [splitCashInput, setSplitCashInput] = useState("");
  const [splitQrisInput, setSplitQrisInput] = useState("");
  const [voucherInput, setVoucherInput] = useState("");
  const [voucher, setVoucher] = useState<AppliedVoucher | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [voucherPending, setVoucherPending] = useState(false);
  const [manualDiscountInput, setManualDiscountInput] = useState("");
  const [discountReason, setDiscountReason] = useState("");
  const [qrisDialog, setQrisDialog] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("all");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Keep recipe-stock warnings current while the POS stays open.
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refreshIfVisible, 20000);
    window.addEventListener("focus", refreshIfVisible);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [router]);

  const filteredProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((product) => {
      if (categoryId !== "all" && product.categoryId !== categoryId) {
        return false;
      }
      if (q && !product.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, query, categoryId]);

  const subtotal = cart.reduce(
    (sum, line) => sum + lineUnitPrice(line) * line.quantity,
    0,
  );
  const voucherDiscount = voucher
    ? computeVoucherDiscount(subtotal, {
        discount_type: voucher.discountType,
        discount_value: voucher.discountValue,
        min_purchase: voucher.minPurchase,
        max_discount: voucher.maxDiscount,
      })
    : 0;
  const manualDigits = manualDiscountInput.replace(/[^0-9]/g, "");
  const manualDiscountRaw = !voucher && canApproveDiscounts
    ? manualDigits
      ? Number(manualDigits)
      : 0
    : 0;
  const manualDiscount = voucher
    ? 0
    : Math.min(subtotal, Math.max(0, manualDiscountRaw));
  const discountAmount = voucher ? voucherDiscount : manualDiscount;
  const totals = computeOrderCharges(subtotal, charges, discountAmount);
  const total = totals.total;
  const paid = paidInput ? Number(paidInput.replace(/[^0-9]/g, "") || 0) : 0;
  const change = paid - total;
  const itemCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const blockedCartLine = cart.find((line) =>
    stockBlockedByProduct.has(line.productId),
  );
  const blockedCartMessage = blockedCartLine
    ? `Bahan resep habis untuk ${blockedCartLine.productName} (${(
        stockBlockedByProduct.get(blockedCartLine.productId) ?? []
      ).join(", ")}). Hapus menu tersebut dari keranjang.`
    : null;

  const splitCash = splitCashInput
    ? Number(splitCashInput.replace(/[^0-9]/g, "") || 0)
    : 0;
  const splitQris = splitQrisInput
    ? Number(splitQrisInput.replace(/[^0-9]/g, "") || 0)
    : 0;
  const splitQrisApplied = Math.min(splitQris, total);
  const splitRemainingForCash = Math.max(0, total - splitQrisApplied);
  const splitCashApplied = Math.min(splitCash, splitRemainingForCash);
  const splitChange = Math.max(0, splitCash - splitCashApplied);
  const splitPaid = Math.min(total, splitQrisApplied + splitCashApplied);
  const splitRemaining = Math.max(0, total - splitPaid);
  const splitError =
    splitQris > total
      ? "Nominal QRIS melebihi total tagihan."
      : splitCash > 0 && splitQris > 0 && splitRemainingForCash === 0
        ? "Total sudah tertutup QRIS. Kosongkan nominal tunai."
        : total > 0 && splitPaid <= 0
          ? "Masukkan nominal tunai atau QRIS."
          : null;
  const splitHasPayment = splitCash > 0 || splitQris > 0;
  const qrisTotalRender = useMemo(
    () => resolveQris(qrisPayload, total, qrisImage),
    [qrisPayload, total, qrisImage],
  );
  const qrisSplitRender = useMemo(
    () => resolveQris(qrisPayload, splitQrisApplied, qrisImage),
    [qrisPayload, splitQrisApplied, qrisImage],
  );

  const voucherInsufficient = Boolean(voucher && voucherDiscount <= 0);
  const manualDiscountInvalid = !voucher && manualDiscountRaw > subtotal;
  const manualReasonMissing =
    !voucher && manualDiscount > 0 && discountReason.trim().length < 3;
  const discountBlocked =
    voucherInsufficient || manualDiscountInvalid || manualReasonMissing;

  function addLine(line: CartLine) {
    setCart((current) => {
      const existing = current.find((item) => item.key === line.key);
      if (existing) {
        return current.map((item) =>
          item.key === line.key
            ? {
                ...item,
                quantity: Math.min(99, item.quantity + line.quantity),
              }
            : item,
        );
      }
      return [...current, line];
    });
  }

  function handleConfirm(selection: DialogSelection) {
    if (!dialog) return;
    const { product, editingKey } = dialog;
    const variant =
      product.variants.find((item) => item.id === selection.variantId) ?? null;
    if (product.variants.length > 0 && !variant) return;

    const modifiers: CartModifier[] = [];
    for (const group of product.groups) {
      for (const option of group.options) {
        if (selection.modifierIds.includes(option.id)) {
          modifiers.push({
            id: option.id,
            name: option.name,
            price: option.price,
            groupName: group.name,
          });
        }
      }
    }

    const note = selection.note.trim();
    const line: CartLine = {
      key: lineKey(
        product.id,
        variant?.id ?? null,
        modifiers.map((modifier) => modifier.id),
        note,
      ),
      productId: product.id,
      productName: product.name,
      variantId: variant?.id ?? null,
      variantName: variant?.name ?? null,
      unitPrice: variant ? variant.price : product.basePrice,
      modifiers,
      quantity: selection.quantity,
      note,
    };

    if (editingKey) {
      setCart((current) => {
        const rest = current.filter((item) => item.key !== editingKey);
        const existing = rest.find((item) => item.key === line.key);
        if (existing) {
          return rest.map((item) =>
            item.key === line.key
              ? {
                  ...item,
                  quantity: Math.min(99, item.quantity + line.quantity),
                }
              : item,
          );
        }
        return [...rest, line];
      });
    } else {
      addLine(line);
    }
    setDialog(null);
  }

  function changeQuantity(key: string, delta: number) {
    setCart((current) =>
      current.map((line) =>
        line.key === key
          ? { ...line, quantity: Math.min(99, Math.max(1, line.quantity + delta)) }
          : line,
      ),
    );
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  async function applyVoucher() {
    if (voucherPending) return;
    const code = voucherInput.trim();
    if (!code) {
      setVoucherError("Masukkan kode voucher.");
      return;
    }
    setVoucherPending(true);
    setVoucherError(null);
    try {
      const result = await previewVoucher({ code, subtotal });
      if (result.error || !result.voucher) {
        setVoucher(null);
        setVoucherError(result.error ?? "Voucher tidak valid.");
        return;
      }
      setVoucher({
        code: result.voucher.code,
        name: result.voucher.name,
        discountType: result.voucher.discountType,
        discountValue: result.voucher.discountValue,
        minPurchase: result.voucher.minPurchase,
        maxDiscount: result.voucher.maxDiscount,
      });
      setVoucherInput(result.voucher.code);
      setManualDiscountInput("");
      setDiscountReason("");
      setError(null);
    } catch {
      setVoucherError("Gagal memeriksa voucher. Coba lagi.");
    } finally {
      setVoucherPending(false);
    }
  }

  function removeVoucher() {
    setVoucher(null);
    setVoucherError(null);
    setVoucherInput("");
  }

  function submitOrder(method: "cash" | "qris" | "split") {
    if (pending) return;
    if (cart.length === 0) {
      setError("Keranjang masih kosong. Pilih produk terlebih dahulu.");
      return;
    }
    if (blockedCartMessage) {
      setError(blockedCartMessage);
      return;
    }
    if (discountBlocked) {
      setError(
        voucherInsufficient
          ? "Voucher tidak berlaku lagi untuk isi keranjang ini."
          : manualDiscountInvalid
            ? "Diskon manual melebihi subtotal."
            : "Alasan diskon manual wajib diisi (minimal 3 karakter).",
      );
      return;
    }
    if (method === "cash" && paid < total) {
      setError("Uang dibayar kurang dari total tagihan.");
      return;
    }
    if (method === "split") {
      if (!splitHasPayment || splitError) {
        setError(splitError ?? "Masukkan nominal tunai atau QRIS.");
        return;
      }
    }
    setError(null);

    const parts =
      method === "split"
        ? [
            ...(splitQris > 0
              ? [{ method: "qris" as PaymentMethod, amount: splitQris }]
              : []),
            ...(splitCash > 0
              ? [{ method: "cash" as PaymentMethod, amount: splitCash }]
              : []),
          ]
        : undefined;

    startTransition(async () => {
      const result = await createOrder({
        items: cart.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          modifierIds: line.modifiers.map((modifier) => modifier.id),
          quantity: line.quantity,
          note: line.note || undefined,
        })),
        orderType,
        paymentMethod: method === "qris" ? "qris" : "cash",
        tableNumber: orderType === "dine_in" ? tableNumber : undefined,
        customerName: customerName || undefined,
        notes: notes || undefined,
        paidAmount:
          method === "cash" ? paid : method === "qris" ? total : 0,
        paymentParts: parts,
        voucherCode: voucher?.code,
        manualDiscount:
          !voucher && manualDiscount > 0 ? manualDiscount : undefined,
        discountReason:
          !voucher && manualDiscount > 0
            ? discountReason.trim()
            : undefined,
      });
      if (result?.error) {
        setError(result.error);
      }
    });
  }

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <section className="min-w-0 space-y-4">
        <div className="ios-card space-y-3 p-4">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ios-gray" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari produk…"
                aria-label="Cari produk"
                className="h-11 bg-white/60 pl-10 text-[14px]"
              />
            </div>
            {canManageAvailability ? (
              <QuickAvailabilityButton products={availabilityProducts} />
            ) : null}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryId("all")}
              className={cn(
                "h-10 shrink-0 cursor-pointer rounded-full px-5 text-[14px] font-semibold transition",
                categoryId === "all"
                  ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                  : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
              )}
            >
              Semua
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                onClick={() => setCategoryId(category.id)}
                className={cn(
                  "h-10 shrink-0 cursor-pointer rounded-full px-5 text-[14px] font-semibold transition",
                  categoryId === category.id
                    ? "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white shadow-[0_10px_20px_-8px_rgba(0,102,245,0.75)]"
                    : "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80",
                )}
              >
                {category.name}
              </button>
            ))}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="ios-card px-5 py-10 text-center text-[14px] text-ios-secondary">
            {products.length === 0
              ? "Belum ada produk aktif. Tambah produk di halaman Menu."
              : "Tidak ada produk yang cocok."}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {filteredProducts.map((product) => {
              const hasOptions =
                product.variants.length > 0 || product.groups.length > 0;
              const missingIngredients = stockBlockedByProduct.get(product.id);
              const isBlocked = Boolean(missingIngredients?.length);
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isBlocked}
                  aria-disabled={isBlocked}
                  title={
                    isBlocked
                      ? `Bahan habis: ${(missingIngredients ?? []).join(", ")}`
                      : undefined
                  }
                  onClick={() => {
                    if (!isBlocked) setDialog({ product, editingKey: null });
                  }}
                  className={cn(
                    "ios-card flex min-w-0 flex-col items-start gap-1.5 p-4 text-left transition",
                    isBlocked
                      ? "cursor-not-allowed opacity-65"
                      : "cursor-pointer hover:-translate-y-0.5 hover:shadow-ios-pop active:scale-[0.99]",
                  )}
                >
                  <span className="text-[15px] leading-snug font-semibold break-words">
                    {product.name}
                  </span>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {product.categoryName ? (
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
                          product.categoryName.toLowerCase() === "minuman"
                            ? "bg-ios-blue-soft text-ios-blue"
                            : "bg-ios-orange/20 text-[#b25e00]",
                        )}
                      >
                        {product.categoryName}
                      </span>
                    ) : null}
                    {isBlocked ? (
                      <span className="rounded-full bg-ios-red/10 px-2.5 py-0.5 text-[11px] font-semibold text-ios-red">
                        Bahan habis
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "mt-auto pt-2 text-[15px] font-bold",
                      isBlocked ? "text-ios-red" : "text-ios-blue",
                    )}
                  >
                    {product.variants.length > 0 ? "Mulai " : ""}
                    {formatRupiah(startPrice(product))}
                  </span>
                  <span
                    className={cn(
                      "text-[11px]",
                      isBlocked ? "font-medium text-ios-red" : "text-ios-gray",
                    )}
                  >
                    {isBlocked
                      ? `${(missingIngredients ?? []).join(", ")} habis`
                      : hasOptions
                        ? "Ada variasi/topping"
                        : "Tanpa variasi"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <aside className="ios-card min-w-0 space-y-4 p-5 lg:sticky lg:top-[104px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em]">
            Keranjang
          </h2>
          {itemCount > 0 ? (
            <button
              type="button"
              onClick={() => setCart([])}
              className="cursor-pointer text-[13px] font-medium text-ios-red hover:underline"
            >
              Kosongkan
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-full bg-white/35 p-1">
          {(["dine_in", "takeaway"] as const).map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setOrderType(type)}
              aria-pressed={orderType === type}
              className={cn(
                "h-10 cursor-pointer rounded-full text-[13px] font-semibold transition",
                orderType === type
                  ? "bg-white text-ios-label shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                  : "text-ios-secondary hover:text-ios-label",
              )}
            >
              {type === "dine_in" ? "Dine In" : "Take Away"}
            </button>
          ))}
        </div>

        {orderType === "dine_in" ? (
          <Input
            value={tableNumber}
            onChange={(event) => setTableNumber(event.target.value)}
            placeholder="Nomor meja (opsional)"
            aria-label="Nomor meja"
            maxLength={20}
            className="h-11 text-[14px]"
          />
        ) : null}

        {cart.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/80 bg-white/25 px-4 py-7 text-center text-[13px] text-ios-secondary">
            Belum ada item. Pilih produk di sebelah kiri.
          </p>
        ) : (
          <ul className="max-h-[300px] space-y-2.5 overflow-y-auto pr-0.5">
            {cart.map((line) => (
              <li
                key={line.key}
                className="rounded-2xl border border-white/65 bg-white/25 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[14px] leading-snug font-semibold">
                      {line.productName}
                    </p>
                    {line.variantName ? (
                      <p className="text-[12px] text-ios-secondary">
                        {line.variantName}
                      </p>
                    ) : null}
                    {line.modifiers.length > 0 ? (
                      <p className="text-[12px] leading-snug text-ios-secondary">
                        +{" "}
                        {line.modifiers
                          .map((modifier) =>
                            modifier.price > 0
                              ? `${modifier.name} (${formatRupiah(modifier.price)})`
                              : modifier.name,
                          )
                          .join(", ")}
                      </p>
                    ) : null}
                    {line.note ? (
                      <p className="text-[12px] text-ios-secondary italic">
                        &ldquo;{line.note}&rdquo;
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        const product = products.find(
                          (item) => item.id === line.productId,
                        );
                        if (!product) return;
                        setDialog({
                          product,
                          editingKey: line.key,
                          initial: {
                            variantId: line.variantId,
                            modifierIds: line.modifiers.map((m) => m.id),
                            quantity: line.quantity,
                            note: line.note,
                          },
                        });
                      }}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ios-secondary hover:bg-ios-fill"
                      aria-label={`Ubah ${line.productName}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeLine(line.key)}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ios-red hover:bg-ios-red/10"
                      aria-label={`Hapus ${line.productName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => changeQuantity(line.key, -1)}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-ios-fill text-ios-label hover:bg-ios-fill-strong"
                      aria-label="Kurangi jumlah"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-7 text-center text-[14px] font-semibold">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => changeQuantity(line.key, 1)}
                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg bg-ios-fill text-ios-label hover:bg-ios-fill-strong"
                      aria-label="Tambah jumlah"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <span className="text-[14px] font-semibold">
                    {formatRupiah(lineUnitPrice(line) * line.quantity)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2 border-t border-white/55 pt-3 text-[14px]">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-ios-secondary">Subtotal</span>
            <span>{formatRupiah(totals.subtotal)}</span>
          </div>
          {discountAmount > 0 ? (
            <div className="flex items-center justify-between text-[13px] text-[#14833b]">
              <span>
                Diskon {voucher ? `(${voucher.code})` : "(manual)"}
              </span>
              <span className="font-semibold">
                −{formatRupiah(discountAmount)}
              </span>
            </div>
          ) : null}
          {charges.serviceRate > 0 || totals.serviceAmount > 0 ? (
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-ios-secondary">
                Biaya layanan ({formatRate(charges.serviceRate)}%)
              </span>
              <span>{formatRupiah(totals.serviceAmount)}</span>
            </div>
          ) : null}
          {charges.taxRate > 0 || totals.taxAmount > 0 ? (
            <div className="flex items-center justify-between text-[13px]">
              <span className="text-ios-secondary">
                Pajak ({formatRate(charges.taxRate)}%)
              </span>
              <span>{formatRupiah(totals.taxAmount)}</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between">
            <span className="text-ios-secondary">Total</span>
            <span className="text-[24px] font-bold tracking-[-0.03em]">
              {formatRupiah(total)}
            </span>
          </div>
          <div className="space-y-2 rounded-2xl border border-white/65 bg-white/25 p-3">
            <p className="text-[13px] font-semibold">Diskon &amp; voucher</p>
            {voucher ? (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-ios-green/15 px-3 py-2 text-[13px]">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#1f8f3f]">
                    {voucher.code} · {voucher.name}
                  </p>
                  <p className="text-[12px] text-ios-secondary">
                    {voucherDiscount > 0
                      ? `Diskon ${formatRupiah(voucherDiscount)}`
                      : "Voucher belum memenuhi syarat"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={removeVoucher}
                  className="shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-semibold text-ios-red hover:bg-ios-red/10"
                >
                  Hapus
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Input
                  value={voucherInput}
                  onChange={(event) => setVoucherInput(event.target.value)}
                  placeholder="Kode voucher"
                  aria-label="Kode voucher"
                  autoComplete="off"
                  maxLength={40}
                  className="h-10 min-w-0 flex-1 text-[13px] uppercase"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="h-10 shrink-0 rounded-full px-3.5"
                  disabled={voucherPending || cart.length === 0}
                  onClick={applyVoucher}
                >
                  {voucherPending ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    "Pakai"
                  )}
                </Button>
              </div>
            )}
            {voucherError ? (
              <p className="text-[12px] font-medium text-ios-red">{voucherError}</p>
            ) : null}
            {voucher && voucherDiscount <= 0 ? (
              <p className="text-[12px] font-medium text-ios-red">
                {voucher.minPurchase > 0
                  ? `Voucher butuh minimal belanja ${formatRupiah(voucher.minPurchase)}. Tambah item atau hapus voucher.`
                  : "Voucher tidak lagi berlaku untuk isi keranjang ini."}
              </p>
            ) : null}
            {!voucher && canApproveDiscounts ? (
              <div className="grid gap-2">
                <Input
                  value={manualDiscountInput}
                  onChange={(event) => setManualDiscountInput(event.target.value)}
                  inputMode="numeric"
                  placeholder="Diskon manual (Rp)"
                  aria-label="Diskon manual (Rp)"
                  autoComplete="off"
                  className="h-10 text-[13px]"
                />
                {manualDiscount > 0 ? (
                  <Input
                    value={discountReason}
                    onChange={(event) => setDiscountReason(event.target.value)}
                    placeholder="Alasan diskon manual (wajib)"
                    aria-label="Alasan diskon manual"
                    autoComplete="off"
                    maxLength={200}
                    className="h-10 text-[13px]"
                  />
                ) : null}
                {manualDiscountInvalid ? (
                  <p className="text-[12px] font-medium text-ios-red">
                    Diskon manual melebihi subtotal.
                  </p>
                ) : null}
              </div>
            ) : null}
            {!canApproveDiscounts && !voucher ? (
              <p className="text-[12px] text-ios-secondary">
                Diskon manual hanya untuk pengguna dengan izin persetujuan
                diskon. Voucher aktif tetap bisa dipakai.
              </p>
            ) : null}
          </div>
          <div className="grid gap-2">
            <label
              htmlFor="pos-customer"
              className="text-[13px] font-medium text-ios-secondary"
            >
              Nama pelanggan (opsional)
            </label>
            <Input
              id="pos-customer"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Contoh: Budi"
              maxLength={80}
              className="h-11 text-[14px]"
            />
          </div>
          <div className="grid gap-2">
            <label
              htmlFor="pos-notes"
              className="text-[13px] font-medium text-ios-secondary"
            >
              Catatan pesanan (opsional)
            </label>
            <Input
              id="pos-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Contoh: tanpa bawang"
              maxLength={300}
              className="h-11 text-[14px]"
            />
          </div>
        </div>

        <div className="space-y-2 border-t border-white/55 pt-3">
          <div className="grid grid-cols-3 gap-1 rounded-full bg-white/35 p-1">
            {(["cash", "qris", "split"] as const).map((method) => (
              <button
                key={method}
                type="button"
                onClick={() => {
                  setPaymentMethod(method);
                  setQrisDialog(false);
                  setError(null);
                }}
                aria-pressed={paymentMethod === method}
                className={cn(
                  "flex h-10 cursor-pointer items-center justify-center rounded-full px-1 text-[12.5px] font-semibold transition",
                  paymentMethod === method
                    ? "bg-white text-ios-label shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
                    : "text-ios-secondary hover:text-ios-label",
                )}
              >
                {method === "cash"
                  ? "Tunai"
                  : method === "qris"
                    ? "QRIS"
                    : "Split / sebagian"}
              </button>
            ))}
          </div>

          {paymentMethod === "cash" ? (
            <>
              <label
                htmlFor="pos-paid"
                className="flex items-center gap-1.5 text-[13px] font-semibold text-ios-label"
              >
                Tunai diterima
              </label>
              <Input
                id="pos-paid"
                value={paidInput}
                onChange={(event) => setPaidInput(event.target.value)}
                inputMode="numeric"
                placeholder="Masukkan nominal"
                autoComplete="off"
                className="h-11 text-[14px]"
              />
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={total <= 0}
                  onClick={() => setPaidInput(String(total))}
                  className="cursor-pointer rounded-full border border-white/85 bg-white/60 px-3.5 py-1.5 text-[12px] font-semibold text-ios-label shadow-[0_6px_14px_-10px_rgba(60,80,150,0.45)] transition hover:bg-white/85 disabled:pointer-events-none disabled:opacity-50"
                >
                  Uang pas
                </button>
                {paymentSuggestions(total).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPaidInput(String(value))}
                    className="cursor-pointer rounded-full border border-white/80 bg-white/45 px-3.5 py-1.5 text-[12px] font-semibold text-ios-label transition hover:bg-white/75"
                  >
                    {formatRupiah(value)}
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between text-[14px]">
                <span className="text-ios-secondary">Kembalian</span>
                <span
                  className={cn(
                    "font-semibold",
                    total > 0 && change < 0 ? "text-ios-red" : "text-[#1f8f3f]",
                  )}
                >
                  {total > 0 && change < 0
                    ? `Kurang ${formatRupiah(Math.abs(change))}`
                    : formatRupiah(Math.max(0, change))}
                </span>
              </div>
            </>
          ) : paymentMethod === "qris" ? (
            <div className="rounded-2xl bg-ios-blue-soft px-4 py-3.5 text-[13px] text-ios-blue">
              <p className="flex items-center gap-1.5 font-semibold">
                <QrCode className="h-4 w-4" />
                Pembayaran QRIS
              </p>
              {qrisTotalRender ? (
                <div className="mt-3 rounded-2xl bg-white p-3 shadow-ios">
                  <QrisCode
                    payload={qrisPayload}
                    amount={total}
                    image={qrisImage}
                    size={220}
                    className="mx-auto max-w-[210px]"
                    alt="Kode QRIS dinamis"
                  />
                </div>
              ) : null}
              <p className="mt-2 leading-relaxed">
                {qrisTotalRender?.kind === "dynamic"
                  ? "Kode QRIS dinamis di atas sudah memuat nominal sebesar total tagihan. Minta pelanggan memindai dan membayar, lalu tekan tombol terima pembayaran setelah dana masuk."
                  : qrisTotalRender?.kind === "image"
                    ? "Minta pelanggan memindai kode QRIS di atas, lalu tekan tombol terima pembayaran setelah dana masuk. Nominal tercatat pas sebesar total tagihan."
                    : qrisPayload
                      ? total > 0
                        ? "Kode QRIS dinamis belum bisa dibuat. Periksa payload QRIS di Pengaturan."
                        : "Kode QRIS dinamis tampil setelah total tagihan lebih dari Rp 0. Tambahkan menu ke keranjang untuk membuat kode QR."
                      : "Gambar QRIS belum diunggah di Pengaturan. Minta pelanggan memindai QRIS toko, lalu tekan tombol terima pembayaran setelah dana masuk. Nominal tercatat pas sebesar total tagihan."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 rounded-2xl bg-ios-fill px-4 py-3.5">
              <p className="text-[13px] font-semibold">Split / bayar sebagian</p>
              <p className="text-[12px] leading-relaxed text-ios-secondary">
                Isi nominal tunai dan/atau QRIS. Bila dibayar kurang dari total,
                kekurangannya disimpan sebagai sisa tagihan (deposit) dan bisa
                dilunasi dari halaman detail pesanan.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[12px] font-medium text-ios-secondary">
                  <span>Tunai diterima (Rp)</span>
                  <Input
                    value={splitCashInput}
                    onChange={(event) => setSplitCashInput(event.target.value)}
                    inputMode="numeric"
                    placeholder="0"
                    autoComplete="off"
                    aria-label="Tunai diterima untuk split atau sebagian"
                    className="h-10 text-[13px]"
                  />
                </label>
                <label className="space-y-1 text-[12px] font-medium text-ios-secondary">
                  <span>Nominal QRIS (Rp)</span>
                  <Input
                    value={splitQrisInput}
                    onChange={(event) => setSplitQrisInput(event.target.value)}
                    inputMode="numeric"
                    placeholder="0"
                    autoComplete="off"
                    aria-label="Nominal QRIS untuk split atau sebagian"
                    className="h-10 text-[13px]"
                  />
                </label>
              </div>
              {splitQris > 0 && qrisSplitRender ? (
                <div className="flex items-center gap-3 rounded-2xl bg-white/70 p-2.5">
                  <QrisCode
                    payload={qrisPayload}
                    amount={splitQrisApplied}
                    image={qrisImage}
                    size={96}
                    className="w-24 shrink-0"
                    alt="Kode QRIS dinamis"
                  />
                  <p className="text-[12px] leading-relaxed text-ios-secondary">
                    {qrisSplitRender.kind === "dynamic"
                      ? `Kode QRIS dinamis di atas sudah memuat nominal ${formatRupiah(splitQrisApplied)}. Minta pelanggan memindai dan membayar.`
                      : `Minta pelanggan memindai kode QRIS ini untuk bagian QRIS ${formatRupiah(splitQrisApplied)}.`}
                  </p>
                </div>
              ) : splitQris > 0 ? (
                <p className="text-[12px] leading-relaxed text-ios-secondary">
                  {qrisPayload
                    ? splitQrisApplied > 0
                      ? "Kode QRIS dinamis belum bisa dibuat. Periksa payload QRIS di Pengaturan."
                      : "Kode QRIS dinamis tampil setelah total tagihan lebih dari Rp 0. Tambahkan menu ke keranjang untuk membuat kode QR."
                    : "Gambar QRIS belum diunggah di Pengaturan. Catat pembayaran QRIS setelah dana masuk."}
                </p>
              ) : null}
              <button
                type="button"
                disabled={total <= 0}
                onClick={() => {
                  setSplitCashInput(String(total));
                  setSplitQrisInput("");
                }}
                className="cursor-pointer rounded-full border border-white/85 bg-white/60 px-3.5 py-1.5 text-[12px] font-semibold text-ios-label shadow-[0_6px_14px_-10px_rgba(60,80,150,0.45)] transition hover:bg-white/85 disabled:pointer-events-none disabled:opacity-50"
              >
                Tunai pas {formatRupiah(total)}
              </button>
              {splitError && splitHasPayment ? (
                <p className="text-[12px] font-medium text-ios-red">
                  {splitError}
                </p>
              ) : null}
              {splitHasPayment ? (
                <dl className="space-y-1 border-t border-white/60 pt-2 text-[13px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ios-secondary">Dibayar sekarang</dt>
                    <dd className="font-semibold">{formatRupiah(splitPaid)}</dd>
                  </div>
                  {splitChange > 0 ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-ios-secondary">Kembalian</dt>
                      <dd className="font-semibold text-[#1f8f3f]">
                        {formatRupiah(splitChange)}
                      </dd>
                    </div>
                  ) : null}
                  {splitRemaining > 0 ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-ios-secondary">Sisa tagihan</dt>
                      <dd className="font-semibold text-[#b25e00]">
                        {formatRupiah(splitRemaining)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
            </div>
          )}
        </div>

        {blockedCartMessage ? (
          <InlineAlert message={blockedCartMessage} />
        ) : null}
        {error ? <InlineAlert message={error} /> : null}

        <Button
          type="button"
          className="w-full"
          disabled={
            pending ||
            cart.length === 0 ||
            Boolean(blockedCartMessage) ||
            discountBlocked ||
            (paymentMethod === "cash" && paid < total) ||
            (paymentMethod === "split" &&
              (!splitHasPayment || Boolean(splitError)))
          }
          onClick={() => {
            if (paymentMethod === "qris") {
              if (cart.length === 0 || discountBlocked || blockedCartMessage) return;
              setError(null);
              setQrisDialog(true);
            } else {
              submitOrder(paymentMethod);
            }
          }}
        >
          {pending ? (
            <>
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Menyimpan…
            </>
          ) : paymentMethod === "qris" ? (
            <>
              Terima pembayaran QRIS
            </>
          ) : paymentMethod === "split" ? (
            <>
              {total > 0 && splitPaid >= total
                ? "Bayar & simpan pesanan"
                : "Simpan dengan sisa bayar"}
            </>
          ) : (
            <>
              Bayar &amp; simpan pesanan
            </>
          )}
        </Button>
      </aside>

      {dialog ? (
        <ProductOptionDialog
          key={`${dialog.product.id}-${dialog.editingKey ?? "new"}`}
          product={dialog.product}
          initial={dialog.initial}
          editing={dialog.editingKey !== null}
          onCancel={() => setDialog(null)}
          onConfirm={handleConfirm}
        />
      ) : null}

      {qrisDialog ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/25 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi pembayaran QRIS"
          onClick={() => {
            if (!pending) setQrisDialog(false);
          }}
        >
          <div
            className="ios-glass-panel w-full max-w-sm rounded-t-[26px] p-5 shadow-ios-pop sm:rounded-[26px]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-ios-blue-soft text-ios-blue">
              <QrCode className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-[20px] leading-tight font-semibold tracking-[-0.02em]">
              Konfirmasi QRIS
            </h2>
            <p className="mt-1.5 text-[14px] leading-relaxed text-ios-secondary">
              {qrisTotalRender?.kind === "dynamic"
                ? "Kode QRIS dinamis di bawah sudah memuat nominal tagihan. Pastikan pelanggan sudah memindai dan membayar sebesar berikut."
                : qrisPayload && !qrisTotalRender
                  ? "Kode QRIS dinamis belum bisa dibuat untuk total ini. Periksa payload QRIS di Pengaturan."
                  : "Pastikan pelanggan sudah memindai QRIS toko dan pembayaran sebesar berikut sudah diterima."}
            </p>
            {qrisTotalRender ? (
              <div className="mt-3 rounded-2xl bg-white p-3 shadow-ios">
                <QrisCode
                  payload={qrisPayload}
                  amount={total}
                  image={qrisImage}
                  size={220}
                  className="mx-auto max-w-[210px]"
                  alt="Kode QRIS dinamis"
                />
              </div>
            ) : (
              <p className="mt-3 rounded-2xl bg-ios-fill px-4 py-3 text-[13px] leading-relaxed text-ios-secondary">
                {qrisPayload
                  ? "Kode QRIS dinamis belum bisa dibuat."
                  : "QRIS belum diatur di Pengaturan."}
              </p>
            )}
            <p className="mt-3 rounded-2xl bg-ios-fill px-4 py-3 text-[22px] font-semibold tracking-[-0.02em]">
              {formatRupiah(total)}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() => setQrisDialog(false)}
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={pending}
                onClick={() => {
                  setQrisDialog(false);
                  submitOrder("qris");
                }}
              >
                {pending ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Pembayaran diterima
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ProductOptionDialog({
  product,
  initial,
  editing,
  onCancel,
  onConfirm,
}: {
  product: PosProduct;
  initial?: DialogSelection;
  editing: boolean;
  onCancel: () => void;
  onConfirm: (selection: DialogSelection) => void;
}) {
  const [variantId, setVariantId] = useState<string | null>(() => {
    if (product.variants.length === 0) return null;
    if (
      initial?.variantId &&
      product.variants.some((variant) => variant.id === initial.variantId)
    ) {
      return initial.variantId;
    }
    return product.variants[0].id;
  });
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    (initial?.modifierIds ?? []).filter((id) =>
      product.groups.some((group) =>
        group.options.some((option) => option.id === id),
      ),
    ),
  );
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [note, setNote] = useState(initial?.note ?? "");

  const variant =
    product.variants.find((item) => item.id === variantId) ?? null;
  const basePrice = variant ? variant.price : product.basePrice;

  const selectedModifiers = product.groups.flatMap((group) =>
    group.options.filter((option) => selectedIds.includes(option.id)),
  );
  const modifiersTotal = selectedModifiers.reduce(
    (sum, option) => sum + option.price,
    0,
  );
  const lineTotal = (basePrice + modifiersTotal) * quantity;

  let validationError: string | null = null;
  if (product.variants.length > 0 && !variant) {
    validationError = "Pilih variasi terlebih dahulu.";
  }
  if (!validationError) {
    for (const group of product.groups) {
      const count = group.options.filter((option) =>
        selectedIds.includes(option.id),
      ).length;
      const min = requiredMin(group);
      if (count < min) {
        validationError = `Pilih minimal ${min} pilihan untuk ${group.name}.`;
        break;
      }
    }
  }

  function toggleOption(group: PosModifierGroup, optionId: string) {
    setSelectedIds((current) => {
      if (current.includes(optionId)) {
        return current.filter((id) => id !== optionId);
      }
      const groupOptionIds = new Set(group.options.map((option) => option.id));
      const selectedInGroup = current.filter((id) => groupOptionIds.has(id));
      if (selectedInGroup.length >= group.maxSelect) {
        const drop = selectedInGroup[0];
        return [...current.filter((id) => id !== drop), optionId];
      }
      return [...current, optionId];
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/25 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onCancel}
    >
      <div
        className="ios-glass-panel max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-[26px] p-5 shadow-ios-pop sm:rounded-[26px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[20px] leading-tight font-semibold tracking-[-0.02em]">
              {product.name}
            </h2>
            <p className="mt-0.5 text-[13px] text-ios-secondary">
              {editing ? "Ubah item keranjang" : formatRupiah(basePrice)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-ios-secondary hover:bg-ios-fill"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {product.variants.length > 0 ? (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ios-secondary">
                Variasi
              </p>
              <div className="space-y-2">
                {product.variants.map((item) => (
                  <label
                    key={item.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 text-[14px] transition",
                      variantId === item.id
                        ? "border-ios-blue bg-ios-blue-soft/70"
                        : "border-white/70 bg-white/30 hover:bg-white/55",
                    )}
                  >
                    <input
                      type="radio"
                      name="variant"
                      checked={variantId === item.id}
                      onChange={() => setVariantId(item.id)}
                      className="h-4 w-4 accent-[#007aff]"
                    />
                    <span className="flex-1 font-medium">{item.name}</span>
                    <span>{formatRupiah(item.price)}</span>
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          {product.groups.map((group) => {
            const count = group.options.filter((option) =>
              selectedIds.includes(option.id),
            ).length;
            const min = requiredMin(group);
            return (
              <div key={group.id}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="text-[13px] font-semibold text-ios-secondary">
                    {group.name}
                  </p>
                  {min > 0 ? (
                    <Badge className="bg-ios-orange/15 text-[#b25e00]">
                      Wajib
                    </Badge>
                  ) : null}
                  <Badge>
                    {group.maxSelect > 1
                      ? `Pilih ${min}–${group.maxSelect}`
                      : min > 0
                        ? "Pilih 1"
                        : "Opsional"}
                  </Badge>
                </div>
                <div className="space-y-2">
                  {group.options.map((option) => {
                    const checked = selectedIds.includes(option.id);
                    const disabled =
                      !checked &&
                      group.maxSelect === 1 &&
                      count >= group.maxSelect;
                    return (
                      <label
                        key={option.id}
                        className={cn(
                          "flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-[14px] transition",
                          checked
                            ? "border-ios-blue bg-ios-blue-soft/70"
                            : "border-white/70 bg-white/30 hover:bg-white/55",
                          disabled && "cursor-not-allowed opacity-60",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOption(group, option.id)}
                          className="h-4 w-4 accent-[#007aff]"
                        />
                        <span className="flex-1 font-medium">
                          {option.name}
                        </span>
                        <span className="text-[13px] text-ios-secondary">
                          {option.price > 0
                            ? `+${formatRupiah(option.price)}`
                            : "Gratis"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}

          <div className="grid gap-3 sm:grid-cols-[150px_1fr]">
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ios-secondary">
                Jumlah
              </p>
              <div className="flex items-center gap-1 rounded-2xl bg-ios-fill p-1">
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white text-ios-label shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  aria-label="Kurangi jumlah"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="flex-1 text-center text-[15px] font-semibold">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((value) => Math.min(99, value + 1))}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white text-ios-label shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                  aria-label="Tambah jumlah"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ios-secondary">
                Catatan item (opsional)
              </p>
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Contoh: tidak pedas"
                maxLength={200}
                className="bg-ios-fill"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 border-t border-ios-separator/70 pt-4">
          {validationError ? <InlineAlert message={validationError} /> : null}
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] text-ios-secondary">Subtotal item</p>
              <p className="text-[18px] font-semibold tracking-[-0.02em]">
                {formatRupiah(lineTotal)}
              </p>
            </div>
            <Button
              type="button"
              disabled={Boolean(validationError)}
              onClick={() =>
                onConfirm({
                  variantId,
                  modifierIds: selectedIds,
                  quantity,
                  note,
                })
              }
            >
              {editing ? "Simpan perubahan" : "Tambah ke keranjang"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
