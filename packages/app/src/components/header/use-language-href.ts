import { useSyncExternalStore } from 'react';

import {
  getClientSearchSnapshot,
  getServerSearchSnapshot,
  subscribeClientSearch,
} from '@/hooks/useClientSearch';
import { switchLocalePath } from '@/lib/i18n/i18n';

function subscribeNewsLocation(onChange: () => void) {
  const unsubscribe = subscribeClientSearch(onChange);
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    unsubscribe();
  };
}

function getNewsLocationSnapshot() {
  const { search, hash } = window.location;
  // Both locales render the same entry IDs. Ignore unrelated or missing targets.
  if (!/^#[\w.-]+$/.test(hash)) return search;
  const entry = document.querySelector(`#news-list > li[id="${hash.slice(1)}"]`);
  return entry ? search + hash : search;
}

export function useLanguageHref(pathname: string) {
  const news = pathname === '/news' || pathname === '/zh/news';
  const suffix = useSyncExternalStore(
    news ? subscribeNewsLocation : subscribeClientSearch,
    news ? getNewsLocationSnapshot : getClientSearchSnapshot,
    getServerSearchSnapshot,
  );
  return switchLocalePath(pathname) + suffix;
}
