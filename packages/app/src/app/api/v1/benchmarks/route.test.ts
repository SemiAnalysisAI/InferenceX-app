import { describe, expect, it, vi, beforeEach, mock } from 'bun:test';

const { mockGetLatestBenchmarks, mockGetBenchmarksForRun, mockGetDb } = {
  mockGetLatestBenchmarks: vi.fn(),
  mockGetBenchmarksForRun: vi.fn(),
  mockGetDb: vi.fn(() => 'mock-sql'),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: mockGetDb,
  FIXTURES_MODE: false,
}));

mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: mockGetLatestBenchmarks,
  getBenchmarksForRun: mockGetBenchmarksForRun,
}));

const { mockCachedJson } = {
  mockCachedJson: vi.fn((_request: Request, data: unknown, _options?: unknown) =>
    Response.json(data),
  ),
};

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: any[]) => any) => fn,
  cachedJson: mockCachedJson,
  cachedJsonResponse:
    (load: (...args: unknown[]) => Promise<unknown>, _keyPrefix: string, options?: unknown) =>
    async (request: Request, ...args: unknown[]) =>
      mockCachedJson(request, await load(...args), options),
}));

import { GET } from './route';
import { NextRequest } from 'next/server';
import { BENCHMARK_API_EXTRA_KEYS } from '@/lib/benchmarks/benchmark-api-row';

/** The stored fields of each response row, without the additive dashboard fields. */
async function storedRows(res: Response): Promise<unknown> {
  const body: unknown = await res.json();
  if (!Array.isArray(body)) return body;
  return body.map((row: Record<string, unknown>) => {
    const rest = { ...row };
    for (const key of BENCHMARK_API_EXTRA_KEYS) delete rest[key];
    return rest;
  });
}

function req(url: string): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost'));
}

