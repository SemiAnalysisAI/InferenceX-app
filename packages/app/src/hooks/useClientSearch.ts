'use client';

import { useMemo, useSyncExternalStore } from 'react';

import {
  CLIENT_PATHNAME_CHANGE_EVENT,
  CLIENT_SEARCH_CHANGE_EVENT,
} from '@/lib/routing/client-navigation';
import { profitRouteParams, profitRouteSearch } from '@/lib/routing/profit-estimator-routes';

const subscribers = new Set<() => void>();
let listening = false;

function emitSearchChange(): void {
  for (const subscriber of subscribers) subscriber();
}

function startListening(): void {
  if (listening || typeof window === 'undefined') return;
  window.addEventListener('popstate', emitSearchChange);
  window.addEventListener(CLIENT_SEARCH_CHANGE_EVENT, emitSearchChange);
  window.addEventListener(CLIENT_PATHNAME_CHANGE_EVENT, emitSearchChange);
  listening = true;
}

function stopListening(): void {
  if (!listening || subscribers.size > 0 || typeof window === 'undefined') return;
  window.removeEventListener('popstate', emitSearchChange);
  window.removeEventListener(CLIENT_SEARCH_CHANGE_EVENT, emitSearchChange);
  window.removeEventListener(CLIENT_PATHNAME_CHANGE_EVENT, emitSearchChange);
  listening = false;
}

export function subscribeClientSearch(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  startListening();
  return () => {
    subscribers.delete(subscriber);
    stopListening();
  };
}

export function getClientSearchSnapshot(): string {
  return typeof window === 'undefined' ? '' : window.location.search;
}

function getClientRouteSearchSnapshot(): string {
  if (typeof window === 'undefined') return '';
  if (profitRouteParams(window.location.pathname) === null) return window.location.search;
  const search = profitRouteSearch(window.location.pathname, window.location.search).toString();
  return search ? `?${search}` : '';
}

export function getServerSearchSnapshot(): string {
  return '';
}

function getNewsLinkSnapshot(): string {
  const { search, hash } = window.location;
  // Both news locales use identical IDs. Look up the literal fragment without parsing it as CSS.
  return (
    search + (document.querySelector('#news-list')?.children.namedItem(hash.slice(1)) ? hash : '')
  );
}

export function useClientSearch(includeNewsEntry = false): string {
  return useSyncExternalStore(
    subscribeClientSearch,
    includeNewsEntry ? getNewsLinkSnapshot : getClientSearchSnapshot,
    getServerSearchSnapshot,
  );
}

export function useClientRouteSearch(): string {
  return useSyncExternalStore(
    subscribeClientSearch,
    getClientRouteSearchSnapshot,
    getServerSearchSnapshot,
  );
}

export function useClientSearchParams(): URLSearchParams {
  const search = useClientSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}
