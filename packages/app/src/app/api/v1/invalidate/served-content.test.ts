import { afterAll, beforeEach, expect, it, mock, vi } from 'bun:test';

import { stubGlobal, unstubAllGlobals } from '@/test/helpers';

const SERVED = 'a'.repeat(64);
const WITHDRAWN = 'b'.repeat(64);

const store = { files: [] as string[] };
const fileOf = (url: string) => new URL(url).pathname.slice(1);
const blob = { ...(await import('@vercel/blob')) };
mock.module('@vercel/blob', () => ({
  ...blob,
  list: ({ prefix }: { prefix: string }) =>
    Promise.resolve({
      blobs: store.files
        .filter((pathname) => pathname.startsWith(prefix))
        .map((pathname) => ({
          pathname,
          url: `https://store.public.blob.vercel-storage.com/${pathname}`,
          uploadedAt: new Date(0),
        })),
      hasMore: false,
    }),
  del: (urls: string[]) => {
    store.files = store.files.filter((pathname) => !urls.map(fileOf).includes(pathname));
    return Promise.resolve();
  },
}));

const afterTasks: (() => Promise<void>)[] = [];
const server = { ...(await import('next/server')) };
mock.module('next/server', () => ({
  ...server,
  after: (task: () => Promise<void>) => afterTasks.push(task),
}));
mock.module('next/cache', () => ({ revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));

const payloadDb = { ...(await import('@semianalysisai/inferencex-db/lib/payload-db')) };
mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  ...payloadDb,
  getPayloadDb: () => Promise.resolve('db'),
  readEachDb: async (read: (sql: string) => Promise<unknown>) => [await read('db')],
}));
const timelines = {
  ...(await import('@semianalysisai/inferencex-db/queries/request-timeline')),
};
mock.module('@semianalysisai/inferencex-db/queries/request-timeline', () => ({
  ...timelines,
  getStoredRequestTimelineGz: () => Promise.resolve({ sha256: SERVED }),
  getCurrentRequestTimelineSha256s: () => Promise.resolve(new Map([[7, SERVED]])),
  getServedRequestTimelineSha256s: () => Promise.resolve([SERVED]),
}));

const { POST } = await import('./route');
const { GET: getTimeline } = await import('../request-timeline/route');
const { GET: getLanes } = await import('../request-timeline-lanes/route');
const { GET: getChartData } = await import('../request-chart-data/route');

const originalEnv = { ...process.env };
afterAll(() => {
  process.env = originalEnv;
  unstubAllGlobals();
});

beforeEach(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_store_secret';
  process.env.BLOB_CACHE_PREFIX = 'test-cache';
  process.env.INVALIDATE_SECRET = 'secret';
  stubGlobal('fetch', () => Promise.resolve(new Response(null)));
});

it('keeps the files that point pages redirect to through a correction', async () => {
  const redirects = await Promise.all(
    [
      [getTimeline, ''],
      [getLanes, ''],
      [getChartData, ''],
      [getChartData, '&charts=1'],
    ].map(async ([get, query]) => {
      const response = await (get as typeof getTimeline)(
        new server.NextRequest(`https://example.test/?id=7${query as string}`, {
          headers: { 'Accept-Encoding': 'gzip' },
        }),
      );
      return fileOf(response.headers.get('Location')!);
    }),
  );
  expect(new Set(redirects).size).toBe(4);
  store.files = [
    ...redirects,
    ...redirects.map((pathname) => pathname.replace(SERVED, WITHDRAWN)),
    `test-cache/content/request-charts-v1-lines-v1/${SERVED}.json.gz`,
    'test-cache/generation/old/benchmarks.json.br',
  ];

  await POST(
    new Request('https://example.test/api/v1/invalidate?immediate=true', {
      method: 'POST',
      headers: { Authorization: 'Bearer secret' },
    }),
  );
  for (const task of afterTasks) await task();

  expect(store.files).toEqual(redirects);
});
