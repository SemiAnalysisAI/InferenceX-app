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
  // Run the query directly so each test sees the arguments that reach the database.
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
}));

// Imported after mock.module so the route uses the mocked queries.
const { GET, EVAL_SAMPLES_ERRORS } = await import('./route');

function call(id: string, params: Record<string, string> = {}) {
  const url = new URL(`http://localhost/api/v1/evaluations/${id}/samples`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return GET(new Request(url), { params: Promise.resolve({ evalResultId: id }) });
}

const ROW = {
  doc_id: 3,
  prompt: 'What is 2+2?',
  target: '4',
  response: 'The answer is 4.',
  raw_response: 'The answer is 4.',
  fewshot_source: JSON.stringify([
    { role: 'user', content: 'What is 1+1?' },
    { role: 'assistant', content: '2' },
    { role: 'user', content: 'What is 2+2?' },
  ]),
  passed: true,
  score: '1',
  metrics: { exact_match: 1 },
};

beforeEach(() => {
  vi.resetAllMocks();
  getEvalSamples.mockResolvedValue({
    samples: [ROW],
    total: 250,
    passedTotal: 200,
    failedTotal: 50,
  });
  getEvalSampleOffset.mockResolvedValue(0);
});

describe('GET /api/v1/evaluations/{evalResultId}/samples', () => {
  it('returns the documented shape with defaults and CDN cache headers', async () => {
    const response = await call('72');
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe(
      'public, max-age=60, s-maxage=86400, stale-while-revalidate=86400',
    );
    expect(getEvalSamples).toHaveBeenCalledWith({}, 72, 'all', 0, 100);
    expect(await response.json()).toEqual({
      apiVersion: 'v1',
      evalResultId: 72,
      filter: 'all',
      docId: null,
      offset: 0,
      limit: 100,
      total: 250,
      passedTotal: 200,
      failedTotal: 50,
      nextOffset: 100,
      samples: [
        {
          docId: 3,
          prompt: 'What is 2+2?',
          target: '4',
          response: 'The answer is 4.',
          rawResponse: 'The answer is 4.',
          demonstrations: [{ question: 'What is 1+1?', answer: '2' }],
          passed: true,
          score: 1,
          metrics: { exact_match: 1 },
        },
      ],
    });
  });

  it('passes filter, offset and limit through and ends pagination on the last page', async () => {
    getEvalSamples.mockResolvedValue({ samples: [], total: 50, passedTotal: 200, failedTotal: 50 });
    const response = await call('72', { filter: 'failed', offset: '40', limit: '10' });
    expect(getEvalSamples).toHaveBeenCalledWith({}, 72, 'failed', 40, 10);
    const body = await response.json();
    expect(body).toMatchObject({ filter: 'failed', offset: 40, limit: 10, nextOffset: null });
  });

  it('resolves docId to the page that holds it, unfiltered', async () => {
    getEvalSampleOffset.mockResolvedValue(237);
    const response = await call('72', { docId: '240', limit: '50' });
    expect(getEvalSampleOffset).toHaveBeenCalledWith({}, 72, 240);
    expect(getEvalSamples).toHaveBeenCalledWith({}, 72, 'all', 200, 50);
    expect(await response.json()).toMatchObject({ docId: 240, offset: 200, filter: 'all' });
  });

  it('returns 404 for an unknown docId', async () => {
    getEvalSampleOffset.mockResolvedValue(null);
    const response = await call('72', { docId: '9999' });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
    expect(getEvalSamples).not.toHaveBeenCalled();
  });

  it('returns 404 when the id has no stored samples', async () => {
    getEvalSamples.mockResolvedValue({ samples: [], total: 0, passedTotal: 0, failedTotal: 0 });
    const response = await call('999999');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found' });
  });

  it('checks the unfiltered count before a filtered empty page becomes a 404', async () => {
    getEvalSamples
      .mockResolvedValueOnce({ samples: [], total: 0, passedTotal: 0, failedTotal: 0 })
      .mockResolvedValueOnce({ samples: [ROW], total: 5, passedTotal: 0, failedTotal: 0 });
    const response = await call('72', { filter: 'passed' });
    expect(response.status).toBe(200);
    expect(getEvalSamples).toHaveBeenLastCalledWith({}, 72, 'all', 0, 1);
    expect(await response.json()).toMatchObject({ total: 0, samples: [] });
  });

  it.each(['0', '1.5', '1e3', '-1', 'abc', '9007199254740992'])(
    'rejects evalResultId=%p without querying',
    async (id) => {
      const response = await call(id);
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: EVAL_SAMPLES_ERRORS.evalResultId });
      expect(getEvalSamples).not.toHaveBeenCalled();
    },
  );

  it.each([
    [{ filter: 'skipped' }, EVAL_SAMPLES_ERRORS.filter],
    [{ offset: '-1' }, EVAL_SAMPLES_ERRORS.offset],
    [{ offset: '2.5' }, EVAL_SAMPLES_ERRORS.offset],
    [{ limit: '0' }, EVAL_SAMPLES_ERRORS.limit],
    [{ limit: '501' }, EVAL_SAMPLES_ERRORS.limit],
    [{ limit: '' }, EVAL_SAMPLES_ERRORS.limit],
    [{ docId: '-3' }, EVAL_SAMPLES_ERRORS.docId],
    [{ docId: '3', offset: '0' }, EVAL_SAMPLES_ERRORS.docIdWithWindow],
    [{ docId: '3', filter: 'all' }, EVAL_SAMPLES_ERRORS.docIdWithWindow],
  ])('rejects %p with 400', async (params, error) => {
    const response = await call('72', params);
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe(error);
    expect(getEvalSamples).not.toHaveBeenCalled();
  });

  it('rejects unknown parameters, naming the allowed ones', async () => {
    const response = await call('72', { eval_result_id: '72' });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'Unknown parameter: eval_result_id',
      param: 'eval_result_id',
      allowed: ['filter', 'offset', 'limit', 'docId'],
    });
  });

  it('returns 500 without detail when the query fails', async () => {
    getEvalSamples.mockRejectedValue(new Error('connection reset'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await call('72');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal server error' });
    spy.mockRestore();
  });
});
