import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';

const { getEvalSamples, getEvalSampleOffset } = {
  getEvalSamples: vi.fn(),
  getEvalSampleOffset: vi.fn(),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: () => ({}),
  FIXTURES_MODE: false,
}));
mock.module('@semianalysisai/inferencex-db/lib/payload-db', () => ({
  getPayloadDb: () => Promise.resolve({}),
}));
mock.module('@semianalysisai/inferencex-db/queries/eval-samples', () => ({
  getEvalSamples,
  getEvalSampleOffset,
}));
// The factory cannot import the module it replaces, so the real exports are captured first.
const actual = { ...(await import('@/lib/cache/api-cache')) };
mock.module('@/lib/cache/api-cache', () => ({
  ...actual,
  // Run the query directly so each test sees the ids that reach the database.
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
}));

// Imported after mock.module so the route uses the mocked queries.
const { GET } = await import('./route');

function request(params: Record<string, string>) {
  const url = new URL('http://localhost/api/v1/eval-samples');
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return new NextRequest(url);
}

const EVAL_RESULT_ID_ERROR = 'eval_result_id is required and must be a positive integer';
const DOC_ID_ERROR = 'doc_id must be a non-negative integer';

beforeEach(() => {
  vi.resetAllMocks();
  getEvalSamples.mockResolvedValue({ samples: [], total: 0, passedTotal: 0, failedTotal: 0 });
  getEvalSampleOffset.mockResolvedValue(0);
});

describe('GET /api/v1/eval-samples id validation', () => {
  it('queries a plain positive eval_result_id', async () => {
    const response = await GET(request({ eval_result_id: '7' }));
    expect(response.status).toBe(200);
    expect(getEvalSamples).toHaveBeenCalledWith({}, 7, 'all', 0, 200);
  });

  it.each([
    ['0', 0],
    ['12', 12],
  ])('looks up the page of doc_id=%p', async (value, docId) => {
    const response = await GET(request({ eval_result_id: '7', doc_id: value }));
    expect(response.status).toBe(200);
    expect(getEvalSampleOffset).toHaveBeenCalledWith({}, 7, docId);
    expect(getEvalSamples).toHaveBeenCalledWith({}, 7, 'all', 0, 200);
  });

  it('rejects a missing eval_result_id', async () => {
    const response = await GET(request({}));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: EVAL_RESULT_ID_ERROR });
  });

  // 9007199254740992 is Number.MAX_SAFE_INTEGER + 1.
  it.each(['1.5', '1e3', ' 7 ', '', '0', '9007199254740992'])(
    'rejects eval_result_id=%p without querying',
    async (value) => {
      const response = await GET(request({ eval_result_id: value }));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: EVAL_RESULT_ID_ERROR });
      expect(getEvalSamples).not.toHaveBeenCalled();
    },
  );

  it.each(['', '2.9', '1e3', ' 7 ', '-1'])('rejects doc_id=%p without querying', async (value) => {
    const response = await GET(request({ eval_result_id: '7', doc_id: value }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: DOC_ID_ERROR });
    expect(getEvalSampleOffset).not.toHaveBeenCalled();
    expect(getEvalSamples).not.toHaveBeenCalled();
  });
});
