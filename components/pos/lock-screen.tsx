"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import {
  ArrowLeft,
  CircleAlert,
  LoaderCircle,
  Lock,
  LogOut,
  Users,
} from "lucide-react";
import {
  switchCashierWithPin,
  unlockCashierScreen,
} from "@/app/actions/cashier-lock";
import { logout } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { reloadForStaleServerAction } from "@/lib/client/stale-server-action";
import { cn } from "@/lib/cn";

export type LockSwitchTarget = { id: string; name: string };

const KEYPAD_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const KEYPAD_CLASS =
  "h-14 rounded-2xl border border-white/80 bg-white/70 text-[22px] font-semibold text-ios-label shadow-[0_8px_18px_-12px_rgba(60,80,150,0.4)] transition hover:bg-white active:scale-[0.97] disabled:opacity-50";

function initialsOf(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "K"
  );
}

export function LockScreen({
  currentUser,
  targets,
  hasPin,
}: {
  currentUser: LockSwitchTarget;
  targets: LockSwitchTarget[];
  hasPin: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const activeTarget = selectedId
    ? (targets.find((target) => target.id === selectedId) ?? null)
    : null;
  const isSwitch = activeTarget !== null;
  const activeName = activeTarget?.name ?? currentUser.name;
  const canEnterPin = isSwitch || hasPin;

  function selectTarget(id: string | null) {
    if (pending) return;
    setSelectedId(id);
    setPin("");
    setError(null);
  }

  function pressKey(key: string) {
    if (pending) return;
    setError(null);
    if (key === "clear") {
      setPin("");
      return;
    }
    if (key === "back") {
      setPin((value) => value.slice(0, -1));
      return;
    }
    setPin((value) => (value.length < 6 ? value + key : value));
  }

  function submit() {
    if (pending || pin.length < 4) return;
    startTransition(async () => {
      try {
        const result =
          activeTarget !== null
            ? await switchCashierWithPin({ userId: activeTarget.id, pin })
            : await unlockCashierScreen({ pin });
        if (result?.error) {
          setError(result.error);
          setPin("");
        }
      } catch (caught) {
        if (reloadForStaleServerAction(caught)) return;
        unstable_rethrow(caught);
        console.error(caught);
        setError("Terjadi kesalahan saat memproses. Coba lagi.");
        setPin("");
      }
    });
  }

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-8">
      <div className="login-backdrop pointer-events-none absolute inset-0 -z-10" />

      <div className="mx-auto w-full max-w-[900px]">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-[19px] bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white shadow-[0_14px_30px_-10px_rgba(0,122,255,0.75)]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-[28px] font-bold tracking-[-0.03em]">
            {isSwitch ? `Masuk sebagai ${activeName}` : "Layar kasir terkunci"}
          </h1>
          <p className="mt-1 text-[14px] text-ios-secondary">
            {isSwitch
              ? "Masukkan PIN kasir tujuan untuk mengganti sesi di tablet ini."
              : "Masukkan PIN untuk membuka layar atau pilih kasir lain untuk berganti cepat."}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="ios-card space-y-4 bg-white/75 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold tracking-[0.08em] text-ios-gray uppercase">
                  {isSwitch ? "Ganti kasir" : "Sesi saat ini"}
                </p>
                <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em]">
                  {isSwitch ? activeName : currentUser.name}
                </h2>
              </div>
              {selectedId ? (
                <button
                  type="button"
                  onClick={() => selectTarget(null)}
                  disabled={pending}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-ios-blue hover:underline disabled:opacity-50"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Kembali
                </button>
              ) : null}
            </div>

            {!canEnterPin ? (
              <div className="rounded-2xl bg-ios-orange/10 px-4 py-3.5 text-[13px] leading-relaxed font-medium text-[#8a4a00]">
                PIN akun ini belum diatur. Keluar lalu masuk dengan email dan
                kata sandi untuk mengatur PIN.
              </div>
            ) : (
              <>
                <div
                  className="flex items-center justify-center gap-2.5 py-2"
                  aria-label={`${pin.length} digit PIN dimasukkan`}
                >
                  {Array.from({ length: 6 }).map((_, index) => (
                    <span
                      key={index}
                      className={cn(
                        "h-3.5 w-3.5 rounded-full border transition",
                        index < pin.length
                          ? "border-ios-blue bg-ios-blue"
                          : "border-ios-gray/35 bg-white/75",
                      )}
                    />
                  ))}
                </div>
                <p className="-mt-2 text-center text-[12px] text-ios-gray">
                  PIN 4–6 digit
                </p>

                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl bg-ios-red/10 px-3.5 py-3 text-[13px] font-medium text-ios-red"
                  >
                    <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <div className="grid grid-cols-3 gap-2.5">
                  {KEYPAD_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => pressKey(key)}
                      disabled={pending}
                      className={KEYPAD_CLASS}
                    >
                      {key}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => pressKey("clear")}
                    disabled={pending || pin.length === 0}
                    className="h-14 cursor-pointer rounded-2xl border border-white/80 bg-white/45 text-[14px] font-semibold text-ios-secondary transition hover:bg-white/75 active:scale-[0.97] disabled:opacity-40"
                  >
                    Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => pressKey("0")}
                    disabled={pending}
                    className={cn(KEYPAD_CLASS, "cursor-pointer")}
                  >
                    0
                  </button>
                  <button
                    type="button"
                    aria-label="Hapus satu digit"
                    onClick={() => pressKey("back")}
                    disabled={pending || pin.length === 0}
                    className="h-14 cursor-pointer rounded-2xl border border-white/80 bg-white/45 text-[20px] font-semibold text-ios-secondary transition hover:bg-white/75 active:scale-[0.97] disabled:opacity-40"
                  >
                    ⌫
                  </button>
                </div>

                <Button
                  type="submit"
                  onClick={submit}
                  disabled={pending || pin.length < 4}
                  className="w-full"
                >
                  {pending ? (
                    <>
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                      Memeriksa PIN…
                    </>
                  ) : isSwitch ? (
                    `Masuk sebagai ${activeName}`
                  ) : (
                    "Buka layar"
                  )}
                </Button>
              </>
            )}

            <form action={logout} className="border-t border-black/5 pt-4">
              <button
                type="submit"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[14px] border border-white/85 bg-white/45 px-4 py-2.5 text-[13px] font-semibold text-ios-secondary transition hover:bg-white/80 hover:text-ios-label"
              >
                <LogOut className="h-4 w-4" />
                Keluar & masuk dengan kata sandi
              </button>
            </form>
          </section>

          <section className="ios-card space-y-3 bg-white/60 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Users className="h-[18px] w-[18px] text-ios-blue" />
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                Ganti kasir cepat
              </h2>
            </div>
            <p className="text-[13px] leading-relaxed text-ios-secondary">
              Pilih nama kasir, lalu masukkan PIN-nya. Sesi di tablet langsung
              berpindah ke akun tersebut.
            </p>

            {targets.length === 0 ? (
              <div className="rounded-2xl bg-ios-fill px-4 py-3.5 text-[13px] text-ios-secondary">
                Belum ada kasir lain yang mengatur PIN.
              </div>
            ) : (
              <div className="space-y-2">
                {targets.map((target) => {
                  const active = selectedId === target.id;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() =>
                        selectTarget(active ? null : target.id)
                      }
                      disabled={pending}
                      aria-pressed={active}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition active:scale-[0.99] disabled:opacity-50",
                        active
                          ? "border-ios-blue bg-ios-blue-soft shadow-[0_8px_18px_-14px_rgba(0,122,255,0.7)]"
                          : "border-white/80 bg-white/55 hover:bg-white/85",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold",
                          active
                            ? "bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-white"
                            : "bg-ios-fill-strong text-ios-label",
                        )}
                      >
                        {initialsOf(target.name)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[14px] font-semibold">
                          {target.name}
                        </span>
                        <span className="block text-[12px] text-ios-secondary">
                          {active
                            ? "Masukkan PIN kasir ini"
                            : "Ganti ke kasir ini"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
