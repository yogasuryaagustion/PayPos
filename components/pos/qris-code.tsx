"use client";

import { useMemo } from "react";
import Image from "next/image";
import qrcode from "qrcode-generator";
import { buildDynamicQrisPayload } from "@/lib/qris/emv";
import { cn } from "@/lib/cn";

type QrPath = {
  count: number;
  path: string;
};

function makeQrPath(payload: string): QrPath | null {
  try {
    const code = qrcode(0, "M");
    code.addData(payload);
    code.make();
    const count = code.getModuleCount();
    let path = "";
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (code.isDark(row, col)) path += `M${col} ${row}h1v1h-1z`;
      }
    }
    return { count, path };
  } catch {
    return null;
  }
}

export type QrisResolution =
  | { kind: "dynamic"; qr: QrPath }
  | { kind: "image" }
  | null;

/**
 * Decides what QrisCode will actually draw: a dynamic QR, the uploaded image,
 * or nothing. Callers use this to show QRIS text only when a code is visible.
 */
export function resolveQris(
  payload: string | null,
  amount: number,
  image: string | null,
): QrisResolution {
  if (payload) {
    const dynamic = buildDynamicQrisPayload(payload, amount);
    const qr = dynamic ? makeQrPath(dynamic) : null;
    if (qr) return { kind: "dynamic", qr };
  }
  return image ? { kind: "image" } : null;
}

/**
 * Shows a dynamic QRIS code for the given amount when a static QRIS payload
 * exists. Falls back to the uploaded static QRIS image otherwise.
 */
export function QrisCode({
  payload,
  amount,
  image,
  size,
  className,
  alt = "Kode QRIS",
}: {
  payload: string | null;
  amount: number;
  image: string | null;
  size: number;
  className?: string;
  alt?: string;
}) {
  const resolved = useMemo(
    () => resolveQris(payload, amount, image),
    [payload, amount, image],
  );

  if (resolved?.kind === "dynamic") {
    const qr = resolved.qr;
    const quietZone = 2;
    const extent = qr.count + quietZone * 2;
    return (
      <svg
        viewBox={`${-quietZone} ${-quietZone} ${extent} ${extent}`}
        role="img"
        aria-label={alt}
        className={cn("block w-full rounded-xl bg-white", className)}
      >
        <rect
          x={-quietZone}
          y={-quietZone}
          width={extent}
          height={extent}
          fill="#ffffff"
        />
        <path d={qr.path} fill="#000000" />
      </svg>
    );
  }

  if (resolved?.kind !== "image" || !image) return null;

  return (
    <Image
      src={image}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      className={cn("h-auto rounded-xl bg-white object-contain", className)}
    />
  );
}
