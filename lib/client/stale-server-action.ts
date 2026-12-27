import { unstable_isUnrecognizedActionError } from "next/navigation";

const LAST_RELOAD_KEY = "paypos:stale-action-reload-at";
const RELOAD_COOLDOWN_MS = 15_000;

/**
 * True only when Next.js rejected a Server Action because the server does not
 * recognize its action ID, which happens when a tab still uses an old build.
 */
export function isStaleServerActionError(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error);
}

/**
 * Reload once for a stale Server Action error. The cooldown stops a reload
 * loop if the same error returns immediately after reloading.
 */
export function reloadForStaleServerAction(error: unknown): boolean {
  if (typeof window === "undefined" || !isStaleServerActionError(error)) {
    return false;
  }

  try {
    const lastReload = Number(window.sessionStorage.getItem(LAST_RELOAD_KEY) ?? 0);
    if (Number.isFinite(lastReload) && Date.now() - lastReload < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(LAST_RELOAD_KEY, String(Date.now()));
  } catch {
    // sessionStorage can be blocked; reload once without a loop guard.
  }

  window.location.reload();
  return true;
}
