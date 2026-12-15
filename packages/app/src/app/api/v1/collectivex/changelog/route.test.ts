import { expect, it, mock } from 'bun:test';
import { NextRequest } from 'next/server';

const deepseek = { case_id: 'one', workload: 'deepseek-v4-pro' };
const kimi = { case_id: 'two', workload: 'kimi-k3.1-pro' };
const older = { case_id: 'legacy' };
const missing = { case_id: 'unspecified', workload: null };
const entries = [
  { entry_index: 0, changes: [deepseek, kimi, older, missing] },
  { entry_index: 1, changes: [deepseek] },
];

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getCollectiveXWriteDb: () => null,
  FIXTURES_MODE: false,
}));
mock.module('@semianalysisai/inferencex-db/queries/collectivex', () => ({
  listCollectiveXChangelog: () => entries,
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
