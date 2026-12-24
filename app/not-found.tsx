import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-ios-fill px-4">
      <div className="ios-card w-full max-w-md p-6 text-center">
        <p className="text-[13px] font-semibold tracking-[0.08em] text-ios-gray uppercase">
          404
        </p>
        <h1 className="mt-2 text-[22px] leading-tight font-semibold tracking-[-0.02em]">
          Halaman tidak ditemukan
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-ios-secondary">
          Alamat yang Anda buka tidak tersedia atau data sudah dihapus.
        </p>
        <div className="mt-5 flex justify-center">
          <Link
            href="/dashboard"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ios-blue px-4 text-[15px] font-medium text-white shadow-[0_1px_2px_rgba(0,122,255,0.35)] transition hover:bg-[#0071eb]"
          >
            <ArrowLeft className="h-4 w-4" />
            Kembali ke dasbor
          </Link>
        </div>
      </div>
    </div>
  );
}
