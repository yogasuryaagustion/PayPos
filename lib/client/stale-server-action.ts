const LAST_RELOAD_KEY = "paypos:stale-action-reload-at";
const RELOAD_COOLDOWN_MS = 15_000;

const STALE_ACTION_MESSAGE =
  /Failed to find Server Action|Server Action .* was not found on the server|older or newer deployment|An unexpected response was received from the server/i;

/**
 * True when a Server Action call failed because the open tab is still using
 * an older build than the running server. Next.js throws
 * UnrecognizedActionError for action IDs that the server no longer knows.
 */
export function isStaleServerActionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;

  const name = "name" in error ? String(error.name ?? "") : "";
  if (name === "UnrecognizedActionError") return true;

  const message = "message" in error ? String(error.message ?? "") : "";
  return STALE_ACTION_MESSAGE.test(message);
}

/**
 * Reload the page once for a stale Server Action error. The session guard
 * stops a reload loop if the same error returns immediately after reload.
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
