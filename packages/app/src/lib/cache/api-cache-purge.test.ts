import { afterEach, describe, expect, it, vi, mock } from 'bun:test';

import {
  incrementalCache,
  inPageRender,
  inRouteHandler,
  nextMillisecond,
  revalidateTag,
} from '@/test/next-data-cache';

// These tests drive the real unstable_cache through purges, so only the revalidation flush and
// the stores behind the cache are replaced.
const actualNextCache = { ...(await import('next/cache')) };
mock.module('next/cache', () => ({ ...actualNextCache, revalidateTag }));
const actualNextServer = { ...(await import('next/server')) };
mock.module('next/server', () => ({ ...actualNextServer, after: vi.fn() }));
mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));

const blobs = new Map<string, string>();
const blobBytes = new Map<string, Uint8Array>();
const blob = { enabled: false };
const actualBlobCache = { ...(await import('./blob-cache')) };
mock.module('./blob-cache', () => ({
  ...actualBlobCache,
  blobEnabled: () => blob.enabled,
  blobGet: (key: string) => Promise.resolve(blobs.get(key) ?? null),
  blobSet: (key: string, json: string) => {
    blobs.set(key, json);
    return Promise.resolve();
  },
  blobGetBytes: (key: string) => Promise.resolve(blobBytes.get(key) ?? null),
  blobSetBytes: (key: string, bytes: Uint8Array) => {
    blobBytes.set(key, bytes);
    return Promise.resolve();
  },
  blobPurge: () => Promise.resolve(0),
}));

const presenceRead = { current: (): Promise<number> => Promise.resolve(0) };
mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  readEachDb: async <T>(read: (sql: unknown) => Promise<T>) => [await read({})],
}));
mock.module('@semianalysisai/inferencex-db/queries/benchmark-presence', () => ({
  getBenchmarkPresence: async () => ({ trace: [await presenceRead.current()], log: [] }),
  mergeBenchmarkPresence: <T>(parts: T[]) => parts[0],
}));

// Imported after mock.module so the modules bind the mocks.
const { cachedDerivedData, cachedJsonResponse, cachedQuery, purgeAll } =
  await import('./api-cache');
const { cachedReadRoute } = await import('../api/cached-read-route');
const { getCachedBenchmarkPresence } = await import('../benchmarks/benchmark-presence.server');

/**
 * A database whose first read holds until the test lets it finish, so an ingest can commit and
 * purge the cache while that read is still in flight.
 */
function ingestDuringFirstRead() {
  const db = { epoch: 0 };
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let reads = 0;
  return {
    async read(): Promise<number> {
      reads += 1;
      const epoch = db.epoch;
      if (reads === 1) {
        started.resolve();
        await release.promise;
      }
      return epoch;
    },
    async commitAndPurgeWhile(first: Promise<unknown>): Promise<void> {
      await started.promise;
      nextMillisecond();
      db.epoch = 1;
      await purgeAll();
      nextMillisecond();
      release.resolve();
      await first;
      nextMillisecond();
    },
  };
}

describe('a read in flight across an ingest purge', () => {
  it('is not served as fresh by the next cachedQuery read', async () => {
    const ingest = ingestDuringFirstRead();
    const readEpoch = cachedQuery(async () => ({ epoch: await ingest.read() }), 'purge-race');

    const first = inRouteHandler(() => readEpoch());
    await ingest.commitAndPurgeWhile(first);

    await expect(inRouteHandler(() => readEpoch())).resolves.toEqual({ epoch: 1 });
  });

  it('is not served by a cached read route after the purge', async () => {
    const ingest = ingestDuringFirstRead();
    const GET = cachedReadRoute({
      cacheKey: 'purge-race-route',
      fetch: async () => ({ epoch: await ingest.read() }),
      logLabel: 'purge race',
    });
    const url = 'https://inferencex.test/api/v1/availability';

    const first = inRouteHandler(() => GET(new Request(url)));
    await ingest.commitAndPurgeWhile(first);

    const response = await inRouteHandler(() => GET(new Request(url)));
    expect(await response.json()).toEqual({ epoch: 1 });
  });

  it('is not served as benchmark presence after the purge', async () => {
    const ingest = ingestDuringFirstRead();
    presenceRead.current = () => ingest.read();

    const first = inRouteHandler(() => getCachedBenchmarkPresence());
    await ingest.commitAndPurgeWhile(first);

    await expect(inRouteHandler(() => getCachedBenchmarkPresence())).resolves.toEqual({
      trace: [1],
      log: [],
    });
  });
});

