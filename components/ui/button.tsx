import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const VARIANTS = {
  primary:
    "bg-gradient-to-b from-[#1f8cff] to-[#0066f5] text-white hover:brightness-105 shadow-[0_10px_20px_-8px_rgba(0,102,245,0.7)] active:scale-[0.98]",
  secondary:
    "border border-white/85 bg-white/55 text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.45)] hover:bg-white/80 active:scale-[0.98]",
  ghost: "text-ios-blue hover:bg-ios-blue/10 active:scale-[0.98]",
  danger:
    "border border-red-400/15 bg-red-500/10 text-ios-red hover:bg-red-500/15 active:scale-[0.98]",
} as const;

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANTS;
  size?: "sm" | "md";
};

export function Button({
  variant = "primary",
  size = "md",
  className,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      disabled={disabled}
      className={cn(
        "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[14px] font-semibold transition duration-150",
        "disabled:pointer-events-none disabled:opacity-50",
        size === "sm" ? "h-8 px-3.5 text-[13px]" : "h-11 px-[18px] text-[14px]",
        VARIANTS[variant],
        className,
      )}
      {...props}
    />
  );
}
