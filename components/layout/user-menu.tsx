"use client";

import Link from "next/link";
import { KeyRound, LogOut } from "lucide-react";
import { logout } from "@/app/actions/auth";

export function UserMenu({
  name,
  email,
}: {
  name: string;
  email: string;
  roles: string[];
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 1)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="flex items-center gap-3">
      <div className="hidden text-right sm:block">
        <p className="text-[14px] leading-tight font-semibold">{name}</p>
        {email ? (
          <p className="mt-0.5 text-[12px] leading-tight text-ios-secondary">
            {email}
          </p>
        ) : null}
      </div>
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-b from-[#2f9bff] to-[#0071eb] text-[14px] font-semibold text-white shadow-[0_6px_16px_-6px_rgba(0,122,255,0.8)]">
        {initials || "U"}
      </div>
      <Link
        href="/ganti-sandi"
        className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-white/80 bg-white/55 text-ios-label shadow-[0_6px_16px_-10px_rgba(60,80,150,0.4)] transition hover:bg-white/80"
        aria-label="Ganti kata sandi"
        title="Ganti kata sandi"
      >
        <KeyRound className="h-[18px] w-[18px]" />
      </Link>
      <form action={logout}>
        <button
          type="submit"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-[14px] border border-white/80 bg-white/55 text-ios-label shadow-[0_6px_16px_-10px_rgba(60,80,150,0.4)] transition hover:bg-red-50 hover:text-ios-red"
          aria-label="Keluar"
          title="Keluar"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </form>
    </div>
  );
}
