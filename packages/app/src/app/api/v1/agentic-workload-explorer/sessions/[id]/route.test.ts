import { describe, expect, it, mock } from 'bun:test';

mock.module('@semianalysisai/inferencex-db/proxytrace/operations', () => ({
  getSessionById: (id: string) => Promise.resolve({ id }),
  getRequestsBySession: (
    _id: string,
    limit: number,
    offset: number,
    _sort: string,
    _vis: string[] | null,
    includeHashIds: boolean,
  ) =>
    Promise.resolve({
      requests: Array.from({ length: limit }, (_, k) => ({
        id: `r-${offset + k}`,
        model: null,
        request_body: null,
        response_body: null,
        hash_ids: includeHashIds ? ['h'] : null,
      })),
      total: 1000,
    }),
}));

import { GET } from '@/app/api/v1/agentic-workload-explorer/sessions/[id]/route';

async function page(query: string) {
  const req = {
    nextUrl: new URL(`https://test/api/v1/agentic-workload-explorer/sessions/S1?${query}`),
    signal: new AbortController().signal,
  } as Parameters<typeof GET>[0];
  const res = await GET(req, { params: Promise.resolve({ id: 'S1' }) });
  expect(res.status).toBe(200);
  return (await res.json()) as { requests: { id: string }[]; limit: number; offset: number };
}

describe('GET /api/v1/agentic-workload-explorer/sessions/{id}', () => {
  // A long session's 100-row page with hash lists passed the database's 64 MB response limit.
  it('serves at most 50 rows per page with hash lists', async () => {
    const body = await page('limit=100&offset=50');

    expect(body.limit).toBe(50);
    expect(body.requests.map((r) => r.id)).toEqual(
      Array.from({ length: 50 }, (_, k) => `r-${50 + k}`),
    );
  });

  it('serves the requested page size without hash lists', async () => {
    const body = await page('limit=100&hashes=0');

    expect(body.limit).toBe(100);
    expect(body.requests).toHaveLength(100);
  });
});
