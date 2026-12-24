import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export function Badge({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  // Custom tone classes replace the default fill/text colors.
  const customTone = Boolean(className && /(^|\s)(bg|text)-/.test(className));

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold",
        !customTone && "bg-white/50 text-ios-secondary",
        className,
      )}
      {...props}
    />
  );
}
