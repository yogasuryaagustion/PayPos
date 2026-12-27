export const TABLET_LOCK_COOKIE = "paypos_tablet_lock";
export const TABLET_LOCK_VALUE = "1";

export function isTabletLocked(value: string | undefined) {
  return value === TABLET_LOCK_VALUE;
}
