import { RECAP_MODAL_END } from '@/lib/nudges/recap-modal';

const HOUR = 3_600_000;
const NEWS_KEY = 'inferencex-landing-news-modal-dismissed';

/**
 * Moves the page's `Date.now()` to one side of the recap's end, so a spec gets the same dialog
 * whatever day it runs. Call it in a hook; it lasts for the current test.
 */
export function setRecapWindow(state: 'open' | 'over'): void {
  const end = Date.parse(RECAP_MODAL_END);
  const offset =
    state === 'open' ? Math.min(0, end - HOUR - Date.now()) : Math.max(0, end + HOUR - Date.now());
  cy.on('window:before:load', (win) => {
    const now = win.Date.now.bind(win.Date);
    win.Date.now = () => now() + offset;
    // The support file has just stamped the news dismissal with the unshifted time.
    if (win.localStorage.getItem(NEWS_KEY)) {
      win.localStorage.setItem(NEWS_KEY, String(win.Date.now()));
    }
  });
}
