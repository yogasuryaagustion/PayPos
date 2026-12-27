import "server-only";

import { cookies } from "next/headers";
import { TABLET_LOCK_COOKIE, TABLET_LOCK_VALUE } from "./lock-state";

const LOCK_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export async function setTabletLocked(locked: boolean) {
  const store = await cookies();
  if (!locked) {
    store.delete(TABLET_LOCK_COOKIE);
    return;
  }

  const secure = (process.env.NEXT_PUBLIC_SITE_URL ?? "").startsWith(
    "https://",
  );
  store.set(TABLET_LOCK_COOKIE, TABLET_LOCK_VALUE, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: LOCK_COOKIE_MAX_AGE,
  });
}

export async function clearTabletLock() {
  const store = await cookies();
  store.delete(TABLET_LOCK_COOKIE);
}
