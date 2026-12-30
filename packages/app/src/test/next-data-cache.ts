import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll } from 'bun:test';
import { workAsyncStorage } from 'next/dist/server/app-render/work-async-storage.external';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external';
import { IncrementalCache } from 'next/dist/server/lib/incremental-cache';
import { nodeFs } from 'next/dist/server/lib/node-fs-methods';

// Next's real data cache, held in memory only, so tests can drive the real unstable_cache through
// purges. Nothing is flushed to disk.
const previewProps = {
  previewModeId: 'test',
  previewModeSigningKey: 'test',
  previewModeEncryptionKey: 'test',
};
const serverDistDir = mkdtempSync(path.join(tmpdir(), 'next-data-cache-'));

// Next stamps cache entries and tag expiries with whole milliseconds of
// `performance.timeOrigin + performance.now()`, and an entry written in the same
// millisecond as a purge survives it. The clock is frozen here, so a test orders a
// write and a purge only by calling `nextMillisecond()` between them.
const realPerformanceNow = performance.now.bind(performance);
const frozenClock = { now: Math.floor(realPerformanceNow()) };
Object.defineProperty(performance, 'now', { configurable: true, value: () => frozenClock.now });

afterAll(() => {
  Object.defineProperty(performance, 'now', { configurable: true, value: realPerformanceNow });
  rmSync(serverDistDir, { recursive: true, force: true });
});
export const incrementalCache = new IncrementalCache({
  fs: nodeFs,
  dev: false,
  flushToDisk: false,
  minimalMode: false,
  serverDistDir,
  requestHeaders: {},
  maxMemoryCacheSize: 50 * 1024 * 1024,
  previewProps,
  prerenderManifest: {
    version: 4,
    routes: {},
    dynamicRoutes: {},
    notFoundRoutes: [],
    preview: previewProps,
  },
  fetchCacheKeyPrefix: '',
} as unknown as ConstructorParameters<typeof IncrementalCache>[0]);
// unstable_cache falls back to this global outside a request.
Object.assign(globalThis, { __incrementalCache: incrementalCache });

/**
 * Stand-in for `revalidateTag` from `next/cache`. The real one queues the tag on the request and
 * the end of the request applies it with these durations ('max' is a year of staleness).
 */
export function revalidateTag(tag: string, profile: 'max' | { expire: number }): void {
  void incrementalCache.revalidateTag([tag], profile === 'max' ? { expire: 31_536_000 } : profile);
}

async function inRequest<T>(route: string, work: () => Promise<T>): Promise<T> {
  const workStore = {
    incrementalCache,
    route,
    page: `${route}/page`,
    isDraftMode: false,
    fetchCache: undefined,
    nextFetchId: 1,
    pendingRevalidates: {} as Record<string, Promise<unknown>>,
  };
  const result = await workAsyncStorage.run(workStore as never, work);
  await Promise.all(Object.values(workStore.pendingRevalidates));
  return result;
}

/**
 * Run `work` as an App Router route handler would, then wait for the cache writes it left
 * pending, as Next does before the request ends.
 */
export function inRouteHandler<T>(work: () => Promise<T>): Promise<T> {
  return inRequest('/api/v1/test', work);
}

/**
 * Run `work` as an ISR page regeneration renders, in Next's legacy prerender work unit. Next adds
 * the tags it would store with the HTML to `tags`.
 */
export function inPageRender<T>(work: () => Promise<T>, tags: string[] = []): Promise<T> {
  const store = {
    type: 'prerender-legacy',
    phase: 'render',
    rootParams: {},
    implicitTags: { tags: [], expirationsByCacheKind: new Map() },
    revalidate: 31_536_000,
    expire: 31_536_000,
    stale: 31_536_000,
    tags,
  };
  return inRequest('/compare/[slug]', () => workUnitAsyncStorage.run(store as never, work));
}

/** Advance Next's cache clock one millisecond, so the next write or purge is ordered after the last. */
export function nextMillisecond(): void {
  frozenClock.now += 1;
}