async function rowIds(url: string): Promise<number[]> {
  const res = await GET(req(url));
  const body: { id: number }[] = await res.json();
  return body.map((row) => row.id);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('GET /api/v1/benchmarks', () => {
  it('keeps M4 scores without reporting a placeholder deployment', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([
      {
        model: 'minimaxm4',
        framework: 'sglang',
        hardware: 'gb300',
        benchmark_type: 'agentic_traces',
        decode_tp: 1,
        num_prefill_gpu: 1,
        disagg: false,
        metrics: { tput_per_gpu: 900, dcp_size: 4, pcp_size: 8, kv_offloading: 'on' },
      },
    ]);
    const response = await GET(req('/api/v1/benchmarks?model=MiniMax-M4'));
    const [point] = await response.json();
    expect(point.metrics).toEqual({ tput_per_gpu: 900 });
    for (const key of [
      'decode_tp',
      'num_prefill_gpu',
      'disagg',
      'topology',
      'physical_chips',
      'parallelism',
    ]) {
      expect(point).not.toHaveProperty(key);
    }
  });

  it('returns 400 for missing model param', async () => {
    const res = await GET(req('/api/v1/benchmarks'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Unknown model');
  });

  it('returns 400 for unknown model, naming the parameter and the accepted display names', async () => {
    const res = await GET(req('/api/v1/benchmarks?model=nonexistent'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({
      error: 'Unknown model',
      param: 'model',
      allowed: expect.arrayContaining(['DeepSeek-R1-0528', 'Kimi-K3.1-Pro']),
    });
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
  });

  it.each(['deepseek', 'kimi', 'qwen', 'glm', 'minimax'])(
    'returns 400 for the ambiguous family name %s instead of picking one model',
    async (model) => {
      const res = await GET(req(`/api/v1/benchmarks?model=${model}`));
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe('Unknown model');
      expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a DB model key', 'dsv4', ['dsv4']],
    ['a dashboard slug', 'kimi-k31-pro', ['kimik3.1']],
    ['a legacy name', 'Qwen3.5-397B-A17B', ['qwen3.5']],
    ['a lowercase display name', 'deepseek-r1-0528', ['dsr1']],
  ])('resolves %s (%s) to its display model', async (_form, model, dbKeys) => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);
    const res = await GET(req(`/api/v1/benchmarks?model=${model}`));
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      dbKeys,
      undefined,
      undefined,
      undefined,
    );
  });

  it('returns benchmark data for valid model', async () => {
    const mockRows = [{ id: 1, hardware: 'h200', tput: 100 }];
    mockGetLatestBenchmarks.mockResolvedValueOnce(mockRows);

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(res.status).toBe(200);
    expect(await storedRows(res)).toEqual(mockRows);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      undefined,
      undefined,
      undefined,
    );
  });

  it('leaves compression to the CDN so every Accept-Encoding shares one cache entry', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(mockCachedJson).toHaveBeenCalledWith(expect.anything(), [], { compression: 'cdn' });
  });

  it('does not expose agentic run-selection metadata on fixed-sequence rows', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([
      {
        id: 1,
        benchmark_type: 'single_turn',
        workflow_run_id: 42,
        run_started_at: '2026-08-12T10:00:00Z',
      },
    ]);

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(await storedRows(res)).toEqual([{ id: 1, benchmark_type: 'single_turn' }]);
  });

  it('keeps run-selection metadata on agentic rows', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([
      {
        id: 1,
        benchmark_type: 'agentic_traces',
        workflow_run_id: 42,
        run_started_at: '2026-08-12T10:00:00Z',
      },
    ]);

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(await storedRows(res)).toEqual([
      {
        id: 1,
        benchmark_type: 'agentic_traces',
        workflow_run_id: 42,
        run_started_at: '2026-08-12T10:00:00Z',
      },
    ]);
  });

  it('passes date param to query when provided', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2026-03-01'));
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      '2026-03-01',
      undefined,
      undefined,
    );
  });

  it('returns a compact, single-sequence calculator response', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([
      {
        benchmark_type: 'single_turn',
        isl: 1024,
        osl: 1024,
        metrics: { tput_per_gpu: 100, median_intvty: 30, avg_power_w: 700 },
        workers: [{ rank: 0 }],
      },
      {
        benchmark_type: 'single_turn',
        isl: 8192,
        osl: 1024,
        metrics: { tput_per_gpu: 80, median_intvty: 20 },
      },
    ]);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&view=calculator&sequence=1k%2F1k'),
    );

    expect(res.status).toBe(200);
    expect(await storedRows(res)).toEqual([
      {
        benchmark_type: 'single_turn',
        isl: 1024,
        osl: 1024,
        metrics: { tput_per_gpu: 100, median_intvty: 30 },
      },
    ]);
  });

  it('rejects an unknown calculator sequence', async () => {
    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&view=calculator&sequence=unknown'),
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Unknown calculator sequence' });
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
  });

  it('passes exact=true when query param set', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2026-03-01&exact=true'),
    );
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      '2026-03-01',
      true,
      undefined,
    );
  });

  it('passes a numeric runId through to the query', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2026-03-01&runId=27489075807'),
    );
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      '2026-03-01',
      undefined,
      '27489075807',
    );
  });

  it.each([
    ['date=latest', 'Invalid date format (YYYY-MM-DD required)'],
    ['date=bad', 'Invalid date format (YYYY-MM-DD required)'],
    ['date=313296699', 'Invalid date format (YYYY-MM-DD required)'],
    ['date=2026-02-30', 'Invalid date format (YYYY-MM-DD required)'],
    ['date=2026-3-1', 'Invalid date format (YYYY-MM-DD required)'],
    ['exact=1', 'exact must be true or false'],
    ['runId=not-a-run', 'runId must be a nonzero integer run ID'],
    ['runId=0', 'runId must be a nonzero integer run ID'],
    ['runId=99999999999999999999', 'runId must be a nonzero integer run ID'],
    ['exactRun=yes&runId=27489075807', 'exactRun must be true or false'],
    ['exactRun=true', 'exactRun=true requires runId'],
    ['view=table', 'Unknown view'],
  ])('rejects %s with 400 before querying', async (query, error) => {
    const res = await GET(req(`/api/v1/benchmarks?model=DeepSeek-R1-0528&${query}`));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error });
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
    expect(mockGetBenchmarksForRun).not.toHaveBeenCalled();
  });

  it('treats an empty date and explicit false flags as the defaults', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&date=&exact=false&exactRun=false'),
    );
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      undefined,
      undefined,
      undefined,
    );
  });

  it('accepts a leap day and ignores unknown parameters', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&date=2028-02-29&_=1793635919'),
    );
    expect(res.status).toBe(200);
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      '2028-02-29',
      undefined,
      undefined,
    );
  });

  it('routes exactRun=true + runId to the exact-run query', async () => {
    const runRows = [{ id: 1, hardware: 'mi300x' }];
    mockGetBenchmarksForRun.mockResolvedValueOnce(runRows);

    const res = await GET(
      req('/api/v1/benchmarks?model=DeepSeek-R1-0528&runId=27489075807&exactRun=true'),
    );
    expect(res.status).toBe(200);
    expect(await storedRows(res)).toEqual(runRows);
    expect(mockGetBenchmarksForRun).toHaveBeenCalledWith('mock-sql', ['dsr1'], '27489075807');
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
  });

  it('returns 500 when query throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetLatestBenchmarks.mockRejectedValueOnce(new Error('DB down'));

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('Internal server error');
    expect(logged).toHaveBeenCalledWith(
      'Error fetching benchmarks:',
      expect.objectContaining({ message: 'DB down' }),
    );
    logged.mockRestore();
  });

  it('returns empty array when no benchmarks found', async () => {
    mockGetLatestBenchmarks.mockResolvedValueOnce([]);

    const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual([]);
  });

  describe('powerValid filter', () => {
    const validatedV2 = {
      id: 1,
      benchmark_type: 'single_turn',
      metrics: { power_valid: 1, power_metric_schema_version: 2, avg_power_w: 700 },
    };
    const validatedUnversioned = {
      id: 2,
      benchmark_type: 'single_turn',
      metrics: { power_valid: 1, avg_power_w: 650 },
    };
    const invalidated = {
      id: 3,
      benchmark_type: 'single_turn',
      metrics: { power_valid: 0 },
    };
    const legacy = {
      id: 4,
      benchmark_type: 'single_turn',
      metrics: { tput_per_gpu: 100 },
    };
    const powerRows = [validatedV2, validatedUnversioned, invalidated, legacy];

    it('powerValid=strictV2 requires a validated verdict plus schema version 2', async () => {
      mockGetLatestBenchmarks.mockResolvedValueOnce(powerRows);

      const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528&powerValid=strictV2'));
      expect(res.status).toBe(200);
      expect(await storedRows(res)).toEqual([validatedV2]);
    });

    it('keeps every general benchmark row when powerValid is omitted', async () => {
      mockGetLatestBenchmarks.mockResolvedValueOnce(powerRows);
      const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528'));
      expect(res.status).toBe(200);
      expect(await storedRows(res)).toEqual(powerRows);
    });

    it.each(['1', '0', 'any', 'certified', 'garbage', '', 'strictv2'])(
      'rejects unsupported powerValid=%s without querying',
      async (value) => {
        const res = await GET(req(`/api/v1/benchmarks?model=DeepSeek-R1-0528&powerValid=${value}`));
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'Unknown powerValid filter' });
        expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
        expect(mockGetBenchmarksForRun).not.toHaveBeenCalled();
      },
    );

    it('rejects powerValid combined with view=calculator without querying', async () => {
      const res = await GET(
        req(
          '/api/v1/benchmarks?model=DeepSeek-R1-0528&powerValid=strictV2&view=calculator&sequence=1k%2F1k',
        ),
      );

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: 'powerValid cannot be combined with view=calculator',
      });
      expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
    });

    it('keeps calculator requests working when powerValid is omitted', async () => {
      mockGetLatestBenchmarks.mockResolvedValueOnce([
        {
          benchmark_type: 'single_turn',
          isl: 1024,
          osl: 1024,
          metrics: { tput_per_gpu: 100, avg_power_w: 700 },
        },
      ]);

      const res = await GET(
        req('/api/v1/benchmarks?model=DeepSeek-R1-0528&view=calculator&sequence=1k%2F1k'),
      );

      expect(res.status).toBe(200);
      expect(await storedRows(res)).toEqual([
        { benchmark_type: 'single_turn', isl: 1024, osl: 1024, metrics: { tput_per_gpu: 100 } },
      ]);
    });

    it('composes with the agentic workflow-metadata trim', async () => {
      mockGetLatestBenchmarks.mockResolvedValueOnce([
        {
          id: 1,
          benchmark_type: 'agentic_traces',
          workflow_run_id: 42,
          run_started_at: '2026-08-12T10:00:00Z',
          metrics: { power_valid: 1, power_metric_schema_version: 2 },
        },
        {
          id: 2,
          benchmark_type: 'single_turn',
          workflow_run_id: 43,
          run_started_at: '2026-08-12T10:00:00Z',
          metrics: { power_valid: 1, power_metric_schema_version: 2 },
        },
        {
          id: 3,
          benchmark_type: 'agentic_traces',
          workflow_run_id: 44,
          run_started_at: '2026-08-12T10:00:00Z',
          metrics: { power_valid: 0 },
        },
      ]);

      const res = await GET(req('/api/v1/benchmarks?model=DeepSeek-R1-0528&powerValid=strictV2'));
      expect(await storedRows(res)).toEqual([
        {
          id: 1,
          benchmark_type: 'agentic_traces',
          workflow_run_id: 42,
          run_started_at: '2026-08-12T10:00:00Z',
          metrics: { power_valid: 1, power_metric_schema_version: 2 },
        },
        {
          id: 2,
          benchmark_type: 'single_turn',
          metrics: { power_valid: 1, power_metric_schema_version: 2 },
        },
      ]);
    });
  });

  describe('engine', () => {
    const rows = [
      { id: 1, model: 'kimik3.1', framework: 'vllm', spec_method: 'mtp' },
      { id: 2, model: 'kimik3.1', framework: 'dynamo-sglang', spec_method: 'draft_model' },
      { id: 3, model: 'kimik3.1', framework: 'vllm', spec_method: 'none' },
      { id: 4, model: 'kimik3.1', framework: 'tokenspeed', spec_method: 'mtp' },
      { id: 5, model: 'kimik3.1', framework: 'atom', spec_method: 'mtp' },
      { id: 6, model: 'kimik3.1', framework: 'tokenspeed', spec_method: 'draft_model' },
    ];

    it('keeps that engine’s rows, TokenSpeed rows of its drafter and rows from other engines', async () => {
      mockGetLatestBenchmarks.mockResolvedValue(rows);
      expect(await rowIds('/api/v1/benchmarks?model=Kimi-K3.1-Pro&engine=sglang')).toEqual([
        2, 5, 6,
      ]);
      expect(await rowIds('/api/v1/benchmarks?model=Kimi-K3.1-Pro&engine=vllm')).toEqual([
        1, 3, 4, 5,
      ]);
    });

    it('returns every row when engine is omitted', async () => {
      mockGetLatestBenchmarks.mockResolvedValue(rows);
      expect(await rowIds('/api/v1/benchmarks?model=Kimi-K3.1-Pro')).toEqual([1, 2, 3, 4, 5, 6]);
    });

    it('rejects an engine the model is not split by before reading the database', async () => {
      const res = await GET(req('/api/v1/benchmarks?model=Kimi-K3&engine=vllm'));
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body).toEqual({
        error: 'Unknown engine for this model',
        param: 'engine',
        allowed: [],
      });
      expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
    });
  });
});
