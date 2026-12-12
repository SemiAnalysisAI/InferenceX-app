export const KONAMI = '↑↑↓↓←→←→ba';
export const ARROWS: Record<string, string> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};
/** Keys of the code typed before the first one the page may lose its scroll to (↑↑↓↓). */
const FREE_KEYS = 4;

/**
 * Whether an arrow key should be kept from scrolling the page. Only a key that carries the code on
 * past ↑↑↓↓ is, so a reader who scrolls up twice and then down (or any other arrow run) still scrolls.
 */
export function consumesArrow(sequence: string, key: string): boolean {
  const arrow = ARROWS[key];
  if (!arrow) return false;
  const typed = sequence + arrow;
  for (let n = Math.min(typed.length, KONAMI.length); n > FREE_KEYS; n--)
    if (typed.endsWith(KONAMI.slice(0, n))) return true;
  return false;
}
