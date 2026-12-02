/**
 * Clearance (px from the viewport bottom to the top edge) of page toasts pinned at the bottom-right,
 * so the engine conflict popup can sit above them instead of overlapping them.
 */
const clearances = new Map<symbol, number>();
let clearance = 0;
const listeners = new Set<() => void>();

function sync(): void {
  const next = Math.max(0, ...clearances.values());
  if (next === clearance) return;
  clearance = next;
  for (const listener of listeners) listener();
}

export function setBottomRightToastClearance(key: symbol, value: number | null): void {
  if (value === null || value <= 0) clearances.delete(key);
  else clearances.set(key, Math.round(value));
  sync();
}

export function getBottomRightToastClearance(): number {
  return clearance;
}

export function subscribeBottomRightToastClearance(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const BOTTOM_RIGHT_TOAST_GAP_PX = 12;

/** Bottom offset for a toast that stacks above the page toast; `undefined` keeps its own CSS. */
export function stackedToastBottom(value: number): string | undefined {
  return value > 0 ? `${value + BOTTOM_RIGHT_TOAST_GAP_PX}px` : undefined;
}

/** Publish an element's clearance while `active`, following resizes and viewport changes. */
export function trackBottomRightToast(el: HTMLElement): () => void {
  const key = Symbol('bottom-right-toast');
  const publish = () =>
    setBottomRightToastClearance(key, window.innerHeight - el.getBoundingClientRect().top);
  publish();
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
  observer?.observe(el);
  window.addEventListener('resize', publish);
  // Slide-in animations move the toast with a transform, which a ResizeObserver does not report.
  el.addEventListener('transitionend', publish);
  return () => {
    el.removeEventListener('transitionend', publish);
    observer?.disconnect();
    window.removeEventListener('resize', publish);
    setBottomRightToastClearance(key, null);
  };
}
