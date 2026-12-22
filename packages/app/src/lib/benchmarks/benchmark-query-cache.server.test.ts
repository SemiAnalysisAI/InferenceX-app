import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import { stubEnv, unstubAllEnvs } from '@/test/helpers';

const keys: string[] = [];

const runRows = [{ conc: 4 }, { conc: 8 }];
const db = {
  ownHasRun: true,
  ownRows: runRows as unknown[],
  publicRows: runRows as unknown[],
  purgeAfterOwnAnswers: false,
};
function answerOwn<T>(answer: () => T): Promise<T> {
  const value = answer();
  if (db.purgeAfterOwnAnswers) Object.assign(db, { ownHasRun: false, ownRows: [] });
  return Promise.resolve(value);
}
const ownDb = (strings: TemplateStringsArray) =>
  strings.join('?').includes('pg_sequences')
    ? Promise.resolve([])
    : answerOwn(() => (db.ownHasRun ? [{ found: 1 }] : []));
const publicDb = () => Promise.resolve([]);

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  FIXTURES_MODE: false,
  getDb: vi.fn((overrides?: { url?: string }) => (overrides?.url ? publicDb : ownDb)),
}));

mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: vi.fn(() => Promise.resolve([])),
  getBenchmarksForRun: vi.fn((sql: unknown) =>
    sql === ownDb ? answerOwn(() => db.ownRows) : Promise.resolve(db.publicRows),
  ),
  getAllBenchmarksForHistory: vi.fn(() => Promise.resolve([])),
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: unknown, key: string) => {
    keys.push(key);
    return fn;
  },
}));

beforeEach(() => {
  Object.assign(db, {
    ownHasRun: true,
    ownRows: runRows,
    publicRows: runRows,
    purgeAfterOwnAnswers: false,
  });
});

afterEach(() => {
  unstubAllEnvs();
});

describe('benchmark-query-cache.server', () => {
  it('declares each shared cache slot once, under the page-endpoint keys', async () => {
    await import('./benchmark-query-cache.server');
    expect(keys.toSorted()).toEqual([
      'benchmark-history',
      'benchmark-history-agentic-curve-scope-v8',
      'benchmarks-agentic-curve-scope-v8',
      'benchmarks-calculator-agentic-curve-scope-v8',
      'benchmarks-run-agentic-curve-scope-v8',
    ]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('finds a run whose downstream purge commits while its points are read', async () => {
    stubEnv('PUBLIC_DATABASE_READONLY_URL', 'postgres://public.example/db');
    // Run R is already copied to public. Its downstream purge commits right after the own
    // database answers its first query about R.
    db.purgeAfterOwnAnswers = true;
    const { getCachedBenchmarksForRun } = await import('./benchmark-query-cache.server');
    await expect(getCachedBenchmarksForRun(['dsr1'], '4242')).resolves.toEqual(runRows);
  });

  it('serves the own newer attempt without points rather than the older public attempt', async () => {
    stubEnv('PUBLIC_DATABASE_READONLY_URL', 'postgres://public.example/db');
    db.ownRows = [];
    db.publicRows = [{ conc: 2 }];
    const { getCachedBenchmarksForRun } = await import('./benchmark-query-cache.server');
    await expect(getCachedBenchmarksForRun(['dsr1'], '4242')).resolves.toEqual([]);
  });
});
