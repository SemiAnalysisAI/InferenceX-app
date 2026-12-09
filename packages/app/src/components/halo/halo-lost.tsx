'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

import { useLocale } from '@/lib/i18n/use-locale';

const COPY = {
  en: {
    tag: 'INSTALLATION 404',
    line: 'Ring survey: no structure at these coordinates.',
    sub: 'Map room shows nothing here. Fall back to the last waypoint.',
  },
  zh: {
    tag: '设施 404',
    line: '光环勘测：此坐标没有任何结构。',
    sub: '地图室在这里一片空白。请退回上一个导航点。',
  },
} as const;

/** The stock not-found page's box: the heading right under its '404' eyebrow, in any language. */
function findLost(): HTMLElement | null {
  for (const h of document.querySelectorAll('main h1, h1')) {
    const mark = h.previousElementSibling;
    if (mark?.tagName === 'P' && mark.textContent?.trim() === '404') return h.parentElement;
  }
  return null;
}

// Themes the stock not-found page in place; decoration only, never exported or clickable.
export function HaloLost() {
  const pathname = usePathname();
  const zh = useLocale() === 'zh';
  useEffect(() => {
    const t = COPY[zh ? 'zh' : 'en'];
    let done = false;
    const mount = () => {
      const box = findLost();
      if (!box || done) return Boolean(box);
      done = true;
      if (box.querySelector(':scope > .halo-lost')) return true;
      box.dataset.haloLost = 'true';
      const card = document.createElement('div');
      card.className = 'halo-lost no-export';
      card.setAttribute('aria-hidden', 'true');
      const tag = document.createElement('b');
      tag.textContent = t.tag;
      const line = document.createElement('span');
      line.textContent = t.line;
      const sub = document.createElement('small');
      sub.textContent = t.sub;
      card.append(tag, line, sub);
      // Phones keep the stock heading and home link first under the console; the card follows them.
      if (window.matchMedia('(max-width: 1023px)').matches) box.append(card);
      else box.prepend(card);
      return true;
    };
    // Cleanup runs whether the card mounted now or later, so a theme or locale change removes it.
    const watch = new MutationObserver(() => {
      if (mount()) watch.disconnect();
    });
    let stop = 0;
    if (!mount()) {
      watch.observe(document.body, { childList: true, subtree: true });
      stop = window.setTimeout(() => watch.disconnect(), 4000);
    }
    return () => {
      watch.disconnect();
      window.clearTimeout(stop);
      for (const n of document.querySelectorAll('.halo-lost')) n.remove();
      for (const n of document.querySelectorAll<HTMLElement>('[data-halo-lost]'))
        delete n.dataset.haloLost;
    };
  }, [pathname, zh]);
  return null;
}
