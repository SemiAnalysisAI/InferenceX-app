import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const { mockGetAllBenchmarksForHistory, mockCachedJson, mockCachedText } = {
  mockGetAllBenchmarksForHistory: vi.fn(),
  mockCachedJson: vi.fn((_request: Request, data: unknown) => Response.json(data)),
  mockCachedText: vi.fn(
    (data: string, contentType: string) =>
      new Response(data, { headers: { 'Content-Type': contentType } }),
  ),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  FIXTURES_MODE: false,
  getDb: vi.fn(() => ({}) as unknown),
}));

mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getAllBenchmarksForHistory: mockGetAllBenchmarksForHistory,
  getLatestBenchmarks: vi.fn(),
  getBenchmarksForRun: vi.fn(),
}));

mock.module('@/lib/compare/compare-availability', () => ({
  getCachedAvailability: () => Promise.resolve([]),
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: mockCachedJson,
  cachedText: mockCachedText,
}));

import {
  availabilityFromInterrupts,
  LIFECYCLE_DEFAULTS,
  MS_PER_MONTH,
} from '@/components/calculator/lifecycle';
import { resolveDrafterVariant, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';

const { GET } = await import('./route');

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

function makeRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 1,
    hardware: 'b300',
    framework: 'sglang',
    model: 'dsv4',
    precision: 'fp4',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 8,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 8,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    isl: 1024,
    osl: 1024,
    conc: 8,
    offload_mode: 'off',
    image: 'sglang:test',
    metrics: {
      median_intvty: 50,
      tput_per_gpu: 900,
      output_tput_per_gpu: 300,
      input_tput_per_gpu: 600,
    },
    date: '2026-06-01',
    run_url: 'https://github.com/run/1',
    ...overrides,
  };
}

const HISTORY_ROWS: BenchmarkRow[] = [
  makeRow({ conc: 8 }),
  makeRow({
    conc: 16,
    metrics: {
      median_intvty: 30,
      tput_per_gpu: 1500,
      output_tput_per_gpu: 500,
      input_tput_per_gpu: 1000,
    },
  }),
  makeRow({
    date: '2026-07-01',
    conc: 8,
    metrics: {
      median_intvty: 50,
      tput_per_gpu: 1200,
      output_tput_per_gpu: 400,
      input_tput_per_gpu: 800,
    },
    run_url: 'https://github.com/run/2',
  }),
  makeRow({
    date: '2026-07-01',
    conc: 16,
    metrics: {
      median_intvty: 30,
      tput_per_gpu: 2000,
      output_tput_per_gpu: 667,
      input_tput_per_gpu: 1333,
    },
    run_url: 'https://github.com/run/2',
  }),
];

const ANCHOR_MS = Date.parse('2026-04-24T00:00:00Z');

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAllBenchmarksForHistory.mockResolvedValue(HISTORY_ROWS);
});

// Kimi K3.1 Pro history on three engines: SGLang (b300), vLLM (h200) and TRT-LLM (b200).
const KIMI_ENGINES = [
  { framework: 'dynamo-sglang', hardware: 'b300', spec_method: 'draft_model' },
  { framework: 'vllm', hardware: 'h200', spec_method: 'mtp' },
  { framework: 'trt', hardware: 'b200', spec_method: 'none' },
] as const;
const KIMI_ROWS: BenchmarkRow[] = KIMI_ENGINES.flatMap((engine) =>
  HISTORY_ROWS.map((row) => ({ ...row, ...engine, model: 'kimik3.1' })),
);

async function kimiFleetChips(query: string): Promise<{ engine: unknown; chips: string[] }> {
  const response = await GET(
    request(`/api/v1/views/fleet?model=Kimi-K3.1-Pro&sequence=1k/1k&mw=100${query}`),
  );
  const body = await response.json();
  return {
    engine: body.params.engine,
    chips: body.series.map((series: { hwKey: string }) => series.hwKey).toSorted(),
  };
}

/** The chips the dashboard's Fleet Lifecycle plots for that engine: the same shared predicate. */
function uiFleetChips(engine: string): string[] {
  const variant = resolveDrafterVariant('Kimi-K3.1-Pro', engine);
  return [
    ...new Set(
      KIMI_ROWS.filter((row) => rowInDrafterVariant(variant, row.spec_method, row.framework)).map(
        (row) => row.hardware,
      ),
    ),
  ].toSorted();
}

const fleetFor = async (costProvider: string) => {
  const response = await GET(
    request(
      `/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&ramp=0&costProvider=${costProvider}`,
    ),
  );
  return response.json();
};

