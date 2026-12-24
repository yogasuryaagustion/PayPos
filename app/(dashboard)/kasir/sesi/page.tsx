import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, Wallet } from "lucide-react";
import { CloseCashSessionForm } from "@/components/pos/close-cash-session-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Flash } from "@/components/ui/flash";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { formatRupiah } from "@/lib/menu/format";
import { formatDateTime } from "@/lib/pos/order";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Sesi kas",
};

export default function CashSessionsPage({
  searchParams,
}: PageProps<"/kasir/sesi">) {
  return (
    <Suspense fallback={<SessionsSkeleton />}>
      <SessionsContent searchParams={searchParams} />
    </Suspense>
  );
}

type SessionData = {
  id: string;
  openedByName: string;
  openedAt: string;
  openingCash: number;
  closedByName: string | null;
  closedAt: string | null;
  closingCash: number | null;
  notes: string | null;
  status: "open" | "closed";
  sales: number;
  salesCash: number;
  salesQris: number;
  orderCount: number;
};

async function SessionsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [, params] = await Promise.all([
    requirePermission(PERMISSIONS.paymentsManage),
    searchParams,
  ]);
  const supabase = await createClient();

  const { data: sessionsData } = await supabase
    .from("cash_sessions")
    .select(
      "id, opened_by_name, opened_at, opening_cash, closed_by_name, closed_at, closing_cash, notes, status",
    )
    .order("opened_at", { ascending: false })
    .limit(30);

  const sessionIds = (sessionsData ?? []).map((row) => row.id as string);
  const ordersQuery = supabase
    .from("orders")
    .select("cash_session_id, total, status, payment_method");
  const { data: ordersData } = sessionIds.length
    ? await ordersQuery.in("cash_session_id", sessionIds)
    : { data: [] };

  const totals = new Map<
    string,
    { sales: number; salesCash: number; salesQris: number; orderCount: number }
  >();
  for (const row of ordersData ?? []) {
    if (row.status === "cancelled" || row.status === "refunded") continue;
    const sessionId = row.cash_session_id as string;
    const entry = totals.get(sessionId) ?? {
      sales: 0,
      salesCash: 0,
      salesQris: 0,
      orderCount: 0,
    };
    const total = Number(row.total ?? 0);
    entry.sales += total;
    if (row.payment_method === "qris") {
      entry.salesQris += total;
    } else {
      entry.salesCash += total;
    }
    entry.orderCount += 1;
    totals.set(sessionId, entry);
  }

  const sessions: SessionData[] = (sessionsData ?? []).map((row) => {
    const id = row.id as string;
    const summary = totals.get(id) ?? {
      sales: 0,
      salesCash: 0,
      salesQris: 0,
      orderCount: 0,
    };
    return {
      id,
      openedByName: (row.opened_by_name as string) || "Kasir",
      openedAt: row.opened_at as string,
      openingCash: Number(row.opening_cash ?? 0),
      closedByName: (row.closed_by_name as string | null) ?? null,
      closedAt: (row.closed_at as string | null) ?? null,
      closingCash:
        row.closing_cash === null || row.closing_cash === undefined
          ? null
          : Number(row.closing_cash),
      notes: (row.notes as string | null) ?? null,
      status: row.status === "open" ? "open" : "closed",
      sales: summary.sales,
      salesCash: summary.salesCash,
      salesQris: summary.salesQris,
      orderCount: summary.orderCount,
    };
  });

  const openSession = sessions.find((session) => session.status === "open") ?? null;
  const history = sessions.filter((session) => session.status === "closed");
  const ok = typeof params.ok === "string" ? params.ok : null;
  const error = typeof params.error === "string" ? params.error : null;

  const openExpected = openSession
    ? openSession.openingCash + openSession.salesCash
    : 0;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/kasir"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-ios-blue hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke kasir
        </Link>
      </div>

      <header>
        <h1 className="text-[30px] leading-tight font-semibold tracking-[-0.03em]">
          Sesi kas
        </h1>
        <p className="mt-1.5 text-[15px] text-ios-secondary">
          Buka hari dengan modal awal, lalu tutup dengan hitung uang di laci.
        </p>
      </header>

      <Flash ok={ok} error={error} />

      {openSession ? (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-ios-green/15 text-[#1f8f3f]">
                <Wallet className="h-[18px] w-[18px]" />
              </span>
              <div>
                <CardTitle>Sesi kas berjalan</CardTitle>
                <CardDescription>
                  Dibuka {formatDateTime(openSession.openedAt)} oleh{" "}
                  {openSession.openedByName} · {openSession.orderCount} pesanan
                </CardDescription>
              </div>
            </div>
            <Badge className="bg-ios-green/15 text-[#1f8f3f]">Terbuka</Badge>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SummaryTile label="Modal awal" value={formatRupiah(openSession.openingCash)} />
            <SummaryTile label="Penjualan tunai" value={formatRupiah(openSession.salesCash)} />
            <SummaryTile label="Penjualan QRIS" value={formatRupiah(openSession.salesQris)} />
            <SummaryTile label="Uang seharusnya" value={formatRupiah(openExpected)} />
          </dl>

          <CloseCashSessionForm
            sessionId={openSession.id}
            expectedCash={openExpected}
          />
        </Card>
      ) : (
        <Card>
          <CardTitle>Tidak ada sesi kas terbuka</CardTitle>
          <CardDescription>
            Buka sesi kas di halaman kasir sebelum mulai membuat pesanan.
          </CardDescription>
          <div className="mt-4">
            <Link
              href="/kasir"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-ios-blue px-4 text-[14px] font-medium text-white shadow-[0_1px_2px_rgba(0,122,255,0.35)] transition hover:bg-[#0071eb]"
            >
              <Wallet className="h-4 w-4" />
              Buka di halaman kasir
            </Link>
          </div>
        </Card>
      )}

      <Card className="p-0">
        <div className="px-5 pt-5 pb-4">
          <CardTitle>Riwayat sesi</CardTitle>
          <CardDescription>
            {history.length} sesi kas sudah ditutup.
          </CardDescription>
        </div>
        <ul className="divide-y divide-ios-separator/70 border-t border-ios-separator/70">
          {history.map((session) => {
            const expected = session.openingCash + session.salesCash;
            const difference =
              (session.closingCash ?? 0) - expected;
            return (
              <li key={session.id} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-semibold">
                      {formatDateTime(session.openedAt)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ios-secondary">
                      Dibuka {session.openedByName} · ditutup{" "}
                      {session.closedAt ? formatDateTime(session.closedAt) : "-"}
                      {session.closedByName
                        ? ` oleh ${session.closedByName}`
                        : ""}
                    </p>
                  </div>
                  <Badge
                    className={
                      difference === 0
                        ? "bg-ios-green/15 text-[#1f8f3f]"
                        : difference > 0
                          ? "bg-ios-orange/15 text-[#b25e00]"
                          : "bg-ios-red/10 text-ios-red"
                    }
                  >
                    {difference === 0
                      ? "Pas"
                      : difference > 0
                        ? `Lebih ${formatRupiah(difference)}`
                        : `Kurang ${formatRupiah(Math.abs(difference))}`}
                  </Badge>
                </div>

                <dl className="grid grid-cols-2 gap-2 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <dt className="text-ios-secondary">Modal awal</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.openingCash)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Tunai</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.salesCash)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">QRIS</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.salesQris)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Pesanan</dt>
                    <dd className="font-medium">{session.orderCount}</dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Seharusnya</dt>
                    <dd className="font-medium">{formatRupiah(expected)}</dd>
                  </div>
                  <div>
                    <dt className="text-ios-secondary">Uang fisik</dt>
                    <dd className="font-medium">
                      {formatRupiah(session.closingCash ?? 0)}
                    </dd>
                  </div>
                </dl>

                {session.notes ? (
                  <p className="rounded-xl bg-ios-fill px-3.5 py-2.5 text-[13px] text-ios-secondary">
                    Catatan: {session.notes}
                  </p>
                ) : null}
              </li>
            );
          })}
          {history.length === 0 ? (
            <li className="px-5 py-8 text-center text-[14px] text-ios-secondary">
              Belum ada sesi kas yang ditutup.
            </li>
          ) : null}
        </ul>
      </Card>
    </div>
  );
}

function SummaryTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-ios-fill px-4 py-3">
      <dt className="text-[12px] text-ios-secondary">{label}</dt>
      <dd className="mt-0.5 text-[17px] font-semibold tracking-[-0.01em]">
        {value}
      </dd>
    </div>
  );
}

function SessionsSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-5 w-36 animate-pulse rounded-lg bg-ios-fill-strong" />
      <div className="h-9 w-48 animate-pulse rounded-xl bg-ios-fill-strong" />
      <div className="h-[320px] animate-pulse rounded-[22px] bg-white/70" />
      <div className="h-[260px] animate-pulse rounded-[22px] bg-white/70" />
    </div>
  );
}
