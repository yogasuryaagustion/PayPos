import Link from "next/link";
import { CircleAlert, ShoppingBasket } from "lucide-react";
import { cn } from "@/lib/cn";
import {
  stockIssueSummary,
  type MenuStockAlert,
} from "@/lib/menu/stock-alerts";

export function StockAlertBanner({
  alerts,
  showAction = true,
  className,
}: {
  alerts: MenuStockAlert[];
  showAction?: boolean;
  className?: string;
}) {
  if (alerts.length === 0) return null;

  const ingredientNames = Array.from(
    new Set(
      alerts.flatMap((alert) =>
        alert.ingredients.map((ingredient) => ingredient.name),
      ),
    ),
  );

  return (
    <section
      role="alert"
      aria-label="Peringatan bahan resep habis"
      className={cn(
        "rounded-[22px] border border-ios-red/25 bg-ios-red/[0.07] px-4 py-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-sm",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ios-red/10 text-ios-red">
          <CircleAlert className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-ios-red">
            Bahan resep habis: {ingredientNames.join(", ")}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-ios-secondary">
            {alerts.length} menu aktif terdampak. Menu tersebut otomatis
            ditandai &ldquo;Bahan habis&rdquo; di kasir sampai stok bahan
            diisi.
          </p>
          <ul className="mt-2.5 flex flex-wrap gap-1.5">
            {alerts.map((alert) => (
              <li
                key={alert.productId}
                className="rounded-full border border-ios-red/20 bg-white/60 px-2.5 py-1 text-[12px] text-ios-label"
              >
                <span className="font-semibold">{alert.productName}</span>
                <span className="text-ios-secondary">
                  {" "}
                  ·{" "}
                  {stockIssueSummary(alert) === alert.productName
                    ? "bahan habis"
                    : `${stockIssueSummary(alert)} habis`}
                </span>
              </li>
            ))}
          </ul>
          {showAction ? (
            <Link
              href="/inventaris/belanja"
              className="mt-2.5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ios-red hover:underline"
            >
              <ShoppingBasket className="h-3.5 w-3.5" />
              Isi stok bahan
            </Link>
          ) : (
            <p className="mt-2 text-[12px] text-ios-secondary">
              Minta manajer atau admin untuk mengisi stok bahan.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
