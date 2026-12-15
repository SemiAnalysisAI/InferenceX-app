import { expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';

import { historical } from '@semianalysisai/inferencex-db/collectivex/legacy-changelog-fixture';
import type { DbClient } from '@semianalysisai/inferencex-db/connection';
import { pgliteFromMigrations } from '@semianalysisai/inferencex-db/lib/test-pglite';
import { collectiveXChangelogForWorkload } from '@/components/collectivex/data';

const deepseek = { case_id: 'one', workload: 'deepseek-v4-pro' };
const kimi = { case_id: 'two', workload: 'kimi-k3.1-pro' };
const older = { case_id: 'legacy' };
const missing = { case_id: 'unspecified', workload: null };
const entries = [
  { entry_index: 0, changes: [deepseek, kimi, older, missing] },
  { entry_index: 1, changes: [deepseek] },
];

let client: DbClient = () => Promise.resolve(entries);
mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getCollectiveXWriteDb: () => client,
  FIXTURES_MODE: false,
}));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  collectiveXCacheTag: () => 'collectivex',
}));

const { GET } = await import('./route');

it.each(['', '%20'])(
  'rejects blank workload=%s instead of returning unscoped cases',
  async (value) => {
    const response = await GET(
      new NextRequest(`http://localhost/api/v1/collectivex/changelog?version=1&workload=${value}`),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain('workload');
  },
);

async function read(query: string) {
  const response = await GET(
    new NextRequest(`http://localhost/api/v1/collectivex/changelog?version=1${query}`),
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  return body.entries;
}

it('makes a genuinely unscoped case distinguishable from pre-recovery output', async () => {
  const result = await read('&v=2&workload=kimi-k3.1-pro');
  expect(result).toEqual([
    { entry_index: 0, changes: [kimi, { ...older, workload: null }, missing] },
  ]);
});

it('keeps all unscoped changes, removes empty entries and leaves version-wide reads intact', async () => {
  expect(await read('&workload=kimi-k3.1-pro')).toEqual([
    { entry_index: 0, changes: [kimi, older, missing] },
  ]);
  expect(await read('&workload=deepseek-v4-pro')).toEqual([
    { entry_index: 0, changes: [deepseek, older, missing] },
    entries[1],
  ]);
  expect(await read('')).toEqual(entries);
});

it('keeps the previous writer’s DeepSeek comparison out of both Kimi histories', async () => {
  const db = await pgliteFromMigrations(
    new URL('../../../../../../../db/migrations-collectivex/', import.meta.url),
  );
  const original = client;
  try {
    client = async (strings, ...values) => {
      const result = await db.sql<Record<string, unknown>>(strings, ...values);
      return result.rows;
    };
    const { run_id, changes } = historical;
    const [{ sku, case_id }] = changes;
    const matrix = { requested_cases: [{ sku, case: { case_id, workload: 'deepseek-v4-pro' } }] };
    await db.sql`INSERT INTO cx_runs (run_id, run_attempt, version, generated_at, source_sha, matrix, summary)
      VALUES (${run_id}, 1, 1, now(), 'abc', ${matrix}, '{}')`;
    await db.sql`INSERT INTO cx_changelog_entries
      (run_id, entry_index, pr_number, pr_link, date, pools, selectors, description, changes)
      SELECT run_id, entry_index, pr_number, pr_link, date, pools, selectors, description, changes
      FROM jsonb_populate_record(NULL::cx_changelog_entries, ${historical}::jsonb)`;
    const all = await read('');
    expect(all[0].changes).toEqual([{ ...changes[0], workload: 'deepseek-v4-pro' }]);
    for (const workload of ['kimi-k3.1-pro', 'deepseek-v4-pro']) {
      const dashboard = collectiveXChangelogForWorkload(all, workload);
      expect(dashboard).toEqual(workload === 'kimi-k3.1-pro' ? [] : all);
      expect(await read(`&workload=${workload}`)).toEqual(dashboard);
    }
  } finally {
    client = original;
    await db.close();
  }
});
