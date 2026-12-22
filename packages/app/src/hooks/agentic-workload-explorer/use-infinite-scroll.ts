'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_RETRY_DELAY_MS = 30_000;

interface UseInfiniteScrollOptions {
  hasMore: boolean;
  loading: boolean;
  /** How many pages in a row failed to load. */
  failures?: number;
  onLoadMore: () => void;
  rootMargin?: string;
}

export function useInfiniteScroll({
  hasMore,
  loading,
  failures = 0,
  onLoadMore,
  rootMargin = '200px',
}: UseInfiniteScrollOptions) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!hasMore || loading) return;
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) onLoadMoreRef.current();
      },
      { rootMargin },
    );
    if (failures === 0) {
      observer.observe(el);
      return () => observer.disconnect();
    }
    // The end of the list is usually still in view, so observing at once would retry in a loop.
    const retry = setTimeout(
      () => observer.observe(el),
      Math.min(1000 * 2 ** failures, MAX_RETRY_DELAY_MS),
    );
    return () => {
      clearTimeout(retry);
      observer.disconnect();
    };
  }, [hasMore, loading, failures, rootMargin]);

  return sentinelRef;
}

interface UseInfiniteListOptions<T> {
  queryKey: string;
  fetchMore: (loaded: number) => Promise<{ items: T[]; hasMore: boolean }>;
  getKey?: (item: T) => string;
  rootMargin?: string;
}

interface UseInfiniteListResult<T> {
  items: T[];
  reset: (items: T[], hasMore: boolean) => void;
  loadingMore: boolean;
  hasMore: boolean;
  sentinelRef: React.RefObject<HTMLDivElement | null>;
}

export function useInfiniteList<T>({
  queryKey,
  fetchMore,
  getKey,
  rootMargin,
}: UseInfiniteListOptions<T>): UseInfiniteListResult<T> {
  const [items, setItems] = useState<T[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failures, setFailures] = useState(0);

  const fetchMoreRef = useRef(fetchMore);
  fetchMoreRef.current = fetchMore;
  const getKeyRef = useRef(getKey);
  getKeyRef.current = getKey;
  const apiOffsetRef = useRef(0);
  const generationRef = useRef(0);
  const [loadedKey, setLoadedKey] = useState(queryKey);
  if (loadedKey !== queryKey) {
    setLoadedKey(queryKey);
    setHasMore(false);
    generationRef.current++;
  }

  const loadMore = useCallback(async () => {
    const generation = generationRef.current;
    setLoadingMore(true);
    try {
      const { items: newItems, hasMore: more } = await fetchMoreRef.current(apiOffsetRef.current);
      if (generation !== generationRef.current) return;
      setFailures(0);
      setHasMore(more);
      apiOffsetRef.current += newItems.length;
      if (newItems.length > 0) {
        setItems((prev) => {
          if (getKeyRef.current) {
            const existing = new Set(prev.map(getKeyRef.current));
            const deduped = newItems.filter((item) => !existing.has(getKeyRef.current!(item)));
            return [...prev, ...deduped];
          }
          return [...prev, ...newItems];
        });
      }
    } catch (error) {
      console.error('Failed to load more:', error);
      if (generation === generationRef.current) setFailures((count) => count + 1);
    } finally {
      setLoadingMore(false);
    }
  }, []);

  const sentinelRef = useInfiniteScroll({
    hasMore,
    loading: loadingMore,
    failures,
    onLoadMore: loadMore,
    rootMargin,
  });

  const reset = useCallback((newItems: T[], newHasMore: boolean) => {
    setItems(newItems);
    setHasMore(newHasMore);
    setFailures(0);
    apiOffsetRef.current = newItems.length;
  }, []);

  return { items, reset, loadingMore, hasMore, sentinelRef };
}

interface UseLazyVisibleOptions {
  enabled: boolean;
  onVisible: () => void;
  rootMargin?: string;
  resetKey?: string;
}

export function useLazyVisible<T extends Element = HTMLDivElement>({
  enabled,
  onVisible,
  rootMargin = '100px',
  resetKey,
}: UseLazyVisibleOptions): React.RefObject<T | null> {
  const ref = useRef<T>(null);
  const firedRef = useRef(false);
  const firedForKeyRef = useRef(resetKey);
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;

  useEffect(() => {
    if (!Object.is(firedForKeyRef.current, resetKey)) {
      firedForKeyRef.current = resetKey;
      firedRef.current = false;
    }
    if (!enabled || firedRef.current) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !firedRef.current) {
          firedRef.current = true;
          onVisibleRef.current();
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, rootMargin, resetKey]);

  return ref;
}
