import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

const mockGetLatestBenchmarks = vi.fn();
const mockUnofficial = vi.fn();
const mockCachedJson = vi.fn((_request: Request, data: unknown) => Response.json(data));
const mockCachedText = vi.fn(
  (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
);

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  FIXTURES_MODE: false,
  getDb: vi.fn(() => ({}) as unknown),
}));

mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: mockGetLatestBenchmarks,
  getBenchmarksForRun: mockGetLatestBenchmarks,
  getAllBenchmarksForHistory: vi.fn(),
}));

mock.module('@/app/api/unofficial-run/route', () => ({ GET: mockUnofficial }));

mock.module('@/lib/compare/compare-availability', () => ({
  getCachedAvailability: () => Promise.resolve([]),
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: mockCachedJson,
  cachedText: mockCachedText,
}));

import { getThroughputPointDetails } from '@/components/calculator/ThroughputBarChart';
import {
  interpolateForGPU,
  measuredInteractivityRange,
} from '@/components/calculator/interpolation';
import { buildGpuGroups } from '@/components/calculator/throughput-data';
import type { BenchmarkRow } from '@/lib/api/api';
import { toCalculatorBenchmarkRows } from '@/lib/benchmarks/benchmark-api-view';
import { Percentile, Scenario } from '@/lib/catalog/data-mappings';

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
    date: '2026-07-19',
    run_url: null,
    ...overrides,
  };
}

const FIXTURE_ROWS: BenchmarkRow[] = [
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
];

beforeEach(() => {
  vi.clearAllMocks();
  mockGetLatestBenchmarks.mockResolvedValue(FIXTURE_ROWS);
  mockUnofficial.mockImplementation(() => Response.json({ benchmarks: [], evaluations: [] }));
});

const kimiCalculatorRows = (
  hardware: string,
  framework: string,
  extra: Partial<BenchmarkRow> = {},
) =>
  FIXTURE_ROWS.map((row) => ({
    ...row,
    model: 'kimik3.1',
    hardware,
    framework,
    ...extra,
  }));
const ENGINE_RUN_URL = 'https://github.com/org/repo/actions/runs/999';
const engineHardwareFor = async (query: string) => {
  const response = await GET(
    request(
      `/api/v1/views/calculator?model=Kimi-K3.1-Pro&sequence=1k/1k&unofficialrun=999${query}`,
    ),
  );
  const body = await response.json();
  return {
    status: response.status,
    engine: body.params?.engine,
    param: body.param,
    hardware: [
      ...new Set((body.hardware ?? []).map((entry: { hwKey: string }) => entry.hwKey)),
    ].toSorted(),
  };
};

const fleetEntryAt = async (target: number) => {
  const response = await GET(
    request(`/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=10&target=${target}`),
  );
  const body = await response.json();
  return body.hardware[0];
};

interface PricedBar {
  hwKey: string;
  value: number;
  cost: { total: number | null; input: number | null; output: number | null };
  fleet: { costPerHour: number } | null;
}
interface CapRow {
  hwKey: string;
  maxInteractivity: number | null;
}
const pickByBase = <T extends { hwKey: string }>(rows: T[], base: string) =>
  rows.find((row) => row.hwKey.startsWith(base))!;
const pricedEntriesFor = async (costProvider: string) => {
  const response = await GET(
    request(
      `/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100&costcap=1000&costProvider=${costProvider}`,
    ),
  );
  const body = await response.json();
  return {
    sn50: pickByBase<PricedBar>(body.hardware, 'sn50'),
    b300: pickByBase<PricedBar>(body.hardware, 'b300'),
    sn50Cap: pickByBase<CapRow>(body.costCap, 'sn50'),
    b300Cap: pickByBase<CapRow>(body.costCap, 'b300'),
  };
};