afterEach(() => {
  blob.enabled = false;
  blobs.clear();
  blobBytes.clear();
});

describe('a page render across an ingest purge', () => {
  it('does not keep a read that was in flight for the next render', async () => {
    const ingest = ingestDuringFirstRead();
    const readEpoch = cachedQuery(async () => ({ epoch: await ingest.read() }), 'purge-race-page');

    const first = inPageRender(() => readEpoch());
    await ingest.commitAndPurgeWhile(first);

    await expect(inPageRender(() => readEpoch())).resolves.toEqual({ epoch: 1 });
  });
});

describe('pages rendered at the same time', () => {
  it('are each tagged for the next purge', async () => {
    blob.enabled = true;
    const rows = cachedQuery((slug: string) => Promise.resolve([{ slug }]), 'parallel-pages', {
      blobOnly: true,
    });
    const pages: string[][] = [[], []];

    await Promise.all(pages.map((tags, i) => inPageRender(() => rows(`page-${i}`), tags)));

    expect(pages).toEqual([['db-page'], ['db-page']]);
  });

  it('read one generation each, however many reads they start together', async () => {
    blob.enabled = true;
    const rows = cachedQuery((slug: string) => Promise.resolve([{ slug }]), 'one-page', {
      blobOnly: true,
    });
    nextMillisecond();
    await purgeAll();
    nextMillisecond();

    await inPageRender(() => Promise.all([rows('a'), rows('b')]));

    expect(new Set([...blobs.keys()].map((key) => key.split('/')[1])).size).toBe(1);
  });
});

describe('a stored Blob response across an ingest purge', () => {
  it('is not served after the purge when its load was in flight', async () => {
    blob.enabled = true;
    const ingest = ingestDuringFirstRead();
    const respond = cachedJsonResponse(
      async () => ({ epoch: await ingest.read() }),
      'purge-race-response',
      { compression: 'cdn' },
    );
    const url = 'https://inferencex.test/api/v1/benchmarks?model=dsr1';

    const first = inRouteHandler(() => respond(new Request(url)));
    await ingest.commitAndPurgeWhile(first);

    const response = await inRouteHandler(() => respond(new Request(url)));
    expect(await response.json()).toEqual({ epoch: 1 });
  });
});

describe('the generation after a purge', () => {
  it('is shared by parallel first reads, so both stay cached for the next request', async () => {
    const summary = vi.fn(() => Promise.resolve({ runs: 12 }));
    const volume = vi.fn(() => Promise.resolve({ rows: 3400 }));
    const readSummary = cachedQuery(summary, 'parallel-summary');
    const readVolume = cachedQuery(volume, 'parallel-volume');
    nextMillisecond();
    await purgeAll();
    nextMillisecond();

    await inRouteHandler(() => Promise.all([readSummary(), readVolume()]));
    nextMillisecond();
    await inRouteHandler(() => Promise.all([readSummary(), readVolume()]));

    expect(summary).toHaveBeenCalledTimes(1);
    expect(volume).toHaveBeenCalledTimes(1);
  });

  it('is looked up once per request however many cached reads it makes', async () => {
    const reads = ['availability', 'reliability', 'evaluations'].map((key) =>
      cachedQuery(() => Promise.resolve(key), `one-lookup-${key}`),
    );
    await inRouteHandler(() => reads[0]!());
    const get = vi.spyOn(incrementalCache, 'get');

    await inRouteHandler(async () => {
      for (const read of reads) await read();
    });

    const generationLookups = get.mock.calls.filter(([, ctx]) =>
      String((ctx as { fetchUrl?: string }).fetchUrl).includes('mintGeneration'),
    );
    get.mockRestore();
    expect(generationLookups).toHaveLength(1);
  });
});

describe('Blob reads inside a derived build', () => {
  it('share the caller generation, so repeated and later reads hit Blob', async () => {
    blob.enabled = true;
    const dbRead = vi.fn((model: string) => Promise.resolve([{ model }]));
    const rows = cachedQuery(dbRead, 'nested-rows', { blobOnly: true });
    const build = cachedDerivedData(async () => {
      const current = await rows('dsr1');
      const baseline = await rows('dsr1');
      return { current, baseline };
    }, 'nested-build');

    await inRouteHandler(() => build());
    await inRouteHandler(() => rows('dsr1'));

    expect(dbRead).toHaveBeenCalledTimes(1);
    expect(new Set([...blobs.keys()].map((key) => key.split('/')[1])).size).toBe(1);
  });
});
