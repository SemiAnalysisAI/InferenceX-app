'use client';

import { useLayoutEffect } from 'react';

/** How long after the page opened a view that loads late is still corrected for, in ms. */
const HOLD_MS = 10_000;
/** The reader has taken the page over: from then on it is theirs to scroll. */
const TAKEOVER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Keeps the section named in the address where it stands while the page settles. The views
 * above the section change height after the first paint (their charts are drawn, and Power
 * Throttling fetches its timelines and then grows), and the section is then left lower or
 * higher than it was: Safari has no scroll anchoring, and Chrome's did not hold this page in
 * the tests. Every time the page changes height, the page is scrolled by as much as the
 * section moved. The browser's own scroll anchoring is off for the page meanwhile, so the two
 * cannot both correct one change.
 *
 * The place to keep is read in a layout effect of the first component of the page, before any
 * view has drawn: it is where the browser's jump to the anchor left the section, or where the
 * reader has scrolled it to since. A section that the page cannot scroll up to its anchor is
 * held where it is. A scroll moves the place to keep by as much as the page scrolled, so the
 * reader is never pulled back; a wheel, a touch, a click or a key ends the hold.
 */
export function Trn3AnchorHold() {
  useLayoutEffect(() => {
    const id = window.location.hash.slice(1);
    const target = id ? document.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null;
    const page = target?.parentElement;
    if (!target || !page) return;
    const scrollers = [document.documentElement, document.body];
    const anchoring = scrollers.map((element) => element.style.overflowAnchor);
    for (const element of scrollers) element.style.overflowAnchor = 'none';
    const top = () => target.getBoundingClientRect().top;
    let held = top();
    let lastY = window.scrollY;
    // Observing reports the page once at the start, after the views have drawn.
    const observer = new ResizeObserver(() => {
      const shift = top() - held;
      if (Math.abs(shift) < 0.5) return;
      window.scrollBy({ top: shift, behavior: 'instant' });
      // The page may not scroll that far. What it did scroll is this component's own.
      lastY = window.scrollY;
    });
    observer.observe(page);
    // Any other scroll moves the section by exactly as much as the page scrolled. Reading the
    // distance, not the section's place, leaves a change of height that came with the scroll
    // for the observer to correct.
    const onScroll = () => {
      held -= window.scrollY - lastY;
      lastY = window.scrollY;
    };
    const release = () => {
      for (const [index, element] of scrollers.entries())
        element.style.overflowAnchor = anchoring[index];
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      for (const name of TAKEOVER_EVENTS) window.removeEventListener(name, release, true);
    };
    const timer = window.setTimeout(release, HOLD_MS);
    window.addEventListener('scroll', onScroll, { passive: true });
    for (const name of TAKEOVER_EVENTS)
      window.addEventListener(name, release, { capture: true, passive: true });
    return release;
  }, []);
  return null;
}
