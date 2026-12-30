import { afterEach, describe, expect, it, vi, mock } from 'bun:test';

import { inRouteHandler, nextMillisecond, revalidateTag } from '@/test/next-data-cache';

// The overview cube is built through the real cache layers (unstable_cache, the Blob row cache
// and the benchmark loaders). Only the database, Blob storage and the cube math are replaced.
const actualNextCache = { ...(await import('next/cache')) };
mock.module('next/cache', () => ({ ...actualNextCache, revalidateTag }));
const actualNextServer = { ...(await import('next/server')) };
mock.module('next/server', () => ({ ...actualNextServer, after: vi.fn() }));
mock.module('@semianalysisai/inferencex-db/connection', () => ({ FIXTURES_MODE: false }));

const actualConstants = { ...(await import('@semianalysisai/inferencex-constants')) };
mock.module('@semianalysisai/inferencex-constants', () => ({
  ...actualConstants,
  DISPLAY_MODEL_TO_DB: { TestModel: ['test-model'] },
}));

const blobs = new Map<string, string>();
const actualBlobCache = { ...(await import('../cache/blob-cache')) };
mock.module('../cache/blob-cache', () => ({
  ...actualBlobCache,
  blobEnabled: () => true,
  blobGet: (key: string) => Promise.resolve(blobs.get(key) ?? null),
  blobSet: (key: string, json: string) => {
    blobs.set(key, json);
    return Promise.resolve();
  },
  blobGetBytes: () => Promise.resolve(null),
  blobSetBytes: () => Promise.resolve(),
  blobPurge: () => Promise.resolve(0),
}));

const db = { epoch: 0, hold: null as Promise<void> | null, held: Promise.withResolvers<void>() };
const latestRows = vi.fn(async (_dbs: unknown, _keys: string[], date?: string) => {
  const epoch = db.epoch;
  if (db.hold && date === undefined) {
    const hold = db.hold;
    db.hold = null;
    db.held.resolve();
    await hold;
  }
  return [{ model: 'test-model', date: date ?? '2026-09-20', epoch }];
});
mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  getReadDbs: () => Promise.resolve([]),
  readEachDb: () => Promise.resolve([]),
  readRun: () => Promise.resolve([]),
}));
mock.module('@semianalysisai/inferencex-db/queries/across-dbs', () => ({
  getLatestBenchmarksAcross: latestRows,
  mergeBenchmarkHistory: (rows: unknown[]) => rows,
}));

type EpochRows = Record<string, { epoch: number }[]>;
const epochsOf = (rowsByModel: EpochRows) => rowsByModel.TestModel!.map((row) => row.epoch);
mock.module('@/lib/overview/overview-data', () => ({
  applyOverviewHardwareRowScope: (data: object) => data,
  applyOverviewRowScope: (data: object) => data,
  buildOverviewCube: (current: EpochRows) => ({ current: epochsOf(current) }),
  buildOverviewHistoricalCube: (current: EpochRows, baseline: EpochRows) => ({
    current: epochsOf(current),
    baseline: epochsOf(baseline),
  }),
  sliceOverviewCube: (cube: object) => ({ ...cube }),
  OVERVIEW_DEFAULT_COMPARISON_MODE: '30d',
  OVERVIEW_DEFAULT_HARDWARE_ROW_SCOPE: 'all',
  OVERVIEW_DEFAULT_MODEL_SCOPE: 'default',
  OVERVIEW_DEFAULT_REFERENCE_HARDWARE: 'b200',
  OVERVIEW_DEFAULT_ROW_SCOPE: 'all',
  OVERVIEW_PRIMARY_TIER: 50,
  overviewHistoricalWindow: () => ({ targetDate: '2026-08-20', earliestDate: '2026-08-01' }),
  overviewModelsForScope: () => ['TestModel'],
  overviewSnapshotDate: () => '2026-09-20',
}));

// Imported after mock.module so the modules bind the mocks.
const { purgeAll } = await import('../cache/api-cache');
const { getOverviewPageData } = await import('./overview-data.server');

afterEach(() => {
  blobs.clear();
  latestRows.mockClear();
});

describe('overview cube across an ingest purge', () => {
  it('rebuilds a cube whose build straddled the commit and the purge', async () => {
    const release = Promise.withResolvers<void>();
    db.hold = release.promise;
    db.held = Promise.withResolvers<void>();
    const first = inRouteHandler(() => getOverviewPageData(50, 'community', '30d'));
    await db.held.promise;
    nextMillisecond();
    db.epoch = 1;
    await purgeAll();
    nextMillisecond();
    release.resolve();
    await first;
    nextMillisecond();

    await expect(
      inRouteHandler(() => getOverviewPageData(50, 'community', '30d')),
    ).resolves.toMatchObject({ current: [1], baseline: [1] });
  });
});

describe('overview cube builds', () => {
  it('read each model once from the database and reuse its Blob rows', async () => {
    await inRouteHandler(() => getOverviewPageData(50, 'community', 'hardware'));
    await inRouteHandler(() => getOverviewPageData(50, 'all', 'hardware'));

    expect(latestRows).toHaveBeenCalledTimes(1);
  });
});
