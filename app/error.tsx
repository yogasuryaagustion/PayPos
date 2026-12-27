"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  isStaleServerActionError,
  reloadForStaleServerAction,
} from "@/lib/client/stale-server-action";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const staleAction = isStaleServerActionError(error);

  useEffect(() => {
    if (staleAction) {
      reloadForStaleServerAction(error);
      return;
    }
    console.error(error);
  }, [error, staleAction]);

  if (staleAction) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-ios-fill px-4">
        <div className="ios-card w-full max-w-md p-6 text-center">
          <LoaderCircle className="mx-auto h-8 w-8 animate-spin text-ios-blue" />
          <h1 className="mt-4 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
            Memuat ulang halaman
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ios-secondary">
            Versi aplikasi sudah berubah. Halaman dimuat ulang otomatis agar
            memakai versi terbaru. Bila tidak, tekan tombol di bawah.
          </p>
          <div className="mt-5 flex justify-center">
            <Button type="button" onClick={() => window.location.reload()}>
              Muat ulang halaman
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-ios-fill px-4">
      <div className="ios-card w-full max-w-md p-6 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-ios-red/10 text-ios-red">
          <CircleAlert className="h-6 w-6" />
        </span>
        <h1 className="mt-4 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
          Terjadi kesalahan
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ios-secondary">
          Halaman ini gagal dimuat. Coba lagi, atau kembali ke dasbor bila
          masalah berlanjut.
        </p>
        {error.digest ? (
          <p className="mt-2 text-[12px] text-ios-gray">
            Kode: {error.digest}
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button type="button" onClick={reset}>
            Coba lagi
          </Button>
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center justify-center rounded-xl border border-ios-separator bg-white px-4 text-[15px] font-medium text-ios-label transition hover:bg-ios-fill"
          >
            Kembali ke dasbor
          </Link>
        </div>
      </div>
    </div>
  );
}
