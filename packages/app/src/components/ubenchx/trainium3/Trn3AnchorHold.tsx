'use client';

import { useEffect } from 'react';

/** How long after the page opened a view that loads late is still corrected for, in ms. */
const HOLD_MS = 10_000;
/**
 * How far from its anchored place the section may stand when the page becomes interactive and
 * still count as anchored, in pixels. Further away, the reader has already scrolled elsewhere.
 */
const NEAR_PX = 200;
/** The reader has taken the page over: from then on it is theirs to scroll. */
const TAKEOVER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Keeps the section named in the address at its anchored place while the page settles. The
 * views above it change height after the first paint (Power Throttling fetches its timelines
 * and then grows), and a browser without scroll anchoring leaves the section lower or higher
 * than the anchor put it. Every time the page changes height the section is scrolled back to
 * its anchor, until the reader scrolls, clicks or presses a key, or the hold runs out.
 */
export function Trn3AnchorHold() {
  useEffect(() => {
    const id = window.location.hash.slice(1);
    const target = id ? document.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null;
    const page = target?.parentElement;
    if (!target || !page) return;
    const top = () => target.getBoundingClientRect().top;
    const margin = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    if (Math.abs(top() - margin) > NEAR_PX) return;

    /** Where the last alignment left the section, and whether its scroll event is still due. */
    let anchored = top();
    let own = false;
    const align = () => {
      const before = window.scrollY;
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
      if (window.scrollY !== before) own = true;
      anchored = top();
    };
    // Observing reports the page once at the start: that aligns what moved before this ran.
    const observer = new ResizeObserver(align);
    observer.observe(page);

    const release = () => {
      observer.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      for (const name of TAKEOVER_EVENTS) window.removeEventListener(name, release, true);
    };
    // A scroll that is not this one's own and leaves the section elsewhere is the reader's,
    // for example a drag of the scrollbar, which raises no pointer event on the page.
    function onScroll() {
      if (own) own = false;
      else if (Math.abs(top() - anchored) > 2) release();
    }
    const timer = window.setTimeout(release, HOLD_MS);
    window.addEventListener('scroll', onScroll, { passive: true });
    for (const name of TAKEOVER_EVENTS)
      window.addEventListener(name, release, { capture: true, passive: true });
    return release;
  }, []);
  return null;
}
