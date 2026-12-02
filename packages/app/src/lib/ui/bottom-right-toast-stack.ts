/**
 * Height of the page nudge pinned at the viewport's bottom-right, so other bottom-right toasts can
 * sit above it instead of overlapping it.
 */
let nudgeHeight = 0;
const listeners = new Set<() => void>();

export function setBottomRightNudgeHeight(height: number): void {
  const next = Math.max(0, Math.round(height));
  if (next === nudgeHeight) return;
  nudgeHeight = next;
  for (const listener of listeners) listener();
}

export function getBottomRightNudgeHeight(): number {
  return nudgeHeight;
}

export function subscribeBottomRightNudgeHeight(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const BOTTOM_RIGHT_TOAST_GAP_PX = 12;

/** Bottom offset for a toast that stacks above the nudge; `undefined` keeps its own CSS. */
export function stackedToastBottom(height: number): string | undefined {
  return height > 0 ? `calc(1rem + ${height + BOTTOM_RIGHT_TOAST_GAP_PX}px)` : undefined;
}
