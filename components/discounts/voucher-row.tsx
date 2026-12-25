import {
  deleteVoucher,
  toggleVoucherActive,
  updateVoucher,
} from "@/app/actions/discounts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Input, Select } from "@/components/ui/input";
import { formatVoucherValue } from "@/lib/discounts/calc";
import { formatRupiah } from "@/lib/menu/format";

export type VoucherView = {
  id: string;
  code: string;
  name: string;
  description: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  minPurchase: number;
  maxDiscount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  isActive: boolean;
  usageCount: number;
  status: "active" | "inactive" | "scheduled" | "expired" | "exhausted";
};

const STATUS_LABEL: Record<VoucherView["status"], string> = {
  active: "Aktif",
  inactive: "Nonaktif",
  scheduled: "Belum berlaku",
  expired: "Kedaluwarsa",
  exhausted: "Kuota habis",
};

const STATUS_BADGE: Record<VoucherView["status"], string> = {
  active: "bg-ios-green/15 text-[#1f8f3f]",
  inactive: "bg-ios-fill-strong text-ios-secondary",
  scheduled: "bg-ios-blue-soft text-ios-blue",
  expired: "bg-ios-orange/15 text-[#b25e00]",
  exhausted: "bg-ios-purple/10 text-ios-purple",
};

function dateInput(value: string | null) {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function formatDateTimeShort(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function VoucherRow({ voucher }: { voucher: VoucherView }) {
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-ios-fill px-2 py-1 font-mono text-[13px] font-semibold tracking-wide">
              {voucher.code}
            </span>
            <span className="text-[15px] font-semibold">{voucher.name}</span>
            <Badge className={STATUS_BADGE[voucher.status]}>
              {STATUS_LABEL[voucher.status]}
            </Badge>
          </div>
          <p className="mt-1 text-[13px] text-ios-secondary">
            Diskon {formatVoucherValue({
              discount_type: voucher.discountType,
              discount_value: voucher.discountValue,
              max_discount: voucher.maxDiscount,
            })}
            {voucher.minPurchase > 0
              ? ` · minimal belanja ${formatRupiah(voucher.minPurchase)}`
              : " · tanpa minimal belanja"}
            {" · "}
            {voucher.usageCount} kali dipakai
            {voucher.usageLimit !== null ? ` dari ${voucher.usageLimit}` : ""}
          </p>
          <p className="mt-0.5 text-[12px] text-ios-secondary">
            {voucher.startsAt
              ? `Mulai ${formatDateTimeShort(voucher.startsAt)}`
              : "Mulai kapan saja"}
            {" · "}
            {voucher.endsAt
              ? `Sampai ${formatDateTimeShort(voucher.endsAt)}`
              : "Tanpa batas tanggal"}
          </p>
          {voucher.description ? (
            <p className="mt-1 text-[13px] text-ios-secondary">
              {voucher.description}
            </p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <form action={toggleVoucherActive}>
            <input type="hidden" name="id" value={voucher.id} />
            <input
              type="hidden"
              name="active"
              value={voucher.isActive ? "false" : "true"}
            />
            <Button type="submit" variant="secondary" size="sm" className="rounded-full px-3.5">
              {voucher.isActive ? "Nonaktifkan" : "Aktifkan"}
            </Button>
          </form>
          <form action={deleteVoucher}>
            <input type="hidden" name="id" value={voucher.id} />
            <ConfirmButton
              type="submit"
              variant="danger"
              size="sm"
              className="rounded-full px-3.5"
              confirm={`Hapus voucher ${voucher.code}? Pesanan lama tetap menyimpan kode dan diskonnya.`}
            >
              Hapus
            </ConfirmButton>
          </form>
        </div>
      </div>

      <details className="group">
        <summary className="inline-flex cursor-pointer list-none items-center rounded-full border border-white/85 bg-white/55 px-3.5 py-1.5 text-[12px] font-semibold text-ios-label shadow-[0_6px_14px_-10px_rgba(60,80,150,0.45)] transition hover:bg-white/80">
          Ubah voucher
        </summary>
        <form
          action={updateVoucher}
          className="mt-3 grid gap-3 rounded-[20px] border border-white/65 bg-white/25 p-4 sm:grid-cols-2"
        >
          <input type="hidden" name="id" value={voucher.id} />
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Kode voucher</span>
            <Input
              name="code"
              defaultValue={voucher.code}
              required
              minLength={3}
              maxLength={24}
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Nama voucher</span>
            <Input
              name="name"
              defaultValue={voucher.name}
              required
              minLength={2}
              maxLength={80}
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Jenis diskon</span>
            <Select name="discountType" defaultValue={voucher.discountType} className="h-10 text-[13px]">
              <option value="percent">Persen dari subtotal</option>
              <option value="fixed">Nominal rupiah</option>
            </Select>
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Nilai diskon</span>
            <Input
              name="discountValue"
              defaultValue={String(voucher.discountValue)}
              inputMode="numeric"
              required
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Minimal pembelian (Rp)</span>
            <Input
              name="minPurchase"
              defaultValue={String(voucher.minPurchase)}
              inputMode="numeric"
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Batas diskon persen (Rp)</span>
            <Input
              name="maxDiscount"
              defaultValue={String(voucher.maxDiscount ?? 0)}
              inputMode="numeric"
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Berlaku mulai</span>
            <Input
              name="startsAt"
              type="date"
              defaultValue={dateInput(voucher.startsAt)}
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Berlaku sampai</span>
            <Input
              name="endsAt"
              type="date"
              defaultValue={dateInput(voucher.endsAt)}
              className="h-10 text-[13px]"
            />
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary">
            <span>Batas pemakaian (0 = tanpa batas)</span>
            <Input
              name="usageLimit"
              defaultValue={String(voucher.usageLimit ?? 0)}
              inputMode="numeric"
              className="h-10 text-[13px]"
            />
          </label>
          <label className="flex items-center gap-2.5 self-end rounded-xl border border-white/70 bg-white/35 px-3.5 py-2.5 text-[13px] font-medium">
            <input
              name="isActive"
              type="checkbox"
              defaultChecked={voucher.isActive}
              className="h-4 w-4 accent-[#007aff]"
            />
            Voucher aktif
          </label>
          <label className="space-y-1.5 text-[13px] font-medium text-ios-secondary sm:col-span-2">
            <span>Keterangan</span>
            <Input
              name="description"
              defaultValue={voucher.description}
              maxLength={200}
              className="h-10 text-[13px]"
            />
          </label>
          <div className="flex justify-end sm:col-span-2">
            <Button type="submit" variant="secondary" size="sm" className="rounded-full px-4">
              Simpan perubahan
            </Button>
          </div>
        </form>
      </details>
    </li>
  );
}