describe('GET /api/v1/views/fleet', () => {
  it('answers with FP4 and FP8 where the dashboard shows both by default', async () => {
    const chips = ['h100', 'h200', 'b200', 'b300', 'mi355x'];
    const agentic = {
      model: 'glm5.3flash',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
    };
    mockGetAllBenchmarksForHistory.mockResolvedValue([
      ...chips.map((hardware) => makeRow({ ...agentic, hardware, precision: 'fp8' })),
      ...chips.slice(1).map((hardware) => makeRow({ ...agentic, hardware, precision: 'fp4' })),
    ]);
    const response = await GET(
      request('/api/v1/views/fleet?model=GLM-5.3-Flash&scenario=agentic-traces&mw=100'),
    );
    const { params } = await response.json();
    expect(params.precisions).toEqual(['fp4', 'fp8']);
  });

  it('requires mw', async () => {
    const response = await GET(request('/api/v1/views/fleet?model=DeepSeek-V4-Pro'));
    expect(response.status).toBe(400);
    const responseBody = await response.json();
    expect(responseBody.param).toBe('mw');
    expect(mockGetAllBenchmarksForHistory).not.toHaveBeenCalled();
  });

  it('rejects an unknown metric with the allowed values', async () => {
    const response = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&mw=100&metric=profit'),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe('metric');
    expect(body.allowed).toEqual([
      'margin',
      'marginPerMw',
      'revenue',
      'revenuePerMw',
      'cumulativeRevenue',
    ]);
  });

  it('builds one lifecycle series per chip from the best-so-far staircase', async () => {
    const response = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&scenario=1k/1k&mw=100'),
    );
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.view).toBe('fleet');
    expect(body.apiVersion).toBe('v1');
    expect(body.generatedAt).toBe('2026-07-01');
    expect(body.params).toMatchObject({ scenario: '1k/1k', sequence: '1k/1k' });
    expect(mockGetAllBenchmarksForHistory).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['dsv4']),
      1024,
      1024,
    );

    expect(body.count).toBe(1);
    const [series] = body.series;
    expect(series.hwKey).toBe('b300');
    expect(series.hwKeysUsed).toEqual(['b300_sglang']);
    expect(series.gpus).toBeGreaterThan(0);
    expect(series.improvementCount).toBe(1);
    expect(series.improvementFactor).toBeGreaterThan(1);
    expect(series.points.length).toBeGreaterThan(2);
    expect(series.points.every((p: { month: number }) => Number.isFinite(p.month))).toBe(true);

    expect(series.availability).toBeCloseTo(availabilityFromInterrupts(24, 12), 12);
    expect(body.assumptions.availability).toBeCloseTo(availabilityFromInterrupts(24, 12), 12);

    const measuredMonths = (Date.parse('2026-07-01T00:00:00Z') - ANCHOR_MS) / MS_PER_MONTH;
    expect(body.assumptions.horizonMonths).toBe(Math.max(1, Math.ceil(measuredMonths + 2)));
    expect(body.assumptions.anchorDate).toBe('2026-04-24');
  });

  it('seeds both prices from the cheapest fleet break-even at the 4x ratio', async () => {
    const bodyRes = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&ramp=0'),
    );
    const body = await bodyRes.json();
    const breakEven = body.assumptions.breakEvenPricePerMTok;
    expect(breakEven).toBeGreaterThan(0);
    expect(body.params.price).toBeCloseTo(breakEven, 12);
    expect(body.params.oprice).toBeCloseTo(breakEven * 4, 12);
    expect(body.series[0].breakEvenPricePerMTok).toBeCloseTo(breakEven, 12);

    const lastPoint = body.series[0].points.at(-1);
    expect(Math.abs(lastPoint.margin)).toBeLessThan(lastPoint.cost * 1e-9);
  });

  it('leaves a chip with no rental rate out of the rented fleets and the price seed', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue([
      ...HISTORY_ROWS,
      ...HISTORY_ROWS.map((row) => ({ ...row, hardware: 'sn50' })),
    ]);
    const rented = await fleetFor('costr');
    expect(rented.series.map((series: { hwKey: string }) => series.hwKey)).toEqual(['b300']);
    expect(rented.assumptions.breakEvenPricePerMTok).toBeGreaterThan(0);
    expect(rented.params.price).toBeGreaterThan(0);
    expect(rented.series[0].points.at(-1).cost).toBeGreaterThan(0);

    const owned = await fleetFor('costh');
    expect(owned.series.map((series: { hwKey: string }) => series.hwKey).toSorted()).toEqual([
      'b300',
      'sn50',
    ]);
  });

  it('defaults ramp, cache, MTBI, and recovery to the dashboard lifecycle panel', async () => {
    const bodyRes = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&price=2'),
    );
    const body = await bodyRes.json();
    expect(body.assumptions.rampMonths).toBe(LIFECYCLE_DEFAULTS.rampMonths);
    expect(body.assumptions.mtbiDays).toBe(LIFECYCLE_DEFAULTS.mtbiDays);
    expect(body.assumptions.recoveryHours).toBe(LIFECYCLE_DEFAULTS.recoveryHours);
    expect(body.params.cache).toBe(LIFECYCLE_DEFAULTS.cachedInputPct);
  });

  it('derives the missing price through the fixed output multiple', async () => {
    const bodyRes = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&price=2'),
    );
    const body = await bodyRes.json();
    expect(body.params.price).toBe(2);
    expect(body.params.oprice).toBe(8);
    expect(body.assumptions.inputPricePerMTok).toBe(2);
    expect(body.assumptions.outputPricePerMTok).toBe(8);
  });

  it('selects the plotted metric per point', async () => {
    const marginBodyRes = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&price=5'),
    );
    const marginBody = await marginBodyRes.json();
    const revenueBodyRes = await GET(
      request(
        '/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&price=5&metric=revenue',
      ),
    );
    const revenueBody = await revenueBodyRes.json();
    const marginPoints = marginBody.series[0].points;
    const revenuePoints = revenueBody.series[0].points;
    expect(marginPoints[0].value).toBeCloseTo(marginPoints[0].margin, 12);
    expect(revenuePoints[0].value).toBeCloseTo(revenuePoints[0].revenue, 12);
    expect(revenuePoints[0].margin).toBeCloseTo(marginPoints[0].margin, 12);
  });

  it('filters chips by base gpu key', async () => {
    const bodyRes = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&gpus=mi355x'),
    );
    const body = await bodyRes.json();
    expect(body.count).toBe(0);
    expect(body.series).toEqual([]);
  });

  it('renders one CSV row per lifecycle point', async () => {
    const response = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&format=csv'),
    );
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    const responseText = await response.text();
    const lines = responseText.trim().split('\n');
    expect(lines[0]).toContain('hwKey');
    expect(lines[0]).toContain('month');
    expect(lines.length).toBeGreaterThan(3);
    expect(lines[1]).toContain('b300');
  });

  it('queries agentic history without an ISL/OSL key', async () => {
    await GET(request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=agentic&mw=100'));
    expect(mockGetAllBenchmarksForHistory).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['dsv4']),
      null,
      null,
      'agentic_traces',
    );
  });

  it('returns 500 when the query fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetAllBenchmarksForHistory.mockRejectedValueOnce(new Error('database unavailable'));
    const response = await GET(
      request('/api/v1/views/fleet?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100'),
    );
    expect(response.status).toBe(500);
    expect(logged).toHaveBeenCalledWith(
      'Error building fleet view:',
      expect.objectContaining({ message: 'database unavailable' }),
    );
    logged.mockRestore();
  });

  describe('engine', () => {
    beforeEach(() => mockGetAllBenchmarksForHistory.mockResolvedValue(KIMI_ROWS));

    it('defaults Kimi K3.1 Pro to the SGLang graph, keeping other engines and dropping vLLM', async () => {
      expect(await kimiFleetChips('')).toEqual({ engine: 'sglang', chips: ['b200', 'b300'] });
    });

    it('returns the vLLM graph for engine=vllm', async () => {
      expect(await kimiFleetChips('&engine=vllm')).toEqual({
        engine: 'vllm',
        chips: ['b200', 'h200'],
      });
    });

    it('matches the chips the dashboard plots for each engine', async () => {
      for (const engine of ['sglang', 'vllm']) {
        const { chips } = await kimiFleetChips(`&engine=${engine}`);
        expect(chips).toEqual(uiFleetChips(engine));
      }
    });

    it('rejects an unknown engine, and any engine for a model without engine variants', async () => {
      for (const url of [
        '/api/v1/views/fleet?model=Kimi-K3.1-Pro&mw=100&engine=trt',
        '/api/v1/views/fleet?model=DeepSeek-V4-Pro&mw=100&engine=vllm',
      ]) {
        const response = await GET(request(url));
        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body.param).toBe('engine');
      }
    });
  });
});