describe('GET /api/v1/views/calculator', () => {
  it('rejects an unknown mode with the allowed values', async () => {
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&mode=sideways'),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.param).toBe('mode');
    expect(body.allowed).toEqual(['interactivity-to-throughput', 'throughput-to-interactivity']);
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
  });

  it('requires model', async () => {
    const response = await GET(request('/api/v1/views/calculator'));
    expect(response.status).toBe(400);
    const responseBody = await response.json();
    expect(responseBody.param).toBe('model');
  });

  it('answers scenario and the older sequence parameter identically, echoing both names', async () => {
    const [fromScenario, fromSequence, fromBoth] = await Promise.all(
      ['scenario=1k/1k', 'sequence=1k/1k', 'scenario=1k-1k&sequence=agentic'].map(async (query) => {
        const response = await GET(
          request(`/api/v1/views/calculator?model=DeepSeek-V4-Pro&${query}`),
        );
        return response.json();
      }),
    );
    expect(fromScenario.params).toMatchObject({ scenario: '1k/1k', sequence: '1k/1k' });
    expect(fromScenario.hardware.length).toBeGreaterThan(0);
    expect(fromSequence).toEqual(fromScenario);
    expect(fromBoth).toEqual(fromScenario);
  });

  it.each(['scenario', 'sequence'])(
    'names %s in the error when that parameter carries an unknown workload',
    async (param) => {
      const response = await GET(
        request(`/api/v1/views/calculator?model=DeepSeek-V4-Pro&${param}=16k/1k`),
      );
      expect(response.status).toBe(400);
      const body = await response.json();
      expect(body.param).toBe(param);
    },
  );

  it('interpolates each hardware group at the target (parity with interpolateForGPU)', async () => {
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k'),
    );
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.view).toBe('calculator');
    expect(body.apiVersion).toBe('v1');
    expect(body.generatedAt).toBe('2026-07-19');
    expect(body.params).toMatchObject({
      model: 'DeepSeek-V4-Pro',
      sequence: '1k/1k',
      precisions: ['fp4'],
      target: 35,
      mode: 'interactivity-to-throughput',
      costProvider: 'costh',
      costType: 'total',
      percentile: 'p90',
    });
    expect(body.count).toBe(1);

    const [entry] = body.hardware;
    expect(entry.hwKey).toBe('b300_sglang');
    expect(entry.clamped).toBe(false);
    expect(entry.value).toBeGreaterThan(900);
    expect(entry.value).toBeLessThan(1500);
    expect(entry.nearest.below).toMatchObject({ interactivity: 30, throughput: 1500 });
    expect(entry.nearest.above).toMatchObject({ interactivity: 50, throughput: 900 });
    expect(entry.fleet).toBeUndefined();

    const { grouped } = buildGpuGroups(toCalculatorBenchmarkRows(FIXTURE_ROWS, '1k/1k'), {
      sequence: Scenario.OneK_OneK,
      precisions: ['fp4'],
      percentile: Percentile.P90,
      tokenType: 'total',
      classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
    });
    const expected = interpolateForGPU(
      grouped.b300_sglang,
      35,
      'interactivity_to_throughput',
      'costh',
    );
    expect(expected).not.toBeNull();
    expect(entry.value).toBeCloseTo(expected!.value, 10);
    expect(entry.cost.total).toBeCloseTo(expected!.cost, 10);
    expect(entry.tpPerMw).toBeCloseTo(expected!.tpPerMw, 10);
    expect(entry.concurrency).toBe(expected!.concurrency);
  });

  describe('engine', () => {
    beforeEach(() => {
      mockGetLatestBenchmarks.mockResolvedValue([
        ...kimiCalculatorRows('b200', 'vllm', { spec_method: 'mtp' }),
        ...kimiCalculatorRows('h200', 'dynamo-sglang', { spec_method: 'draft_model' }),
        ...kimiCalculatorRows('mi355x', 'atom', { spec_method: 'mtp' }),
      ]);
      mockUnofficial.mockImplementation(() =>
        Response.json({
          benchmarks: [
            ...kimiCalculatorRows('b300', 'vllm', { run_url: ENGINE_RUN_URL }),
            ...kimiCalculatorRows('gb200', 'infera-sglang', { run_url: ENGINE_RUN_URL }),
          ],
          evaluations: [],
        }),
      );
    });

    it('defaults Kimi K3.1 Pro to the SGLang graph, official and overlay rows alike', async () => {
      expect(await engineHardwareFor('')).toEqual({
        status: 200,
        engine: 'sglang',
        param: undefined,
        hardware: ['gb200_infera-sglang', 'h200_dynamo-sglang_draft_model', 'mi355x_atom_mtp'],
      });
    });

    it('keeps only vLLM and other engines for engine=vllm', async () => {
      expect(await engineHardwareFor('&engine=vllm')).toEqual({
        status: 200,
        engine: 'vllm',
        param: undefined,
        hardware: ['b200_vllm_mtp', 'b300_vllm', 'mi355x_atom_mtp'],
      });
    });

    it('rejects an unknown engine', async () => {
      const result = await engineHardwareFor('&engine=trt');
      expect(result.status).toBe(400);
      expect(result.param).toBe('engine');
    });
  });

  describe('chipBasis', () => {
    const DISAGG_ROWS = [8, 16].map((conc) =>
      makeRow({
        hardware: 'gb300',
        framework: 'dynamo-sglang',
        disagg: true,
        is_multinode: true,
        num_prefill_gpu: 4,
        num_decode_gpu: 12,
        conc,
        metrics: {
          median_intvty: conc === 8 ? 50 : 30,
          tput_per_gpu: conc === 8 ? 900 : 1500,
          input_tput_per_gpu: conc === 8 ? 3000 : 5000,
          output_tput_per_gpu: conc === 8 ? 100 : 166,
        },
      }),
    );
    const view = async (query: string) => {
      mockGetLatestBenchmarks.mockResolvedValue(DISAGG_ROWS);
      const response = await GET(
        request(`/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&${query}`),
      );
      return { status: response.status, body: await response.json() };
    };

    it('defaults to pool and echoes the resolved basis', async () => {
      const { status, body } = await view('costType=output');
      expect(status).toBe(200);
      expect(body.params.chipBasis).toBe('pool');
    });

    it('rejects an unknown basis with the allowed values', async () => {
      const { status, body } = await view('chipBasis=decode');
      expect(status).toBe(400);
      expect(body.param).toBe('chipBasis');
      expect(body.allowed).toEqual(['pool', 'total']);
    });

    it.each(['pool', 'total'] as const)(
      'matches the dashboard calculator math on the %s basis',
      async (chipBasis) => {
        const { body } = await view(`costType=output&chipBasis=${chipBasis}`);
        expect(body.params.chipBasis).toBe(chipBasis);
        const [entry] = body.hardware;
        const { grouped } = buildGpuGroups(toCalculatorBenchmarkRows(DISAGG_ROWS, '1k/1k'), {
          sequence: Scenario.OneK_OneK,
          precisions: ['fp4'],
          percentile: Percentile.P90,
          tokenType: 'output',
          chipBasis,
          classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
        });
        const expected = interpolateForGPU(
          grouped[entry.hwKey],
          35,
          'interactivity_to_throughput',
          'costh',
        )!;
        expect(entry.outputThroughput).toBeCloseTo(expected.outputTputValue, 10);
        expect(entry.inputThroughput).toBeCloseTo(expected.inputTputValue, 10);
      },
    );

    it('divides output by every chip on the total basis', async () => {
      const poolView = await view('chipBasis=pool');
      const totalView = await view('chipBasis=total');
      const pool = poolView.body.hardware[0];
      const total = totalView.body.hardware[0];
      expect(total.outputThroughput).toBeCloseTo((pool.outputThroughput * 12) / 16, 9);
      expect(total.inputThroughput).toBeCloseTo((pool.inputThroughput * 4) / 16, 9);
      expect(total.value).toBeCloseTo(pool.value, 9);
    });
  });

  it('canonicalizes list params: gpu base key and full hwKey select the same group', async () => {
    const byBaseRes = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&gpus=B300'),
    );
    const byBase = await byBaseRes.json();
    const byFullKeyRes = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&gpus=b300_sglang'),
    );
    const byFullKey = await byFullKeyRes.json();
    expect(byBase.hardware).toEqual(byFullKey.hardware);
    expect(byBase.count).toBe(1);

    const filteredOutRes = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&gpus=mi355x'),
    );
    const filteredOut = await filteredOutRes.json();
    expect(filteredOut.count).toBe(0);
  });

  it('answers with FP4 and FP8 where the dashboard shows both by default', async () => {
    const chips = ['h100', 'h200', 'b200', 'b300', 'mi355x'];
    const agentic = {
      model: 'glm5.3flash',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
    };
    mockGetLatestBenchmarks.mockResolvedValue([
      ...chips.map((hardware) => makeRow({ ...agentic, hardware, precision: 'fp8' })),
      ...chips.slice(1).map((hardware) => makeRow({ ...agentic, hardware, precision: 'fp4' })),
    ]);
    const response = await GET(
      request('/api/v1/views/calculator?model=GLM-5.3-Flash&scenario=agentic-traces'),
    );
    const { params } = await response.json();
    expect(params.precisions).toEqual(['fp4', 'fp8']);
  });

  it.each([4, 5])(
    'keeps official FP4 and all %s overlay FP8 curves when precision is omitted',
    async (overlayCurveCount) => {
      const hardwares = ['h100', 'h200', 'b200', 'b300', 'mi355x'];
      const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456';
      mockGetLatestBenchmarks.mockResolvedValue(
        hardwares.slice(0, 4).map((hardware) => makeRow({ hardware })),
      );
      mockUnofficial.mockImplementation(() =>
        Response.json({
          benchmarks: hardwares.slice(0, overlayCurveCount).map((hardware) =>
            makeRow({
              hardware,
              precision: 'fp8',
              run_url: runUrl,
              metrics: {
                median_intvty: 50,
                tput_per_gpu: 1200,
                input_tput_per_gpu: 800,
                output_tput_per_gpu: 400,
              },
            }),
          ),
          evaluations: [],
        }),
      );
      const response = await GET(
        request(
          '/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&target=50&unofficialrun=456',
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.precisions).toEqual(['fp4', 'fp8']);
      expect(body.count).toBe(4 + overlayCurveCount);
      expect(
        body.hardware
          .map((row: { resultKey: string; value: number }) => [row.resultKey, row.value])
          .sort(),
      ).toEqual(
        [
          ...hardwares.slice(0, 4).map((hardware) => [`${hardware}_sglang__fp4`, 900]),
          ...hardwares
            .slice(0, overlayCurveCount)
            .map((hardware) => [`${runUrl}|${hardware}_sglang__fp8`, 1200]),
        ].sort(),
      );
    },
  );

  it('sizes a fleet per bar when mw is set', async () => {
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&mw=100'),
    );
    const body = await response.json();
    const [entry] = body.hardware;
    expect(entry.fleet).not.toBeNull();
    expect(entry.fleet.chips).toBeGreaterThan(0);
    expect(entry.fleet.totalTokPerSec).toBeCloseTo(entry.fleet.chips * entry.value, 6);
    expect(entry.fleet.concurrentUsers).toBeGreaterThan(0);
  });

  it('reports hardware with no rental rate as unpriced, never $0 or cap-eligible', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      ...FIXTURE_ROWS,
      ...FIXTURE_ROWS.map((row) => ({ ...row, hardware: 'sn50' })),
    ]);
    const rented = await pricedEntriesFor('costr');
    expect(rented.sn50.value).toBeGreaterThan(0);
    expect(rented.sn50.cost).toEqual({ total: null, input: null, output: null });
    expect(rented.sn50.fleet).toBeNull();
    expect(rented.sn50Cap).toMatchObject({
      maxInteractivity: null,
      throughput: null,
      concurrentUsers: null,
    });
    expect(rented.b300.cost.total ?? 0).toBeGreaterThan(0);
    expect(rented.b300.fleet?.costPerHour ?? 0).toBeGreaterThan(0);
    expect(rented.b300Cap.maxInteractivity).toBe(50);

    const owned = await pricedEntriesFor('costh');
    expect(owned.sn50.cost.total ?? 0).toBeGreaterThan(0);
    expect(owned.sn50.fleet?.costPerHour ?? 0).toBeGreaterThan(0);
    expect(owned.sn50Cap.maxInteractivity).toBe(50);
  });

  it('reads a target between a saturated run and the frontier from the best run', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({
        conc: 64,
        metrics: {
          median_intvty: 10,
          tput_per_gpu: 600,
          output_tput_per_gpu: 200,
          input_tput_per_gpu: 400,
        },
      }),
      ...FIXTURE_ROWS,
    ]);
    const entry = await fleetEntryAt(20);
    expect(entry).toMatchObject({
      value: 1500,
      clamped: false,
      nearest: { below: null, above: { interactivity: 30, throughput: 1500 } },
    });
    const atRun = await fleetEntryAt(30);
    expect(entry.fleet).toEqual(atRun.fleet);
  });
  it('supports throughput-to-interactivity mode', async () => {
    const response = await GET(
      request(
        '/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&mode=throughput-to-interactivity&target=1200',
      ),
    );
    const body = await response.json();
    const [entry] = body.hardware;
    expect(entry.value).toBeGreaterThan(30);
    expect(entry.value).toBeLessThan(50);
    expect(entry.clamped).toBe(false);
  });

  it('reports the cost-cap frontier when costcap is set', async () => {
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&costcap=1000'),
    );
    const body = await response.json();
    expect(body.costCap).toHaveLength(1);
    expect(body.costCap[0].maxInteractivity).toBe(50);
  });

  it('renders CSV when format=csv', async () => {
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&format=csv'),
    );
    expect(response.headers.get('Content-Type')).toContain('text/csv');
    const text = await response.text();
    const [header, firstRow] = text.split('\n');
    expect(header).toContain('hwKey');
    expect(firstRow).toContain('b300_sglang');
  });

  const RUN_URL = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456';
  const sourcedRows = FIXTURE_ROWS.map((row) => ({ ...row, run_url: RUN_URL }));

  it('describes the measured points behind each result as the tooltip does', async () => {
    mockGetLatestBenchmarks.mockResolvedValue(
      sourcedRows.map((row) => ({
        ...row,
        metrics: { ...row.metrics, theoretical_cache_hit_rate: 0.8 },
      })),
    );
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&target=40'),
    );
    const body = await response.json();
    const { grouped } = buildGpuGroups(toCalculatorBenchmarkRows(sourcedRows, '1k/1k'), {
      sequence: Scenario.OneK_OneK,
      precisions: ['fp4'],
      percentile: Percentile.P90,
      tokenType: 'total',
      classify: (hwKey) => ({ key: hwKey, meta: { hwKey } }),
    });
    const points = grouped.b300_sglang;
    const interpolated = interpolateForGPU(points, 40, 'interactivity_to_throughput', 'costh')!;
    interpolated.hwKey = 'b300_sglang';
    const source = {
      date: '2026-07-19',
      runId: 456,
      runUrl: RUN_URL,
      parallelism: getThroughputPointDetails(
        interpolated,
        {},
        'interactivity_to_throughput',
        'throughput',
        'total',
      ).summary.split(' · ')[0],
      disagg: false,
    };
    const [entry] = body.hardware;
    expect(entry).toMatchObject(source);
    expect(entry.nearest.below).toMatchObject({ ...source, precision: 'fp4', concurrency: 16 });
    expect(entry.nearest.above).toMatchObject({ ...source, precision: 'fp4', concurrency: 8 });
    expect(entry.theoreticalCacheHitRate).toBeCloseTo(0.8, 12);
    expect(body.interactivityRange).toEqual(measuredInteractivityRange(points));
  });

  it('keeps the interactivity range over every configuration when gpus narrows the rows', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      ...FIXTURE_ROWS,
      makeRow({ hardware: 'h200', metrics: { ...FIXTURE_ROWS[0].metrics, median_intvty: 90 } }),
    ]);
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&target=40&gpus=b300'),
    );
    const body = await response.json();
    expect(body.interactivityRange).toEqual({ min: 30, max: 90 });
    expect(body.hardware.map((entry: { hwKey: string }) => entry.hwKey)).toEqual(['b300_sglang']);

    mockGetLatestBenchmarks.mockResolvedValue([]);
    const empty = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&target=40'),
    );
    const emptyBody = await empty.json();
    expect(emptyBody.interactivityRange).toBeNull();
  });

  it('withholds the layout of a private preview but keeps its run', async () => {
    mockGetLatestBenchmarks.mockResolvedValue(
      sourcedRows.map((row) => ({ ...row, model: 'minimaxm4', disagg: true })),
    );
    const path = '/api/v1/views/calculator?model=MiniMax-M4&sequence=1k/1k&target=40&costcap=100';
    const response = await GET(request(path));
    const body = await response.json();
    const [entry] = body.hardware;
    expect(entry).toMatchObject({ runId: 456, parallelism: null, disagg: null });
    expect(entry.nearest.below).toMatchObject({ runId: 456, parallelism: null, disagg: null });
    expect(entry.nearest.above).toMatchObject({ runId: 456, parallelism: null, disagg: null });
    const csv = await GET(request(`${path}&format=csv`));
    const csvText = await csv.text();
    expect(csvText.trim().split(/\r?\n/u)[1].endsWith(`456,${RUN_URL},,`)).toBe(true);
  });

  it('exports the cost-cap rows with table=costCap', async () => {
    mockGetLatestBenchmarks.mockResolvedValue(sourcedRows);
    const path = '/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&target=40';
    const json = await GET(request(`${path}&costcap=100`));
    const { costCap } = await json.json();
    expect(costCap[0]).toMatchObject({ source: 'official', precision: 'fp4' });
    const csv = await GET(request(`${path}&costcap=100&format=csv&table=costCap`));
    const csvText = await csv.text();
    const [header, ...lines] = csvText.trim().split(/\r?\n/u);
    expect(header.split(',')).toEqual(Object.keys(costCap[0]));
    expect(lines).toHaveLength(costCap.length);

    const hardware = await GET(request(`${path}&format=csv`));
    const hardwareCsv = await hardware.text();
    expect(hardwareCsv.split(/\r?\n/u)[0].endsWith('date,runId,runUrl,parallelism,disagg')).toBe(
      true,
    );
    for (const query of ['&costcap=100&table=costCap', '&format=csv&table=costCap', '&table=x']) {
      const rejected = await GET(request(path + query));
      const rejectedBody = await rejected.json();
      expect(rejected.status).toBe(400);
      expect(rejectedBody.param).toBe('table');
    }
  });

  it('rejects a malformed runId and passes a numeric one to the query', async () => {
    const bad = await GET(request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&runId=abc'));
    expect(bad.status).toBe(400);
    const badBody = await bad.json();
    expect(badBody.param).toBe('runId');

    await GET(
      request(
        '/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k&date=2026-07-19&runId=123',
      ),
    );
    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      expect.anything(),
      expect.arrayContaining(['dsv4']),
      '123',
    );
  });

  it('returns 500 when the query fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetLatestBenchmarks.mockRejectedValueOnce(new Error('database unavailable'));
    const response = await GET(
      request('/api/v1/views/calculator?model=DeepSeek-V4-Pro&sequence=1k/1k'),
    );
    expect(response.status).toBe(500);
    expect(logged).toHaveBeenCalledWith(
      'Error building calculator view:',
      expect.objectContaining({ message: 'database unavailable' }),
    );
    logged.mockRestore();
  });
});
