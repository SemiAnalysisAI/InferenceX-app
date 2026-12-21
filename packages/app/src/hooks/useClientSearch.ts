'use client';

import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';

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

// Next writes the URL of a router navigation during commit, after its consumers rendered, and
// dispatches no event. Recheck after each commit so every subscriber catches up.
function useCommittedSearch(getSnapshot: () => string): string {
  const search = useSyncExternalStore(subscribeClientSearch, getSnapshot, getServerSearchSnapshot);
  useLayoutEffect(() => {
    if (getSnapshot() !== search) emitSearchChange();
  });
  return search;
}

export function useClientSearch(includeNewsEntry = false): string {
  return useCommittedSearch(includeNewsEntry ? getNewsLinkSnapshot : getClientSearchSnapshot);
}

export function useClientRouteSearch(): string {
  return useCommittedSearch(getClientRouteSearchSnapshot);
}

export function useClientSearchParams(): URLSearchParams {
  const search = useClientSearch();
  return useMemo(() => new URLSearchParams(search), [search]);
}
