/** How often the list of open rooms refreshes while somebody is looking at it. */
export const LOOK_MS = 6_000;
/** And once the page has been left alone, on screen but untouched. */
export const IDLE_LOOK_MS = 60_000;
/** How long without a touch, key or scroll counts as left alone. */
export const IDLE_AFTER_MS = 2 * 60_000;

/** How long to wait before looking again; null means not until the page is back on screen. */
export function nextLook(hidden: boolean, sinceTouchedMs: number): number | null {
  if (hidden) return null;
  return sinceTouchedMs < IDLE_AFTER_MS ? LOOK_MS : IDLE_LOOK_MS;
}
