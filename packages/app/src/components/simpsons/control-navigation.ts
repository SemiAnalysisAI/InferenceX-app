// Stock controls use the browser's native sequential navigation. The inline
// studio controls are a separate sequence reached at the end of the document.
// Focus always lands on the real painted control, including when tabbing back.
const owner = [
  '.simpsons-shell',
  '.simpsons-chart-mount',
  '.sp-chart-transcript',
  '.sp-desk-slot',
  '.simpsons-signoff',
  '.sp-header-audio-controls',
].join(',');
const focusable = 'a[href],button,select,input,textarea,summary,[tabindex]';
const owned = `:is(${owner}) :is(${focusable}),:is(${owner}):is(${focusable})`;
const isolated = '[role="dialog"],dialog,[role="menu"],[inert]';
const restore = (el: HTMLElement, index: string | null) => {
  if (index === null) el.removeAttribute('tabindex');
  else el.setAttribute('tabindex', index);
};

export function deferStudioControls() {
  const tail = document.createElement('span');
  tail.className = 'sp-keyboard-tail no-export';
  tail.tabIndex = 0;
  const originals = new Map<HTMLElement, string | null>();
  let reverse = false;
  let leaving = false;
  const register = (el: HTMLElement) => {
    if (el.closest(isolated) || el.tabIndex < 0) return;
    originals.set(el, el.getAttribute('tabindex'));
    el.tabIndex = -1;
  };
  const scan = (root: HTMLElement) => {
    if (root.matches(owned)) register(root);
    for (const el of root.querySelectorAll<HTMLElement>(owned)) register(el);
  };
  const sequence = () =>
    [...document.querySelectorAll<HTMLElement>(owned)].filter(
      (el) =>
        originals.has(el) &&
        !el.matches(':disabled') &&
        !el.closest(isolated) &&
        el.checkVisibility({ visibilityProperty: true }) &&
        el.getClientRects().length > 0,
    );
  const enter = () => {
    if (leaving) return;
    const list = sequence();
    (reverse ? list.at(-1) : list[0])?.focus();
  };
  const navigate = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    reverse = e.shiftKey;
    const current = document.activeElement;
    if (!(current instanceof HTMLElement) || !originals.has(current) || current.closest(isolated))
      return;
    const list = sequence();
    const next = list[list.indexOf(current) + (reverse ? -1 : 1)];
    if (next) {
      e.preventDefault();
      next.focus();
    } else {
      // Let the native Tab action cross the document boundary (or return
      // from the first studio control to the last stock one on Shift+Tab).
      leaving = true;
      tail.focus({ preventScroll: true });
      leaving = false;
    }
  };
  scan(document.body);
  document.body.append(tail);
  const observer = new MutationObserver((records) => {
    let removed = false;
    for (const record of records) {
      if (record.removedNodes.length > 0) removed = true;
      for (const n of record.addedNodes) {
        if (!(n instanceof HTMLElement) || n === tail) continue;
        // Stock pin panels are not keyboard owners. Avoid running compound
        // selectors over every stock table cell at the instant a pin opens.
        if (n.closest(owner)) scan(n);
        else for (const root of n.querySelectorAll<HTMLElement>(owner)) scan(root);
      }
    }
    if (removed)
      for (const [el, index] of originals)
        if (!el.isConnected || !el.closest(owner) || el.closest(isolated)) {
          restore(el, index);
          originals.delete(el);
        }
    if (tail.nextElementSibling) document.body.append(tail);
  });
  observer.observe(document.body, { subtree: true, childList: true });
  tail.addEventListener('focus', enter);
  document.addEventListener('keydown', navigate);
  return () => {
    observer.disconnect();
    document.removeEventListener('keydown', navigate);
    tail.removeEventListener('focus', enter);
    tail.remove();
    for (const [el, index] of originals) restore(el, index);
  };
}
