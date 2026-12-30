import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import {
  buildTokenLengthSketch,
  mergeTokenLengthSketches,
  tokenLengthPercentiles,
} from '@semianalysisai/inferencex-constants';

/** Point id N completed requests with ISL 1000 + N and OSL 100 + N; ids above 900 have no sketch. */
const sketchesFor = (ids: number[]) => {
  const covered = ids.filter((id) => id <= 900);
  return {
    isl: buildTokenLengthSketch(covered.flatMap((id) => [1000 + id, 2000 + id])),
    osl: buildTokenLengthSketch(covered.flatMap((id) => [100 + id, 300 + id])),
    coveredPoints: covered.length,
    requestedPoints: ids.length,
  };
};
const { mockReadFromPayloadDbs } = {
  mockReadFromPayloadDbs: vi.fn((ids: number[]) => Promise.resolve([sketchesFor(ids)])),
};

mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  readFromPayloadDbs: mockReadFromPayloadDbs,
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: any[]) => any) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
}));

import { NextRequest } from 'next/server';

const { GET } = await import('./route');

function req(url: string): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'));
}
async function json(url: string) {
  const response = await GET(req(url));
  return response.json();
}
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/v1/sequence-lengths', () => {
  it('pools sketches across chunks like the inference chart before reading percentiles', async () => {
    const ids = range(1, 250);
    const res = await GET(req(`/api/v1/sequence-lengths?ids=${ids.toReversed().join(',')}`));
    expect(res.status).toBe(200);
    const body = await res.json();

    // The chart requests 200-id chunks, then merges their sketches (use-resident-sequence-lengths).
    expect(mockReadFromPayloadDbs.mock.calls.map(([chunk]) => chunk)).toEqual([
      range(1, 200),
      range(201, 250),
    ]);
    const chunks = [sketchesFor(range(1, 200)), sketchesFor(range(201, 250))];
    expect(body).toEqual({
      isl: tokenLengthPercentiles(mergeTokenLengthSketches(chunks.map((chunk) => chunk.isl))),
      osl: tokenLengthPercentiles(mergeTokenLengthSketches(chunks.map((chunk) => chunk.osl))),
      coveredPoints: 250,
      requestedPoints: 250,
      complete: true,
    });
    expect(body.isl.n).toBe(500);
    expect(body.isl).toEqual(tokenLengthPercentiles(sketchesFor(ids).isl));
  });

  it('reports partial coverage and null percentiles without sketches', async () => {
    const partial = await json('/api/v1/sequence-lengths?ids=899,900,901');
    expect(partial).toMatchObject({ coveredPoints: 2, requestedPoints: 3, complete: false });
    expect(partial.isl.n).toBe(4);

    const none = await json('/api/v1/sequence-lengths?ids=950');
    expect(none).toEqual({
      isl: null,
      osl: null,
      coveredPoints: 0,
      requestedPoints: 1,
      complete: false,
    });
  });

  it('accepts up to 1000 ids', async () => {
    const ok = await GET(req(`/api/v1/sequence-lengths?ids=${range(1, 1000).join(',')}`));
    expect(ok.status).toBe(200);
    expect(mockReadFromPayloadDbs).toHaveBeenCalledTimes(5);

    const tooMany = await GET(req(`/api/v1/sequence-lengths?ids=${range(1, 1001).join(',')}`));
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({ error: 'too many ids (max 1000)' });
  });

  it('returns 400 without ids and 500 when the read fails', async () => {
    const missing = await GET(req('/api/v1/sequence-lengths'));
    expect(missing.status).toBe(400);
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockReadFromPayloadDbs.mockRejectedValueOnce(new Error('Timeout'));
    const res = await GET(req('/api/v1/sequence-lengths?ids=1'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
    logged.mockRestore();
  });
});
