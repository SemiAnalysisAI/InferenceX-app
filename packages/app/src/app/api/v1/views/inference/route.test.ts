import Ajv2020 from 'ajv/dist/2020';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';

import {
  benchmarkCurves,
  compareAt,
  readingsAt,
} from '@/components/inference/benchmark/benchmark-data';
import {
  POWERX_ROLES,
  powerXRolePools,
  resolvePowerXRole,
  type PowerXRole,
} from '@/components/inference/powerx/powerx-role';
import type { AggDataEntry } from '@/components/inference/types';
import {
  buildEqualServiceComparison,
  getEqualServiceSources,
} from '@/components/inference/utils/equal-service-comparison';
import { expandPowerCompareSeries } from '@/components/inference/utils/power-compare';
import {
  rankSystems,
  readCurveAt,
  relativeChange,
} from '@/components/inference/utils/system-readings';
import type { CurveReading } from '@/lib/views-api/curve-readings';
import {
  landingReadings,
  landingSnapshot,
  landingTestDate,
} from '@/components/landing/accelerator-data';
import { buildOpenApiDocument } from '@/lib/api/api-documentation';
import { transformBenchmarkRows } from '@/lib/benchmarks/benchmark-transform';
import { applyByUseMemoryCost } from '@/lib/benchmarks/memory-basis';
import { remapInferencePoint } from '@/lib/charts/chart-utils';
import { buildInferenceSeries } from '@/lib/views-api/series';
import { Scenario } from '@/lib/catalog/data-mappings';
import type { BenchmarkRow } from '@/lib/api/api';
import { overviewServingSeriesKey } from '@/lib/overview/overview-data';

const { mockGetLatestBenchmarks, mockGetBenchmarksForRun, mockUnofficialRun, mockGetDb } = {
  mockGetLatestBenchmarks: vi.fn(),
  mockGetBenchmarksForRun: vi.fn(),
  mockUnofficialRun: vi.fn(),
  mockGetDb: vi.fn(() => 'mock-sql'),
};

mock.module('@/app/api/unofficial-run/route', () => ({ GET: mockUnofficialRun }));

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: mockGetDb,
  FIXTURES_MODE: false,
}));

mock.module('@semianalysisai/inferencex-db/queries/benchmarks', () => ({
  getLatestBenchmarks: mockGetLatestBenchmarks,
  getBenchmarksForRun: mockGetBenchmarksForRun,
  getAllBenchmarksForHistory: vi.fn(),
}));

mock.module('@/lib/compare/compare-availability', () => ({
  getCachedAvailability: () => Promise.resolve([]),
}));

mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: (...args: unknown[]) => unknown) => fn,
  cachedDerivedData: (fn: (...args: unknown[]) => unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import { EQUAL_POOL_COUNTS } from '@/lib/testing/mixed-pools';

const { GET } = await import('./route');

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

interface RoleEntry {
  series: { hwKey: string; powerRole?: string; points: { x: number; y: number }[] }[];
}
/** Every drawn point as [hwKey, GPU pool, x, y]. */
const drawn = (entry: RoleEntry) =>
  entry.series.flatMap(({ hwKey, powerRole, points }) =>
    points.map(({ x, y }) => [hwKey, powerRole ?? null, x, y]),
  );
const drawnY = (entry: RoleEntry) => drawn(entry).map((point) => point[3]);
const sorted = (points: unknown[][]) => points.map(String).toSorted();
const viewsUrl = (params: string) => `/api/v1/views/inference?model=DeepSeek-R1-0528&${params}`;

async function getResponse(path: string, as: 'json' | 'text' = 'json') {
  const response = await GET(request(path));
  return as === 'json' ? response.json() : response.text();
}

let nextId = 1;

function makeRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: nextId++,
    hardware: 'h200',
    framework: 'trt',
    model: 'dsr1',
    precision: 'fp8',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 0,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 0,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'single_turn',
    offload_mode: 'off',
    isl: 8192,
    osl: 1024,
    conc: 64,
    image: 'img:1',
    metrics: {
      tput_per_gpu: 450.5,
      output_tput_per_gpu: 400.2,
      input_tput_per_gpu: 50.3,
      median_ttft: 0.15,
      p90_ttft: 0.3,
      median_tpot: 0.012,
      median_intvty: 12.5,
      median_itl: 0.011,
      median_e2el: 2.3,
    },
    date: '2026-03-01',
    run_url: 'https://github.com/org/repo/actions/runs/777',
    ...overrides,
  } as BenchmarkRow;
}

const power = {
  ...makeRow().metrics,
  power_valid: 1,
  power_metric_schema_version: 2,
  avg_power_w: 600,
  avg_total_gpu_power_w: 4800,
  joules_per_total_token: 0.5,
};
const idle = { idle_power_valid: 1, idle_avg_power_w: 150, idle_avg_total_gpu_power_w: 1200 };

const ROWS = [
  makeRow({ conc: 16, metrics: { ...makeRow().metrics, median_intvty: 40, tput_per_gpu: 200 } }),
  makeRow(),
  makeRow({ hardware: 'mi300x', framework: 'vllm', conc: 32 }),
];

beforeEach(() => {
  vi.clearAllMocks();
  mockGetLatestBenchmarks.mockResolvedValue(ROWS);
  mockGetBenchmarksForRun.mockResolvedValue(ROWS);
  mockUnofficialRun.mockImplementation(() => Response.json({ benchmarks: [], evaluations: [] }));
});

const kimiRow = (framework: string, spec_method: string, hardware: string) =>
  makeRow({ model: 'kimik3.1', framework, spec_method, hardware });

const seriesHardware = (series: { hwKey: string }[]) =>
  series.map((s) => s.hwKey.split('_')[0]).toSorted();

const agenticUrl = (params: string) =>
  `/api/v1/views/inference?model=DeepSeek-V4.1-Flash&sequence=agentic-traces&optimal=false&${params}`;
const agenticRow = (overrides: Partial<BenchmarkRow['metrics']> = {}) =>
  makeRow({
    model: 'dsv41flash',
    precision: 'fp4',
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 28,
    metrics: {
      tput_per_gpu: 1200,
      output_tput_per_gpu: 200,
      input_tput_per_gpu: 1000,
      theoretical_cache_hit_rate: 0.6,
      median_full_response_itl: 0.00775,
      p90_full_response_itl: 0.01509,
      p90_ttft: 1.25,
      p90_e2el: 18.5,
      ...overrides,
    },
  });
/** The page's points: transformBenchmarkRows, then the by-use repricing ChartDisplay applies. */
const pagePoint = (
  rows: BenchmarkRow[],
  tokenBasis: 'total' | 'uncached',
  memoryBasis: 'provisioned' | 'by-use' = 'provisioned',
) => {
  const points = transformBenchmarkRows(rows, 'p90', 'external', tokenBasis).chartData[0];
  return memoryBasis === 'by-use' ? applyByUseMemoryCost(points, 'external') : points;
};

describe('GET /api/v1/views/inference', () => {
  it('includes TPU7x on Qwen3.8 Flash Next unless the link selects FP4 alone', async () => {
    const rows = ['fp4', 'fp8'].flatMap((precision) =>
      ['b200', 'b300', 'gb200', precision === 'fp4' ? 'gb300' : 'tpuv7'].map((hardware) =>
        makeRow({
          model: 'qwen3.8next',
          hardware,
          precision,
          framework: 'vllm',
          benchmark_type: 'agentic_traces',
          isl: null,
          osl: null,
          metrics: { tput_per_gpu: 1000, p90_intvty: 100, p90_itl: 0.01 },
        }),
      ),
    );
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    const path =
      '/api/v1/views/inference?model=Qwen3.8-Flash-Next&scenario=agentic-traces&metric=tpPerGpu';
    const defaults = await getResponse(path);
    expect(defaults.params.precisions).toEqual(['fp4', 'fp8']);
    expect(seriesHardware(defaults.series)).toContain('tpuv7');
    const explicit = await getResponse(`${path}&precisions=fp4`);
    expect(explicit.params.precisions).toEqual(['fp4']);
    expect(seriesHardware(explicit.series)).not.toContain('tpuv7');
  });

  it('filters A100 overlays and uses the dashboard ownership rate', async () => {
    const a100 = makeRow({
      hardware: 'a100',
      framework: 'vllm',
      model: 'dsv41flash',
      precision: 'fp4',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 28,
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/42940055863',
      metrics: {
        tput_per_gpu: 21089.85878,
        output_tput_per_gpu: 135.93515,
        median_full_response_itl: 0.00775,
        p90_full_response_itl: 0.01509,
      },
    });
    mockGetLatestBenchmarks.mockResolvedValue([]);
    mockUnofficialRun.mockImplementation(() =>
      Response.json({ benchmarks: [a100, { ...a100, hardware: 'h100' }], evaluations: [] }),
    );
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-V4.1-Flash&sequence=agentic-traces&metric=tokensPerDollarH&gpus=a100&optimal=false&unofficialrun=42940055863',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.overlays).toHaveLength(1);
    expect(body.overlays[0].series).toHaveLength(1);
    expect(body.overlays[0].series[0].hwKey).toBe('a100_vllm');
    expect(body.overlays[0].series[0].points[0].y).toBeCloseTo((21089.85878 * 3600) / 0.78);
  });

  it('writes the per-query weight source into the CSV beside the P90', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({
        active_token_weight_source: 'uniform_share',
        metrics: {
          ...makeRow().metrics,
          avg_power_w: 500,
          power_valid: 1,
          power_metric_schema_version: 2,
          joules_per_successful_query: 3600,
          active_token_joules_per_query_p50: 1800,
          active_token_joules_per_query_p90: 7200,
          active_token_request_count: 40,
        },
      }),
    ]);
    const response = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredP90WhPerSuccessfulQuery&format=csv',
      ),
    );
    const csv = await response.text();
    const [header, line] = csv.trim().split('\r\n');
    const columns = header.split(',');
    const values = line.split(',');
    expect(values[columns.indexOf('queryWeightSource')]).toBe('uniform_share');
    expect(values[columns.indexOf('metric_queryRequestCount')]).toBe('40');
  });

  it('keeps unavailable all-in table rows in official, compared and unofficial scopes and CSV', async () => {
    const untiled = makeRow({
      hardware: 'gb200',
      metrics: {
        ...makeRow().metrics,
        avg_power_w: 500,
        avg_total_gpu_power_w: 4000,
        power_valid: 1,
        power_metric_schema_version: 2,
      },
    });
    const historical = { ...untiled, id: 998, date: '2026-02-28' };
    const unofficial = {
      ...untiled,
      id: 999,
      run_url: 'https://github.com/org/repo/actions/runs/999',
    };
    mockGetLatestBenchmarks.mockImplementation((_db, _models, date) =>
      Promise.resolve(date === historical.date ? [historical] : [untiled]),
    );
    mockUnofficialRun.mockImplementation(() =>
      Response.json({ benchmarks: [unofficial], evaluations: [] }),
    );
    const query =
      '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=utilityModeledWatts&best=false&optimal=true&dates=2026-02-28&unofficialrun=999';
    const response = await GET(request(query));
    const body = await response.json();
    expect(response.status).toBe(200);
    for (const [scope, id] of [
      [body, untiled.id],
      [body.comparisons[0], historical.id],
      [body.overlays[0], unofficial.id],
    ]) {
      expect(scope.series).toEqual([]);
      expect(scope.count).toBe(0);
      expect(scope.tableRows).toMatchObject([
        {
          id,
          y: null,
          measuredGpuWatts: 500,
          status: 'unavailable',
          unavailableReason: 'topology',
        },
      ]);
      expect(scope).not.toHaveProperty('observedPoints');
    }
    expect(body.comparisons[0].tableRows[0].date).toBe(historical.date);
    expect(body.overlays[0].tableRows[0].runId).toBe(999);

    const csvResponse = await GET(request(`${query}&format=csv`));
    const csv = await csvResponse.text();
    const [header, ...lines] = csv.trim().split('\r\n');
    const columns = header.split(',');
    expect(lines).toHaveLength(3);
    for (const line of lines) {
      const values = line.split(',');
      expect(values[columns.indexOf('y')]).toBe('');
      expect(values[columns.indexOf('measuredGpuWatts')]).toBe('500');
      expect(values[columns.indexOf('unavailableReason')]).toBe('topology');
    }
  });

  it('compares stitched observations before frontier pruning and preserves each producer endpoint', async () => {
    const rows = ['h200', 'mi300x'].flatMap((hardware, index) =>
      [20, 60].map((x, position) =>
        makeRow({
          hardware,
          conc: position + 1,
          curve_workflow_run_id: 900,
          curve_date: '2026-03-02',
          date: position === 0 ? '2026-03-01' : '2026-03-02',
          run_url: `https://github.com/org/repo/actions/runs/${777 + position}`,
          power_audit: {
            producer_sha: `producer-${position}`,
            exporter_image_sha256: `exporter-${position}`,
          },
          metrics: {
            ...makeRow().metrics,
            median_intvty: x,
            avg_power_w: 200 + 200 * position + 50 * index,
            output_tput_per_gpu: 100 + 100 * position + 50 * index,
            joules_per_output_token: 4 - 2 * position - index,
            power_valid: 1,
            power_metric_schema_version: 2,
          },
        }),
      ),
    );
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    const projected = buildInferenceSeries(rows, {
      sequence: Scenario.EightK_OneK,
      percentile: 'p90',
      precisions: ['fp8'],
      metricConfigKey: 'y_measuredAvgPower',
      xmode: 'interactivity',
      xmetric: 'p90_ttft',
      gpus: [],
      quickFilters: { vendors: [], frameworks: [], deployment: [], spec: [], power: [] },
      optimal: true,
      best: true,
    });
    const sources = getEqualServiceSources(projected.observedPoints);
    const expected = buildEqualServiceComparison(projected.observedPoints, {
      baseline: sources[0].key,
      comparator: sources[1].key,
      target: 40,
      xField: 'median_intvty',
    });
    const response = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredAvgPower&serviceCompare=true&serviceTarget=40',
      ),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.serviceSources).toHaveLength(2);
    expect(body.serviceSources).toEqual(sources);
    expect(body.equalServiceComparison.metrics.meanWattsPerGpu.changePercent).toBeCloseTo(100 / 6);
    expect(body.equalServiceComparison.metrics.outputTokensPerSecond.changePercent).toBeCloseTo(
      100 / 3,
    );
    expect(body.equalServiceComparison.metrics.joulesPerOutputToken.changePercent).toBeCloseTo(
      -100 / 3,
    );
    for (const [metric, values] of Object.entries(expected.metrics)) {
      expect(body.equalServiceComparison.metrics[metric].changePercent).toBe(values.changePercent);
      expect(body.equalServiceComparison.metrics[metric].baseline.value).toBe(
        values.baseline?.value,
      );
    }
    expect(
      body.equalServiceComparison.metrics.meanWattsPerGpu.baseline.endpoints.map(
        (endpoint: { point: { id: number } }) => endpoint.point.id,
      ),
    ).toEqual(rows.slice(0, 2).map((row) => row.id));
    expect(
      body.equalServiceComparison.metrics.meanWattsPerGpu.baseline.endpoints.map(
        (endpoint: { point: { runUrl: string } }) => endpoint.point.runUrl,
      ),
    ).toEqual(rows.slice(0, 2).map((row) => row.run_url));
    expect(body.matchedConcurrency.rows).toMatchObject([
      { concurrency: 1, baseline: { status: 'observed' }, comparator: { status: 'observed' } },
      { concurrency: 2, baseline: { status: 'observed' }, comparator: { status: 'observed' } },
    ]);
    expect(body).not.toHaveProperty('observedPoints');
    expect(body.equalServiceCurve).toHaveLength(2);
  });

  it('includes unofficial sources and validated role shares using one output-token denominator', async () => {
    const row = makeRow({
      hardware: 'gb200',
      framework: 'trt',
      disagg: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 4,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      metrics: {
        ...makeRow().metrics,
        avg_power_w: 400,
        power_valid: 1,
        power_metric_schema_version: 2,
        joules_per_input_token: 1,
        joules_per_output_token: 8,
        prefill_joules_per_input_token: 0.4,
        decode_joules_per_output_token: 4.8,
      },
    });
    mockGetLatestBenchmarks.mockResolvedValue([row]);
    mockUnofficialRun.mockImplementation(() =>
      Response.json({
        benchmarks: [{ ...row, id: 999, run_url: 'https://github.com/org/repo/actions/runs/999' }],
        evaluations: [],
      }),
    );
    const response = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredAvgPower&serviceCompare=true&roleShare=true&unofficialrun=999',
      ),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.serviceSources).toHaveLength(2);
    expect(body.roleEnergyShares).toHaveLength(2);
    expect(
      body.roleEnergyShares
        .map((item: { point: { id: number } }) => item.point.id)
        .sort((a: number, b: number) => a - b),
    ).toEqual([row.id, 999].sort((a, b) => a - b));
    for (const share of body.roleEnergyShares) {
      expect(share).toMatchObject({
        prefill: 3.2,
        decode: 4.8,
        total: 8,
        prefillShare: 40,
        decodeShare: 60,
      });
    }
    expect(body.overlays[0]).not.toHaveProperty('observedPoints');
  });

  describe('GPU role', () => {
    const POWER = {
      ...makeRow().metrics,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 900,
      p90_power_w: 1080,
      joules_per_output_token: 4,
      joules_per_input_token: 0.5,
      joules_per_total_token: 0.45,
    };
    // A disaggregated GB200 with pool telemetry and an aggregated MI355X (every GPU does both).
    const disagg = makeRow({
      hardware: 'gb200',
      framework: 'dynamo-sglang',
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 12,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      metrics: {
        ...POWER,
        prefill_avg_power_w: 700,
        decode_avg_power_w: 960,
        prefill_joules_per_input_token: 0.2,
        // Reconstructed prefill J/output = 0.2 × (4 ÷ 0.5) = 1.6, so 1.6 + 2.4 = 4.
        decode_joules_per_output_token: 2.4,
      },
    });
    const aggregated = makeRow({ hardware: 'mi355x', framework: 'sglang', metrics: POWER });
    beforeEach(() => mockGetLatestBenchmarks.mockResolvedValue([disagg, aggregated]));

    /** The page's path: remap, pin the role's metric, expand per pool, keep the role's pools. */
    function pagePoints(metric: string, role: PowerXRole, xField: string) {
      const selection = resolvePowerXRole({ metric, compare: 'none' }, role);
      const key = selection.metric.slice(2) as Parameters<typeof remapInferencePoint>[1];
      const pools = new Set<string>(powerXRolePools(role));
      const remapped = transformBenchmarkRows([disagg, aggregated], 'p90')
        .chartData[0].filter((point) => key in point)
        .map((point) => remapInferencePoint(point, key, xField as keyof AggDataEntry));
      return expandPowerCompareSeries(remapped, selection.metric, selection.compare)
        .filter((point) =>
          role === 'all' ? !point.powerVariant : pools.has(point.powerVariant?.id ?? ''),
        )
        .map((point) => [point.hwKey, point.powerVariant?.id ?? null, point.x, point.y]);
    }

    it.each(
      [
        'y_measuredJPerOutputToken',
        'y_measuredJPerTotalToken',
        'y_measuredJPerInputToken',
        'y_measuredAvgPower',
        'y_measuredP90Power',
        'y_measuredPowerPercentTdp',
      ].flatMap((metric) => POWERX_ROLES.map((role) => [metric, role] as const)),
    )('draws the same points as the page for %s under role=%s', async (metric, role) => {
      const body = await getResponse(viewsUrl(`metric=${metric}&role=${role}`));
      expect(drawn(body).length).toBeGreaterThan(0);
      expect(sorted(drawn(body))).toEqual(sorted(pagePoints(metric, role, body.xAxis.field)));
      // The aggregated MI355X row is listed under a role, never drawn as a 0 W / 0 J pool.
      if (role !== 'all') {
        expect(body.roleAggregated).toMatchObject([
          { hwKey: 'mi355x_sglang', reason: 'aggregated' },
        ]);
      }
    });

    it('leaves GPU-role views as measured below 100% utilization', async () => {
      const withIdle = makeRow({
        ...disagg,
        id: 9001,
        conc: 16,
        metrics: {
          ...disagg.metrics,
          median_intvty: 40,
          idle_power_valid: 1,
          idle_avg_power_w: 225,
          idle_avg_total_gpu_power_w: 225 * 16,
        },
      });
      mockGetLatestBenchmarks.mockResolvedValue([withIdle, disagg, aggregated]);
      for (const role of ['prefill', 'decode', 'split']) {
        const url = viewsUrl(
          `metric=y_measuredJPerOutputToken&role=${role}&optimal=false&best=false`,
        );
        const half = await getResponse(`${url}&utilization=50`);
        expect(sorted(drawn(half))).toEqual(sorted(drawn(await getResponse(url))));
        expect(half.hiddenByUtilization).toBe(0);
      }
    });

    it('pins and echoes the metric for official and overlay rows, rewrites old role metrics and rejects bad roles', async () => {
      mockUnofficialRun.mockImplementation(() =>
        Response.json({
          benchmarks: [
            { ...disagg, id: 991, run_url: 'https://github.com/org/repo/actions/runs/991' },
            { ...aggregated, id: 992, run_url: 'https://github.com/org/repo/actions/runs/991' },
          ],
          evaluations: [],
        }),
      );
      const body = await getResponse(
        viewsUrl('metric=y_measuredJPerTotalToken&role=split&unofficialrun=991'),
      );
      // Per total token has no pools: a role pins J per output token, so prefill + decode = 4.
      expect(body.params).toMatchObject({ role: 'split', metric: 'y_measuredJPerOutputToken' });
      expect(drawn(body).map(([hwKey, pool, , y]) => [hwKey, pool, y])).toEqual([
        ['gb200_dynamo-sglang', 'prefill', 1.6],
        ['gb200_dynamo-sglang', 'decode', 2.4],
      ]);
      // Two pool series, one chip.
      expect(body.hardware.map((entry: { key: string }) => entry.key)).toEqual([
        'gb200_dynamo-sglang',
      ]);
      expect(drawn(body.overlays[0])).toEqual(drawn(body));
      expect(body.overlays[0].roleAggregated).toMatchObject([{ hwKey: 'mi355x_sglang' }]);

      const legacy = await getResponse(viewsUrl('metric=y_measuredDecodeAvgPower'));
      expect(legacy.params).toMatchObject({ role: 'decode', metric: 'y_measuredAvgPower' });
      expect(drawn(legacy).map(([, pool, , y]) => [pool, y])).toEqual([['decode', 960]]);

      const csv = await getResponse(
        viewsUrl('metric=measuredAvgPower&role=prefill&format=csv'),
        'text',
      );
      const [header, line] = csv.trim().split(/\r?\n/u);
      expect(line.split(',')[header.split(',').indexOf('powerRole')]).toBe('prefill');

      for (const params of ['role=roles', 'role=prefill&metric=y_tpPerGpu']) {
        const invalid = await GET(request(viewsUrl(params)));
        expect(invalid.status).toBe(400);
        const error = await invalid.json();
        expect(error.param).toBe('role');
      }
    });

    it('draws All GPUs under the requested metric when no official or overlay row has pool telemetry', async () => {
      mockGetLatestBenchmarks.mockResolvedValue([aggregated]);
      const url = viewsUrl('metric=y_measuredJPerTotalToken&role=decode');
      const body = await getResponse(url);
      expect(body.params).toMatchObject({ role: 'all', metric: 'y_measuredJPerTotalToken' });
      expect(drawn(body).map(([hwKey, pool, , y]) => [hwKey, pool, y])).toEqual([
        ['mi355x_sglang', null, 0.45],
      ]);
      expect(body).not.toHaveProperty('roleAggregated');

      // One unofficial-run row that splits keeps the role for every scope, as on the page.
      mockUnofficialRun.mockImplementation(() =>
        Response.json({
          benchmarks: [
            { ...disagg, id: 991, run_url: 'https://github.com/org/repo/actions/runs/991' },
          ],
          evaluations: [],
        }),
      );
      const split = await getResponse(`${url}&unofficialrun=991`);
      expect(split.params).toMatchObject({ role: 'decode', metric: 'y_measuredJPerOutputToken' });
      expect(drawn(split)).toEqual([]);
      expect(split.roleAggregated).toMatchObject([{ hwKey: 'mi355x_sglang' }]);
      expect(drawn(split.overlays[0]).map(([hwKey, pool, , y]) => [hwKey, pool, y])).toEqual([
        ['gb200_dynamo-sglang', 'decode', 2.4],
      ]);
      expect(split.overlays[0]).not.toHaveProperty('roleSplit');
    });
  });

  it('applies chipBasis to official and unofficial disaggregated rows and rejects unknown values', async () => {
    const row = makeRow({
      hardware: 'gb200',
      framework: 'trt',
      disagg: true,
      is_multinode: true,
      num_prefill_gpu: 4,
      num_decode_gpu: 12,
      prefill_num_workers: 1,
      decode_num_workers: 1,
      metrics: { ...makeRow().metrics, output_tput_per_gpu: 160, input_tput_per_gpu: 1200 },
    });
    mockGetLatestBenchmarks.mockResolvedValue([row]);
    mockUnofficialRun.mockImplementation(() =>
      Response.json({
        benchmarks: [{ ...row, id: 999, run_url: 'https://github.com/org/repo/actions/runs/999' }],
        evaluations: [],
      }),
    );
    const outputY = async (chipBasis?: string) => {
      const query = chipBasis ? `&chipBasis=${chipBasis}` : '';
      const response = await GET(
        request(
          `/api/v1/views/inference?model=DeepSeek-R1-0528&metric=outputTputPerGpu&unofficialrun=999${query}`,
        ),
      );
      const body = await response.json();
      return {
        params: body.params,
        official: body.series[0].points[0].y as number,
        overlay: body.overlays[0].series[0].points[0].y as number,
      };
    };
    const pool = await outputY();
    expect(pool.params.chipBasis).toBe('pool');
    expect(pool.official).toBe(160);
    expect(pool.overlay).toBe(160);
    const total = await outputY('total');
    expect(total.params.chipBasis).toBe('total');
    expect(total.official).toBeCloseTo((160 * 12) / 16, 9);
    expect(total.overlay).toBeCloseTo((160 * 12) / 16, 9);

    const invalid = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&chipBasis=decode'),
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json();
    expect(invalidBody.param).toBe('chipBasis');
  });

  it('plots only the selected engine’s rows plus other engines’ rows, for official and overlay data', async () => {
    const rows = [
      kimiRow('vllm', 'mtp', 'b300'),
      kimiRow('dynamo-sglang', 'draft_model', 'mi355x'),
      kimiRow('vllm', 'none', 'h200'),
      kimiRow('atom', 'none', 'h100'),
    ];
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    mockUnofficialRun.mockImplementation(() =>
      Response.json({
        benchmarks: rows.map((row) => ({
          ...row,
          id: row.id + 1000,
          run_url: 'https://github.com/org/repo/actions/runs/999',
        })),
        evaluations: [],
      }),
    );
    const hardware = async (query: string) => {
      const response = await GET(
        request(
          `/api/v1/views/inference?model=Kimi-K3.1-Pro&sequence=8k/1k&unofficialrun=999${query}`,
        ),
      );
      const body = await response.json();
      return {
        engine: body.params.engine,
        official: seriesHardware(body.series),
        overlay: seriesHardware(body.overlays[0].series),
      };
    };
    expect(await hardware('')).toEqual({
      engine: 'sglang',
      official: ['h100', 'mi355x'],
      overlay: ['h100', 'mi355x'],
    });
    expect(await hardware('&engine=vllm')).toEqual({
      engine: 'vllm',
      official: ['b300', 'h100', 'h200'],
      overlay: ['b300', 'h100', 'h200'],
    });
    const invalid = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&engine=vllm'),
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json();
    expect(invalidBody.param).toBe('engine');
  });

  it('resolves the fixed-sequence statistic and rejects unknown values', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({ metrics: { ...makeRow().metrics, mean_tpot: 0.025, mean_intvty: 99 } }),
    ]);
    const response = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&xstat=mean'),
    );
    const body = await response.json();
    expect(body.params.xstat).toBe('mean');
    expect(body.xAxis).toMatchObject({ field: 'mean_tpot_intvty', statistic: 'mean' });
    expect(body.series[0].points[0].x).toBe(40);
    const invalid = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&xstat=average'),
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json();
    expect(invalidBody.param).toBe('xstat');
  });

  it('defaults Qwen to E2EL and newer GPUs for throughput, but includes every GPU for PowerX', async () => {
    const hardware = ['mi300x', 'mi325x', 'h100', 'h200', 'mi355x', 'b200'];
    mockGetLatestBenchmarks.mockResolvedValue(
      hardware.map((gpu) =>
        makeRow({ model: 'qwen3.5', hardware: gpu, framework: 'sglang', metrics: power }),
      ),
    );
    const url = '/api/v1/views/inference?model=Qwen-3.5-397B-A17B&metric=tpPerGpu';
    const defaultResponse = await GET(request(url));
    const defaults = await defaultResponse.json();
    expect(defaults.params.xmode).toBe('e2e');
    expect(defaults.xAxis.field).toBe('median_e2el');
    expect(defaults.series.map((series: { gpu: string }) => series.gpu).sort()).toEqual([
      'b200',
      'mi355x',
    ]);

    const overriddenResponse = await GET(request(`${url}&xmode=interactivity&gpus=h100,h200`));
    const overridden = await overriddenResponse.json();
    expect(overridden.params.xmode).toBe('interactivity');
    expect(overridden.series.map((series: { gpu: string }) => series.gpu).sort()).toEqual([
      'h100',
      'h200',
    ]);

    const allResponse = await GET(request(`${url}&gpus=`));
    const all = await allResponse.json();
    expect(all.series.map((series: { gpu: string }) => series.gpu).sort()).toEqual(
      hardware.toSorted(),
    );
    const energy = await getResponse(
      '/api/v1/views/inference?model=Qwen-3.5-397B-A17B&metric=measuredJPerTotalToken',
    );
    expect(seriesHardware(energy.series)).toEqual(hardware.toSorted());
  });

  it('defaults Qwen to the cross-framework winner while best=false keeps both engines', async () => {
    const rows = ['vllm', 'sglang'].flatMap((framework) =>
      [16, 64].map((conc) =>
        makeRow({
          model: 'qwen3.5',
          framework,
          hardware: 'b200',
          conc,
          metrics: {
            ...makeRow().metrics,
            median_intvty: conc === 16 ? 40 : 20,
            tput_per_gpu: (framework === 'sglang' ? 400 : 200) + conc,
          },
        }),
      ),
    );
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    const url = '/api/v1/views/inference?model=Qwen-3.5-397B-A17B&metric=tpPerGpu';
    const bestResponse = await GET(request(url));
    expect(bestResponse.status).toBe(200);
    const best = await bestResponse.json();
    expect(best.params.best).toBe(true);
    expect(best.series.map((series: { framework: string }) => series.framework)).toEqual([
      'sglang',
    ]);
    const allResponse = await GET(request(`${url}&best=false`));
    expect(allResponse.status).toBe(200);
    const all = await allResponse.json();
    expect(all.series.map((series: { framework: string }) => series.framework).sort()).toEqual([
      'sglang',
      'vllm',
    ]);
    expect(
      all.series.find((series: { framework: string }) => series.framework === 'sglang'),
    ).toEqual(best.series[0]);
  });
  it('returns chart-ready series with resolved params for the default selection', async () => {
    const res = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu'),
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(mockGetLatestBenchmarks).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      undefined,
      undefined,
      undefined,
    );
    expect(body.view).toBe('inference');
    expect(body.apiVersion).toBe('v1');
    expect(body.params).toMatchObject({
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      metric: 'y_tpPerGpu',
      xmode: 'interactivity',
      xmetric: 'p90_ttft',
      percentile: 'p90',
      precisions: ['fp8'],
      optimal: true,
      best: true,
      format: 'json',
    });

    expect(body.series).toHaveLength(2);
    expect(body.count).toBe(3);
    expect(body.metric.configKey).toBe('y_tpPerGpu');
    expect(body.xAxis.field).toBe('median_intvty');
    const h200 = body.series.find((s: { gpu: string }) => s.gpu === 'h200');
    expect(h200.points).toHaveLength(2);
    expect(h200.points[0].runId).toBe(777);
  });

  it.each([
    ['Muse-Spark-Open', 'musespark'],
    ['GLM-5.3-Flash', 'glm5.3flash'],
  ])('accepts %s without fabricating published results', async (model, dbKey) => {
    mockGetLatestBenchmarks.mockResolvedValue([]);
    const res = await GET(
      request(`/api/v1/views/inference?model=${model}&scenario=agentic-traces`),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.model).toBe(model);
    expect(body.params.sequence).toBe('agentic-traces');
    expect(body.params.scenario).toBe('agentic-traces');
    expect(body.series).toEqual([]);
    expect(body.count).toBe(0);
    expect(mockGetLatestBenchmarks.mock.calls[0][1]).toEqual([dbKey]);
  });

  it('rejects unknown models and bad enums with a 400 and allowed values', async () => {
    const badModel = await GET(request('/api/v1/views/inference?model=NotAModel'));
    expect(badModel.status).toBe(400);
    const badModelBody = await badModel.json();
    expect(badModelBody.param).toBe('model');

    const badMode = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&xmode=bogus'),
    );
    expect(badMode.status).toBe(400);
    const body = await badMode.json();
    expect(body.param).toBe('xmode');
    expect(body.allowed).toContain('interactivity');
  });

  it('scales energy to utilization from the idle window, counting the points it hides', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({ conc: 16, metrics: { ...power, ...idle, median_intvty: 40 } }),
      makeRow({ conc: 64, metrics: power }),
    ]);
    const url = viewsUrl('metric=measuredJPerTotalToken&optimal=false&best=false');
    const asMeasured = await getResponse(url);
    expect(asMeasured.params.utilization).toBe(100);
    expect(asMeasured).not.toHaveProperty('hiddenByUtilization');
    expect(drawnY(asMeasured)).toEqual([0.5, 0.5]);

    const half = await getResponse(`${url}&utilization=50`);
    expect(half.params.utilization).toBe(50);
    expect(half.hiddenByUtilization).toBe(1);
    expect(drawnY(half)).toEqual([0.625]);

    const frontierUrl = viewsUrl('metric=measuredJPerTotalToken&optimal=true&best=false');
    const frontier = await getResponse(frontierUrl);
    const frontierHalf = await getResponse(`${frontierUrl}&utilization=50`);
    expect(drawnY(frontier)).toEqual([0.5]);
    expect(frontierHalf.hiddenByUtilization).toBe(0);

    const halfCsv: string = await getResponse(`${url}&utilization=50&format=csv`, 'text');
    const [csvHeader, csvRow] = halfCsv.trim().split('\r\n');
    const cell = (name: string) => csvRow.split(',')[csvHeader.split(',').indexOf(name)];
    expect([cell('utilization'), cell('hiddenByUtilization')]).toEqual(['50', '1']);
    expect(await getResponse(`${url}&format=csv`, 'text')).not.toContain('hiddenByUtilization');

    for (const bad of ['5', '101']) {
      const response = await GET(request(`${url}&utilization=${bad}`));
      const body = await response.json();
      expect(response.status).toBe(400);
      expect(body.param).toBe('utilization');
    }
  });

  it('counts each point utilization hides once, in JSON and CSV', async () => {
    const url = viewsUrl('metric=measuredJPerTotalToken&optimal=false&best=false&utilization=50');
    mockGetLatestBenchmarks.mockResolvedValue([makeRow({ metrics: power })]);
    const csv: string = await getResponse(`${url}&format=csv`, 'text');
    const [header, row] = csv.trim().split('\r\n');
    expect(row?.split(',')[header.split(',').indexOf('hiddenByUtilization')]).toBe('1');
    mockUnofficialRun.mockImplementation(() =>
      Response.json({
        benchmarks: [
          { metrics: { ...power, ...idle }, recipe_fingerprint: 'a' },
          { metrics: power, recipe_fingerprint: 'b' },
        ].map((recipe) =>
          makeRow({ ...recipe, id: 0, run_url: 'https://github.com/org/repo/actions/runs/991' }),
        ),
        evaluations: [],
      }),
    );
    const body = await getResponse(`${url}&unofficialrun=991`);
    expect([drawnY(body.overlays[0]), body.overlays[0].hiddenByUtilization]).toEqual([[0.625], 1]);
  });

  it('keeps the watts panels as measured below 100% utilization', async () => {
    const watts = {
      ...makeRow().metrics,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 900,
      p90_power_w: 1080,
      avg_total_gpu_power_w: 900 * 8,
      joules_per_total_token: 0.45,
    };
    const idle225 = {
      idle_power_valid: 1,
      idle_avg_power_w: 225,
      idle_avg_total_gpu_power_w: 1800,
    };
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({ conc: 16, metrics: { ...watts, ...idle225, median_intvty: 40 } }),
      makeRow({ conc: 64, metrics: { ...watts, ...idle225 } }),
      makeRow({ hardware: 'mi300x', framework: 'vllm', conc: 32, metrics: watts }),
      makeRow({
        hardware: 'mi300x',
        framework: 'vllm',
        conc: 8,
        metrics: { ...watts, median_intvty: 60 },
      }),
    ]);
    const url = viewsUrl(
      'metric=measuredJPerTotalToken&optimal=false&best=false&headroom=true&powerFit=true',
    );
    const full = await getResponse(url);
    const half = await getResponse(`${url}&utilization=50`);
    expect(half.hiddenByUtilization).toBe(2);
    expect(full.headroom.rows.map((row: { hwKey: string }) => row.hwKey)).toEqual([
      'h200_trt',
      'mi300x_vllm',
    ]);
    expect(half.headroom).toEqual(full.headroom);
    expect(half.powerFits).toEqual(full.powerFits);
  });

  it('resolves e2e-normalized-interactivity to the interactivity chart', async () => {
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&xmode=e2e-normalized-interactivity',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.xmode).toBe('interactivity');
    expect(body.xAxis.mode).toBe('interactivity');
  });

  it('plots e2e-normalized-interactivity from the agentic rows that report it', async () => {
    const row = makeRow({
      model: 'dsv41flash',
      precision: 'fp4',
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      conc: 28,
      metrics: {
        tput_per_gpu: 21089.85878,
        output_tput_per_gpu: 135.93515,
        median_full_response_itl: 0.00775,
        p90_full_response_itl: 0.01509,
      },
    });
    mockGetLatestBenchmarks.mockResolvedValue([
      { ...row, metrics: { ...row.metrics, p75_e2e_norm_intvty: 40, p90_e2e_norm_intvty: 30 } },
      { ...row, id: row.id + 1, conc: 32 },
    ]);
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-V4.1-Flash&sequence=agentic-traces&metric=tpPerGpu&optimal=false&allPoints=true&xmode=e2e-normalized-interactivity',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.xAxis).toMatchObject({
      mode: 'e2e-normalized-interactivity',
      field: 'p90_e2e_norm_intvty',
      label: 'P90 E2E Normalized Interactivity (tok/s/user)',
    });
    expect(drawn(body).map((point) => point[2])).toEqual([30]);
  });

  it('fetches an exact run snapshot when runId is given', async () => {
    const res = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&runId=99'),
    );
    expect(res.status).toBe(200);
    expect(mockGetBenchmarksForRun).toHaveBeenCalledWith('mock-sql', ['dsr1'], '99');
    expect(mockGetLatestBenchmarks).not.toHaveBeenCalled();
    const resBody = await res.json();
    expect(resBody.params.runId).toBe('99');
  });

  it('keeps measured-power boundaries separate for official and unofficial runs', async () => {
    const sweep = [
      { conc: 1, interactivity: 100, watts: 250 },
      { conc: 8, interactivity: 50, watts: 500 },
      { conc: 32, interactivity: 25, watts: 450 },
    ];
    const official = sweep.map(({ conc, interactivity, watts }, index) =>
      makeRow({
        id: 100 + index,
        conc,
        metrics: { ...makeRow().metrics, median_intvty: interactivity, avg_power_w: watts },
      }),
    );
    const runUrl = 'https://github.com/org/repo/actions/runs/888/attempts/1';
    const overlay = official.map((row, index) => ({
      ...row,
      id: 200 + index,
      run_url: runUrl,
      metrics: { ...row.metrics, avg_power_w: row.metrics.avg_power_w * 2 },
    }));
    mockGetLatestBenchmarks.mockResolvedValue(official);
    mockUnofficialRun.mockImplementation(() =>
      Response.json({ benchmarks: overlay, evaluations: [] }),
    );

    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredAvgPower&optimal=true&unofficialrun=888',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.optimal).toBe(true);
    expect(body.count).toBe(2);
    expect(body.frontier).toEqual({ direction: 'upper_right', points: 2 });
    expect(body.series).toHaveLength(1);
    expect(body.series[0].points).toMatchObject([
      { id: 101, concurrency: 8, x: 50, y: 500, runId: 777, frontier: true },
      { id: 100, concurrency: 1, x: 100, y: 250, runId: 777, frontier: true },
    ]);
    expect(body.overlays).toHaveLength(1);
    expect(body.overlays[0]).toMatchObject({
      runUrl,
      count: 2,
      frontier: { direction: 'upper_right', points: 2 },
      series: [
        {
          points: [
            { id: 201, concurrency: 8, x: 50, y: 1000, runId: 888, frontier: true },
            { id: 200, concurrency: 1, x: 100, y: 500, runId: 888, frontier: true },
          ],
        },
      ],
    });
  });

  it('splits each measured point into power parts that sum to All in Measured W/GPU', async () => {
    const sweep = [
      { conc: 32, interactivity: 25, watts: 600 },
      { conc: 1, interactivity: 100, watts: 250 },
    ];
    mockGetLatestBenchmarks.mockResolvedValue(
      sweep.map(({ conc, interactivity, watts }, index) =>
        makeRow({
          id: 300 + index,
          conc,
          metrics: {
            ...makeRow().metrics,
            median_intvty: interactivity,
            avg_power_w: watts,
            avg_total_gpu_power_w: watts * 8,
            power_valid: 1,
            power_metric_schema_version: 2,
          },
        }),
      ),
    );

    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredAvgPower&powerBreakdown=true',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.powerBreakdown).toBe(true);
    expect(body.powerBreakdowns).toHaveLength(1);
    const [series] = body.powerBreakdowns;
    expect(series).toMatchObject({
      precision: 'fp8',
      categories: [
        'gpu',
        'cpu',
        'memory',
        'nic',
        'nvswitch',
        'storage',
        'other',
        'fans',
        'psuLoss',
        'network',
        'facility',
      ],
      tdpWattsPerGpu: 700,
      interactivityField: 'median_intvty',
    });
    expect(series.modelRevision).toMatch(/^[0-9a-f]{40}$/u);
    // Points follow the interactivity axis, so the busier concurrency comes first.
    expect(
      series.points.map((point: { concurrency: number; interactivity: number }) => [
        point.concurrency,
        point.interactivity,
      ]),
    ).toEqual([
      [32, 25],
      [1, 100],
    ]);
    for (const [index, point] of series.points.entries()) {
      const parts = Object.values(point.wattsPerGpu as Record<string, number>);
      expect(parts.reduce((sum, value) => sum + value, 0)).toBeCloseTo(point.totalWattsPerGpu, 6);
      expect(point.wattsPerGpu.gpu).toBeCloseTo([600, 250][index], 6);
      expect(point).not.toHaveProperty('configKey');
      expect(point.point).toMatchObject({ id: [300, 301][index] });
    }
    // Load moves the measured GPU part, the fans and the PSU loss; fixed parts stay put.
    const [high, low] = series.points;
    for (const key of ['cpu', 'memory', 'nic', 'nvswitch', 'storage', 'other', 'network']) {
      expect(high.wattsPerGpu[key]).toBeCloseTo(low.wattsPerGpu[key], 6);
    }
    expect(high.wattsPerGpu.fans).toBeGreaterThan(low.wattsPerGpu.fans);
    expect(high.wattsPerGpu.psuLoss).toBeGreaterThan(low.wattsPerGpu.psuLoss);

    const offResponse = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredAvgPower'),
    );
    const off = await offResponse.json();
    expect(off).not.toHaveProperty('powerBreakdowns');
    const csv = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&powerBreakdown=true&format=csv'),
    );
    expect(csv.status).toBe(400);
  });

  it('reads the headroom table along each chip frontier and blanks cells outside the range', async () => {
    // B200 from 20 to 320 tok/s/user, H200 only between 40 and 120.
    const sweep = [
      { hardware: 'b200', conc: 256, interactivity: 20, tput: 4000, avg: 900, p90: 960 },
      { hardware: 'b200', conc: 64, interactivity: 60, tput: 2400, avg: 800, p90: 880 },
      { hardware: 'b200', conc: 16, interactivity: 150, tput: 1200, avg: 650, p90: 720 },
      { hardware: 'b200', conc: 4, interactivity: 320, tput: 500, avg: 500, p90: 560 },
      { hardware: 'h200', conc: 32, interactivity: 40, tput: 1500, avg: 600, p90: 650 },
      { hardware: 'h200', conc: 8, interactivity: 120, tput: 700, avg: 450, p90: 520 },
    ];
    mockGetLatestBenchmarks.mockResolvedValue(
      sweep.map(({ hardware, conc, interactivity, tput, avg, p90 }, index) =>
        makeRow({
          id: 400 + index,
          hardware,
          conc,
          metrics: {
            ...makeRow().metrics,
            median_intvty: interactivity,
            tput_per_gpu: tput,
            avg_power_w: avg,
            p90_power_w: p90,
            avg_total_gpu_power_w: avg * 8,
            power_valid: 1,
            power_metric_schema_version: 2,
          },
        }),
      ),
    );
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredPowerPercentTdp&headroom=true',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.headroom).toBe(true);
    expect(body.headroom.interactivities).toEqual([25, 50, 100, 300]);
    expect(body.headroom.interactivityField).toBe('median_intvty');
    expect(body.headroom.rows).toHaveLength(2);
    const [b200, h200] = body.headroom.rows;
    expect(b200).toMatchObject({ hwKey: 'b200_trt', precision: 'fp8', tdpWatts: 1000 });
    expect(b200.cells.map((cell: unknown) => cell !== null)).toEqual([true, true, true, true]);
    expect(h200).toMatchObject({ tdpWatts: 700, interactivityMin: 40, interactivityMax: 120 });
    expect(h200.cells.map((cell: unknown) => cell !== null)).toEqual([false, true, true, false]);
    expect(h200.rating.points).toBe(2);
    expect(b200.rating.minPercent).toBeLessThanOrEqual(b200.rating.medianPercent);
    expect(b200.rating.maxP90Percent).toBeGreaterThanOrEqual(b200.rating.maxPercent);
    for (const cell of b200.cells) {
      expect(cell.percentTdpP90).toBeCloseTo((cell.p90Watts / 1000) * 100, 6);
      expect(cell.headroomPercent).toBeCloseTo(100 - cell.percentTdpP90, 6);
      expect(cell.avgWatts).toBeLessThan(cell.p90Watts);
    }
    // The spline is monotone: faster per-user serving draws less per chip in this sweep.
    const p90s = b200.cells.map((cell: { p90Watts: number }) => cell.p90Watts);
    expect(p90s).toEqual([...p90s].toSorted((a: number, c: number) => c - a));
    const offResponse = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu'),
    );
    const off = await offResponse.json();
    expect(off).not.toHaveProperty('headroom');
    expect(off.params.headroom).toBe(false);
    const csv = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&headroom=true&format=csv'),
    );
    expect(csv.status).toBe(400);
  });

  it('sizes a gigawatt to measured P90 power plus headroom and omits lines off the range', async () => {
    // B200 covers 150 tok/s/user at 720 W P90; H200 stops at 120.
    const sweep = [
      { hardware: 'b200', conc: 64, interactivity: 60, tput: 2400, avg: 800, p90: 880 },
      { hardware: 'b200', conc: 16, interactivity: 150, tput: 1200, avg: 650, p90: 720 },
      { hardware: 'b200', conc: 4, interactivity: 320, tput: 500, avg: 500, p90: 560 },
      { hardware: 'h200', conc: 32, interactivity: 40, tput: 1500, avg: 600, p90: 650 },
      { hardware: 'h200', conc: 8, interactivity: 120, tput: 700, avg: 450, p90: 520 },
    ];
    mockGetLatestBenchmarks.mockResolvedValue(
      sweep.map(({ hardware, conc, interactivity, tput, avg, p90 }, index) =>
        makeRow({
          id: 500 + index,
          hardware,
          conc,
          metrics: {
            ...makeRow().metrics,
            median_intvty: interactivity,
            tput_per_gpu: tput,
            avg_power_w: avg,
            p90_power_w: p90,
            avg_total_gpu_power_w: avg * 8,
            power_valid: 1,
            power_metric_schema_version: 2,
          },
        }),
      ),
    );
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=measuredPowerPercentTdp&sizing=true&sizingHeadroom=25',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params).toMatchObject({ sizing: true, sizingAt: 150, sizingHeadroom: 25 });
    expect(body.sizing).toMatchObject({ interactivity: 150, headroomPercent: 25 });
    expect(body.sizing.rows).toHaveLength(1);
    const [b200] = body.sizing.rows;
    expect(b200).toMatchObject({ hwKey: 'b200_trt', tdpWatts: 1000, gpusPerGwAtRating: 1e6 });
    expect(b200.p90Watts).toBeCloseTo(720, 6);
    expect(b200.gpusPerGw).toBeCloseTo(1e9 / (720 * 1.25), 3);
    expect(b200.gainPercent).toBeCloseTo((1000 / 900 - 1) * 100, 6);
    expect(b200.breakEvenHeadroomPercent).toBeCloseTo((1000 / 720 - 1) * 100, 6);
    const offResponse = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu'),
    );
    const off = await offResponse.json();
    expect(off).not.toHaveProperty('sizing');
    expect(off.params).toMatchObject({ sizing: false, sizingAt: null, sizingHeadroom: null });
    const csv = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&sizing=true&format=csv'),
    );
    expect(csv.status).toBe(400);
    const bad = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&sizing=true&sizingHeadroom=-5'),
    );
    expect(bad.status).toBe(400);
  });

  it('canonicalizes list params and applies quick filters', async () => {
    const res = await GET(
      request(
        '/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&vendors=amd&deployment=agg',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.vendors).toEqual(['AMD']);
    expect(body.params.deployment).toEqual(['multi-node', 'single-node']);
    expect(body.series).toHaveLength(1);
    expect(body.series[0].gpu).toBe('mi300x');
  });

  it('case-folds the gpus filter: uppercase base keys select the same series', async () => {
    const upperRes = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&gpus=MI300X'),
    );
    expect(upperRes.status).toBe(200);
    const upper = await upperRes.json();
    const lowerRes = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&gpus=mi300x'),
    );
    const lower = await lowerRes.json();
    expect(upper.params.gpus).toEqual(['mi300x']);
    expect(upper.series).toEqual(lower.series);
    expect(upper.series.length).toBeGreaterThan(0);
  });

  it('returns flat CSV rows when format=csv', async () => {
    const res = await GET(
      request('/api/v1/views/inference?model=DeepSeek-R1-0528&metric=tpPerGpu&format=csv'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const text = await res.text();
    const [header, ...lines] = text.trim().split(/\r?\n/);
    expect(header).toContain('hwKey');
    expect(header).toContain('x');
    expect(header).toContain('y');
    expect(lines).toHaveLength(3);
  });

  describe('dashboard parity: token basis, memory basis, table columns, topologies', () => {
    it('applies tokenBasis like i_tokens and echoes the basis the metric uses', async () => {
      const kept = agenticRow();
      const noRate = {
        ...agenticRow({ theoretical_cache_hit_rate: undefined, tput_per_gpu: 900 }),
        conc: 56,
      };
      mockGetLatestBenchmarks.mockResolvedValue([kept, noRate]);
      const total = await getResponse(agenticUrl('metric=tpPerGpu'));
      expect(total.params.tokenBasis).toBe('total');
      expect(drawnY(total).toSorted((a, b) => Number(a) - Number(b))).toEqual([900, 1200]);

      const uncached = await getResponse(agenticUrl('metric=tpPerGpu&tokenBasis=uncached'));
      expect(uncached.params.tokenBasis).toBe('uncached');
      const page = pagePoint([kept, noRate], 'uncached');
      expect(page).toHaveLength(1);
      expect(drawnY(uncached)).toEqual([page[0].tpPerGpu.y]);
      expect(drawnY(uncached)[0]).toBeCloseTo(1200 - 1000 * 0.6, 9);

      // Output-token metrics count no input tokens, so the page keeps the total basis.
      const output = await getResponse(agenticUrl('metric=outputTputPerGpu&tokenBasis=uncached'));
      expect(output.params.tokenBasis).toBe('total');
      expect(drawnY(output).toSorted()).toEqual([200, 200]);

      const invalid = await GET(request(agenticUrl('tokenBasis=cached')));
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toMatchObject({
        param: 'tokenBasis',
        allowed: ['total', 'uncached'],
      });
    });

    it('prices owning cost by host memory use like i_mem=by-use, on AgentX only', async () => {
      const row = agenticRow();
      mockGetLatestBenchmarks.mockResolvedValue([row]);
      const provisioned = await getResponse(agenticUrl('metric=tokensPerDollarH'));
      expect(provisioned.params.memoryBasis).toBe('provisioned');
      expect(drawnY(provisioned)[0]).toBeCloseTo(
        pagePoint([row], 'total')[0].tokensPerDollarH!.y,
        6,
      );

      const byUse = await getResponse(agenticUrl('metric=tokensPerDollarH&memoryBasis=by-use'));
      expect(byUse.params.memoryBasis).toBe('by-use');
      const page = pagePoint([row], 'total', 'by-use')[0].tokensPerDollarH!.y;
      expect(drawnY(byUse)[0]).toBeCloseTo(page, 6);
      // H200 provisions 256 GB host DRAM per GPU; the point used the 16 GB server baseline.
      expect(Number(drawnY(byUse)[0])).toBeGreaterThan(Number(drawnY(provisioned)[0]));

      // Fixed-sequence points declare no offload pools: the page stays on provisioned.
      const fixed = await getResponse(viewsUrl('metric=tokensPerDollarH&memoryBasis=by-use'));
      const fixedDefault = await getResponse(viewsUrl('metric=tokensPerDollarH'));
      expect(fixed.params.memoryBasis).toBe('provisioned');
      expect(drawnY(fixed)).toEqual(drawnY(fixedDefault));

      const invalid = await GET(request(agenticUrl('memoryBasis=used')));
      expect(invalid.status).toBe(400);
      const invalidBody = await invalid.json();
      expect(invalidBody.allowed).toEqual(['provisioned', 'by-use']);
    });

    it('carries the table columns on points and CSV rows', async () => {
      const disagg = makeRow({
        hardware: 'gb200',
        framework: 'trt',
        disagg: true,
        is_multinode: true,
        num_prefill_gpu: 4,
        num_decode_gpu: 12,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        metrics: { ...makeRow().metrics, p90_e2el: 2.9 },
      });
      mockGetLatestBenchmarks.mockResolvedValue([makeRow(), disagg]);
      const body = await getResponse(viewsUrl('metric=tpPerGpu&optimal=false'));
      const byHw = Object.fromEntries(
        body.series.map((entry: { hwKey: string; points: unknown[] }) => [
          entry.hwKey,
          entry.points[0],
        ]),
      );
      expect(byHw.h200_trt).toMatchObject({
        parallelism: 'TP8',
        dp: null,
        physicalChips: 8,
        prefillGpus: null,
        decodeGpus: null,
        p90TtftS: 0.3,
        p90E2elS: null,
      });
      const gb200 = Object.entries(byHw).find(([key]) => key.startsWith('gb200'))![1];
      expect(gb200).toMatchObject({
        physicalChips: 16,
        prefillGpus: 4,
        decodeGpus: 12,
        prefillHw: null,
        decodeHw: null,
        p90TtftS: 0.3,
        p90E2elS: 2.9,
      });

      const csv = (await getResponse(
        viewsUrl('metric=tpPerGpu&optimal=false&format=csv'),
        'text',
      )) as string;
      const [header, ...lines] = csv.trim().split(/\r?\n/u);
      const columns = header.split(',');
      for (const column of [
        'parallelism',
        'dp',
        'physicalChips',
        'prefillGpus',
        'decodeGpus',
        'p90TtftS',
        'p90E2elS',
      ])
        expect(columns).toContain(column);
      const h200 = lines.find((line) => line.includes('h200_trt'))!.split(',');
      expect(h200[columns.indexOf('parallelism')]).toBe('TP8');
      expect(h200[columns.indexOf('p90TtftS')]).toBe('0.3');
      expect(h200[columns.indexOf('p90E2elS')]).toBe('');
    });

    it('names both chips of a point whose pools run on different hardware', async () => {
      const mixed = makeRow({
        hardware: 'gb200',
        framework: 'trt',
        ...EQUAL_POOL_COUNTS,
        is_multinode: true,
        metrics: {
          ...makeRow().metrics,
          prefill_hw: 'b200',
          decode_hw: 'gb200',
        } as unknown as ReturnType<typeof makeRow>['metrics'],
      });
      mockGetLatestBenchmarks.mockResolvedValue([makeRow(), mixed]);
      const body = await getResponse(viewsUrl('metric=tpPerGpu&optimal=false'));
      const firstPoint = (match: (hwKey: string) => boolean) =>
        body.series.find((entry: { hwKey: string }) => match(entry.hwKey)).points[0];
      expect(firstPoint((hwKey) => hwKey.startsWith('gb200'))).toMatchObject({
        physicalChips: 16,
        prefillGpus: 8,
        decodeGpus: 8,
        prefillHw: 'b200',
        decodeHw: 'gb200',
      });
      expect(firstPoint((hwKey) => hwKey === 'h200_trt')).toMatchObject({
        prefillHw: null,
        decodeHw: null,
      });

      const csv = (await getResponse(
        viewsUrl('metric=tpPerGpu&optimal=false&format=csv'),
        'text',
      )) as string;
      const [header, ...lines] = csv.trim().split(/\r?\n/u);
      const columns = header.split(',');
      // Every CSV row leads with its source column, so match on the hardware key inside it.
      const cells = (key: string) => lines.find((line) => line.includes(`,${key}`))!.split(',');
      expect(cells('gb200_')[columns.indexOf('prefillHw')]).toBe('b200');
      expect(cells('gb200_')[columns.indexOf('decodeHw')]).toBe('gb200');
      expect(cells('h200_trt')[columns.indexOf('prefillHw')]).toBe('');
    });

    it('lists the topology keys and rejects unknown ones with a 400', async () => {
      const body = await getResponse(viewsUrl('metric=tpPerGpu'));
      expect(body.availableTopologies.length).toBeGreaterThan(0);
      const known = body.availableTopologies[0] as string;
      const filtered = await GET(
        request(viewsUrl(`metric=tpPerGpu&topologies=${encodeURIComponent(known)}`)),
      );
      expect(filtered.status).toBe(200);
      const filteredBody = await filtered.json();
      expect(filteredBody.params.topologies).toEqual([known]);

      const invalid = await GET(request(viewsUrl(`metric=tpPerGpu&topologies=${known},zzz`)));
      expect(invalid.status).toBe(400);
      expect(await invalid.json()).toEqual({
        error: 'Unknown topologies: zzz',
        param: 'topologies',
        allowed: body.availableTopologies,
      });
    });
  });
});

const pueUrl = (params: string) =>
  viewsUrl(`metric=utilityModeledWatts&powerBreakdown=true${params}`);
const drawnWatts = (body: RoleEntry) => drawnY(body) as number[];

describe('GET /api/v1/views/inference — pue', () => {
  beforeEach(() => {
    mockGetLatestBenchmarks.mockResolvedValue([makeRow({ metrics: { ...power, ...idle } })]);
  });

  it('rejects a pue that is not a finite number of at least 1', async () => {
    for (const pue of ['abc', '0.5', '0', '-1', 'Infinity', 'NaN', '1e999']) {
      const response = await GET(request(pueUrl(`&pue=${pue}`)));
      expect(response.status, pue).toBe(400);
      expect(await response.json()).toEqual({
        error: `Invalid pue: ${pue} (finite number >= 1 required)`,
        param: 'pue',
      });
    }
  });

  it('leaves the response unchanged without pue and echoes it only when given', async () => {
    const plain = await getResponse(pueUrl(''), 'text');
    expect(await getResponse(pueUrl('&pue='), 'text')).toBe(plain);
    expect(JSON.parse(plain as string).params).not.toHaveProperty('pue');

    const override = await getResponse(pueUrl('&pue=1.5'));
    expect(override.params.pue).toBe(1.5);
  });

  it('scales modeled facility values by the PUE and leaves IT values unchanged', async () => {
    const plain = await getResponse(pueUrl(''));
    const override = await getResponse(pueUrl('&pue=1.5'));
    const [before] = drawnWatts(plain);
    const [after] = drawnWatts(override);
    expect(before).toBeGreaterThan(0);
    expect(after / before).toBeCloseTo(1.5 / 1.3, 9);

    const [plainPoint] = plain.powerBreakdowns[0].points;
    const [overridePoint] = override.powerBreakdowns[0].points;
    for (const key of ['gpu', 'cpu', 'memory', 'nic', 'fans', 'psuLoss']) {
      expect(overridePoint.wattsPerGpu[key]).toBe(plainPoint.wattsPerGpu[key]);
    }
    const itWatts = plainPoint.totalWattsPerGpu - plainPoint.wattsPerGpu.facility;
    expect(plainPoint.wattsPerGpu.facility).toBeCloseTo(itWatts * 0.3, 6);
    expect(overridePoint.wattsPerGpu.facility).toBeCloseTo(itWatts * 0.5, 6);
    expect(overridePoint.totalWattsPerGpu).toBeCloseTo(itWatts * 1.5, 6);

    const itPlain = await getResponse(viewsUrl('metric=itModeledWatts'));
    const itOverride = await getResponse(viewsUrl('metric=itModeledWatts&pue=1.5'));
    expect(drawnWatts(itOverride)).toEqual(drawnWatts(itPlain));
  });
});

const pointAt = (hardware: string, conc: number, x: number, tput: number, extra = {}) =>
  makeRow({
    hardware,
    conc,
    metrics: { ...makeRow().metrics, median_intvty: x, tput_per_gpu: tput },
    ...extra,
  });
const agenticCurve = (hardware: string, framework: string, slow: number, fast: number) =>
  [slow, fast].map((tput, i) => ({
    ...agenticRow({ tput_per_gpu: tput, p90_full_response_itl: 1 / (300 + 100 * i) }),
    hardware,
    framework,
    conc: i === 0 ? 64 : 16,
  }));
const lowPower = { ...power, median_intvty: 60, avg_power_w: 400, avg_total_gpu_power_w: 3200 };
const errorParam = async (path: string) => {
  const response = await GET(request(path));
  const body = await response.json();
  return [response.status, body.param];
};
const configParam = (row: BenchmarkRow) => encodeURIComponent(overviewServingSeriesKey(row));
const m4Url = (params: string) =>
  `/api/v1/views/inference?model=MiniMax-M4&scenario=8k/1k&${params}`;

describe('chart annotations, readings and configuration filters', () => {
  const validate = new Ajv2020({
    strict: false,
    allErrors: true,
    validateFormats: false,
  }).compile(buildOpenApiDocument().components.schemas.InferenceView);

  it('returns the known issues of the drawn points, and none for other runs', async () => {
    const affected = 'https://github.com/org/repo/actions/runs/21726915223';
    const gb300 = { framework: 'dynamo-trt', spec_method: 'mtp', disagg: true };
    mockGetLatestBenchmarks.mockResolvedValue([
      pointAt('gb300', 64, 20, 900, { ...gb300, id: 71, run_url: affected }),
      pointAt('gb300', 16, 40, 500, { ...gb300, id: 72 }),
      pointAt('h200', 16, 40, 200, { run_url: affected }),
    ]);
    const body = await getResponse(viewsUrl('metric=tpPerGpu'));
    expect(body.knownIssues).toHaveLength(1);
    expect(body.knownIssues[0]).toMatchObject({
      hwKey: 'gb300_dynamo-trt_mtp',
      issueRef: 'NVIDIA/srt-slurm#51',
      points: [{ source: 'official', id: 71, runId: 21726915223, concurrency: 64, x: 20 }],
    });
    expect(body.knownIssues[0].points).toHaveLength(1);
    const without = await getResponse(viewsUrl('metric=tpPerGpu&gpus=h200_trt'));
    expect(without.knownIssues).toEqual([]);
  });

  it('marks official previews on points, series and notices, but not in the CSV', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      pointAt('vr200', 64, 20, 900, { framework: 'dynamo-trt' }),
      pointAt('h200', 16, 40, 200),
      makeRow({ hardware: 'b200', metrics: { ...power } }),
    ]);
    const body = await getResponse(viewsUrl('metric=tpPerGpu'));
    const flags = body.series.map(
      (entry: { gpu: string; preview: boolean; points: { preview: boolean }[] }) => [
        entry.gpu,
        entry.preview,
        entry.points[0].preview,
      ],
    );
    expect(flags.toSorted()).toEqual([
      ['b200', false, false],
      ['h200', false, false],
      ['vr200', true, true],
    ]);
    expect(body.previews).toMatchObject([
      { id: 'vera-rubin-official-preview', hwKeys: ['vr200_dynamo-trt'] },
    ]);
    const csv = await getResponse(viewsUrl('metric=tpPerGpu&format=csv'), 'text');
    expect(csv.split('\r\n')[0]).not.toContain('preview');
    // All in Measured exports its table rows instead of the drawn points.
    const table = await getResponse(viewsUrl('metric=utilityModeledWatts&format=csv'), 'text');
    expect(table.split('\r\n')[0]).not.toContain('preview');
  });

  it('reads curves along the frontier whatever optimal is, with ratios to the baseline', async () => {
    mockGetLatestBenchmarks.mockResolvedValue([
      pointAt('b200', 64, 20, 4000),
      pointAt('b200', 32, 40, 1000),
      pointAt('b200', 16, 60, 3000),
      pointAt('h200', 64, 20, 2000),
      pointAt('h200', 16, 50, 1000),
    ]);
    const query = 'metric=tpPerGpu&readAt=60,20,40&readBaseline=h200_trt';
    const body = await getResponse(viewsUrl(query));
    const read = (gpu: string) =>
      body.readings
        .filter((row: { hwKey: string }) => row.hwKey === gpu)
        .map((row: { value: number | null }) => row.value);
    // The dominated 40 tok/s/user point is off the drawn line, and H200 stops at 50.
    expect(read('b200_trt')[0]).toBe(4000);
    expect(read('b200_trt')[1]).toBeGreaterThan(3000);
    expect(read('b200_trt')[2]).toBe(3000);
    expect(read('h200_trt')[0]).toBe(2000);
    expect(read('h200_trt')[2]).toBeNull();
    const first = body.readings.find((row: { hwKey: string }) => row.hwKey === 'b200_trt');
    expect(first).toMatchObject({ at: 20, ratioToBaseline: 2, xMin: 20, xMax: 60 });
    expect(first.xMaxRatioToBaseline).toBeCloseTo(1.2, 12);
    expect(body.params.readAt).toEqual([20, 40, 60]);
    expect(body.params.readBaseline).toContain('official|h200_trt|fp8|all|');
    const optimal = await getResponse(viewsUrl(`${query}&optimal=true`));
    expect(optimal.readings).toEqual(body.readings);
    const plain = await getResponse(viewsUrl('metric=tpPerGpu'));
    expect(plain).not.toHaveProperty('readings');
    expect(plain).not.toHaveProperty('curves');
    expect(plain.params).not.toHaveProperty('readAt');
  });

  it('ranks one framework per GPU at each speed, independently for an unofficial run', async () => {
    const source = 'https://github.com/org/repo/actions/runs/888';
    const official = [
      pointAt('b200', 64, 20, 4000),
      pointAt('b200', 16, 60, 2000),
      pointAt('b200', 64, 20, 3500, { framework: 'vllm' }),
      pointAt('b200', 16, 60, 2900, { framework: 'vllm' }),
      pointAt('h200', 64, 20, 2400),
      pointAt('h200', 16, 40, 1000),
    ];
    mockGetLatestBenchmarks.mockResolvedValue(official);
    mockUnofficialRun.mockResolvedValue(
      Response.json({
        benchmarks: [
          pointAt('b200', 64, 20, 5000, { run_url: source }),
          pointAt('b200', 16, 60, 4000, { run_url: source }),
        ],
      }),
    );
    const body = await getResponse(
      viewsUrl('xmode=interactivity&metric=tpPerGpu&best=false&readAt=20,40,60&unofficialrun=888'),
    );
    const rows: CurveReading[] = body.readings;
    const positions = (at: number, name: string) =>
      rows
        .filter((row) => row.at === at && row.source === name && row.systemRank !== undefined)
        .toSorted((a, b) => a.systemRank! - b.systemRank!)
        .map(({ hwKey, systemRank }) => [hwKey, systemRank]);
    expect(positions(20, 'official')).toEqual([
      ['b200_trt', 1],
      ['h200_trt', 2],
    ]);
    expect(positions(40, 'official')).toEqual([
      ['b200_vllm', 1],
      ['h200_trt', 2],
    ]);
    expect(positions(60, 'official')).toEqual([['b200_vllm', 1]]);
    expect(positions(40, source)).toEqual([['b200_trt', 1]]);
    expect(rows.find((row) => row.at === 60 && row.hwKey === 'h200_trt')).toMatchObject({
      value: null,
    });
    expect(rows).toHaveLength(12);
    const filtered = await getResponse(
      viewsUrl('xmode=interactivity&metric=tpPerGpu&best=false&readAt=40&gpus=h200_trt'),
    );
    expect(filtered.readings).toHaveLength(1);
    expect(filtered.readings[0]).toMatchObject({ hwKey: 'h200_trt', systemRank: 1 });
    validate(body);
    expect(validate.errors).toBeNull();
  });

  it('uses one stitched frontier for the landing page, the dashboard and readAt', async () => {
    const date = '2026-03-02';
    const [slow, fast] = agenticCurve('b200', 'dynamo-sglang', 1800, 1400);
    const rows = [
      slow,
      // Behind the later 400 tok/s/user result, but on the earlier run's own frontier.
      {
        ...slow,
        id: nextId++,
        conc: 32,
        metrics: { ...slow.metrics, tput_per_gpu: 1300, p90_full_response_itl: 1 / 350 },
      },
      { ...fast, date, run_url: 'https://github.com/org/repo/actions/runs/778' },
    ].map((row) => ({ ...row, curve_date: date, curve_workflow_run_id: 778 }));
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    const model = 'DeepSeek-V4.1-Flash';
    const url = `/api/v1/views/inference?model=${model}&scenario=agentic-traces&precisions=fp4&percentile=p90&xmode=interactivity&metric=y_tokensPerDollarH&best=true&readAt=350`;
    const body = await getResponse(`${url}&optimal=true`);
    validate(body);
    expect(validate.errors).toBeNull();
    expect(body.series).toHaveLength(1);
    const points = body.series[0].points;
    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({ date: slow.date, curveDate: date, runId: 777, x: 300 });
    expect(points[1]).toMatchObject({ date, runId: 778, x: 400 });
    expect(points[1]).not.toHaveProperty('curveDate');
    const all = await getResponse(`${url}&optimal=false`);
    expect(all.series[0].points[1]).toMatchObject({ frontier: false, curveDate: date });
    expect(all.readings).toEqual(body.readings);

    const officialRows = pagePoint(rows, 'total').map((point) => ({
      ...point,
      x: point.p90_intvty!,
      y: point.tokensPerDollarH!.y,
    }));
    const curves = benchmarkCurves({ officialRows, overlayRows: [] }, model, {});
    const dashboard = readingsAt(curves, 350);
    const landing = landingReadings(landingSnapshot(body).curves, 350);
    expect(landing).toHaveLength(1);
    expect(landing[0].points.map((p) => p.run_url)).toEqual(['/runs/777', '/runs/778']);
    expect(dashboard).toHaveLength(1);
    expect(landing[0].value).toBeCloseTo((points[0].y + points[1].y) / 2, 6);
    expect(landing[0].value).toBeCloseTo(dashboard[0].value, 6);
    expect(landingTestDate(landing[0], 350)).toBeNull();
    expect(body.readings[0]).toMatchObject({ date, systemRank: 1 });
    expect(body.readings[0].value).toBeCloseTo(landing[0].value, 6);
  });

  it('matches the visible B300 and B200 readings at 350 tok/s/user', async () => {
    const model = 'DeepSeek-V4.1-Flash';
    const visible = [
      ...agenticCurve('b300', 'dynamo-sglang', 1600, 1200),
      ...agenticCurve('b200', 'dynamo-sglang', 1800, 1400),
    ];
    // The faster vLLM curve is absent from the resolved legend and must never win on the phone.
    mockGetLatestBenchmarks.mockResolvedValue([
      ...visible,
      ...agenticCurve('b300', 'vllm', 9000, 7000),
    ]);
    const officialRows = pagePoint(visible, 'total').map((point) => ({
      ...point,
      x: point.p90_intvty!,
      y: point.tokensPerDollarH!.y,
    }));
    const curves = benchmarkCurves({ officialRows, overlayRows: [] }, model, {});
    const phone = readingsAt(curves, 350);
    const ranked = rankSystems(phone);
    expect(ranked.map((item) => item.hwKey)).toEqual(['b200_dynamo-sglang', 'b300_dynamo-sglang']);
    const comparison = compareAt(phone, { subject: 'b300', baseline: 'b200' });
    expect(comparison?.subject).toBe(ranked[1]);
    expect(comparison?.baseline).toBe(ranked[0]);

    const url = `/api/v1/views/inference?model=${model}&scenario=agentic-traces&precisions=fp4&percentile=p90&xmode=interactivity&metric=y_tokensPerDollarH&memoryBasis=provisioned&gpus=b300_dynamo-sglang,b200_dynamo-sglang&best=true`;
    const body = await getResponse(`${url}&readAt=350&readBaseline=b200_dynamo-sglang`);
    const rows: CurveReading[] = body.readings;
    expect(rows).toHaveLength(2);
    for (const [index, winner] of ranked.entries()) {
      const api = rows.find((row) => row.hwKey === winner.hwKey)!;
      expect(api.systemRank).toBe(index + 1);
      expect(api.value!).toBeCloseTo(winner.value, 6);
    }
    const subject = rows.find((row) => row.hwKey === 'b300_dynamo-sglang')!;
    expect(subject.ratioToBaseline! - 1).toBeCloseTo(comparison!.change, 9);

    const csv: string = await getResponse(`${url}&format=csv`, 'text');
    const [header, ...points] = csv.trim().split('\r\n');
    const x = header.split(',').indexOf('x');
    expect(points.map((row) => Number(row.split(',')[x])).toSorted()).toEqual([300, 300, 400, 400]);
  });

  // The stateless API can return both engine families on one SKU. This fixture exercises
  // unrestricted API selection, outside the guarded official dashboard.
  it('ranks both engines in an API-only best=false query across prices and throughput', async () => {
    const curves = [
      agenticCurve('b200', 'sglang', 4000, 2000),
      agenticCurve('b200', 'vllm', 3500, 2900),
      agenticCurve('h200', 'sglang', 1400, 1000),
    ];
    mockGetLatestBenchmarks.mockResolvedValue(curves.flat());
    const cases = [
      ['tokensPerDollarH', 'provisioned'],
      ['tokensPerDollarH', 'by-use'],
      ['tokensPerDollarR', 'provisioned'],
      ['tpPerGpu', 'provisioned'],
    ] as const;
    for (const [metric, basis] of cases) {
      const query = `xmode=interactivity&precisions=fp4&percentile=p90&best=false&metric=y_${metric}&memoryBasis=${basis}&readAt=350&readBaseline=h200_sglang`;
      const body = await getResponse(
        `/api/v1/views/inference?model=DeepSeek-V4.1-Flash&scenario=agentic-traces&${query}`,
      );
      const rows: CurveReading[] = body.readings;
      const candidates = curves.map((input) => {
        const points = pagePoint(input, 'total', basis);
        const samples = points
          .map((point) => ({ x: point.p90_intvty!, y: point[metric]!.y }))
          .toSorted((a, b) => a.x - b.x);
        return {
          source: 'official',
          hwKey: String(points[0].hwKey),
          precision: 'fp4',
          date: input[0].date,
          value: readCurveAt(samples, 350),
        };
      });
      const ranked = rankSystems(candidates);
      expect(ranked.map((row) => row.hwKey)).toEqual(['b200_vllm', 'h200_sglang']);
      for (const [index, winner] of ranked.entries()) {
        const row = rows.find((item) => item.hwKey === winner.hwKey)!;
        expect(row.systemRank).toBe(index + 1);
        expect(row.value!).toBeCloseTo(winner.value!, 6);
      }
      const common = rows.find((row) => row.hwKey === 'b200_sglang')!;
      expect(common).not.toHaveProperty('systemRank');
      expect(common.ratioToBaseline! - 1).toBeCloseTo(
        relativeChange(candidates[0].value, candidates[2].value)!,
        9,
      );
    }
  });

  it('compares power parts at an interactivity with the function the Breakdown tab uses', async () => {
    const rows = [
      makeRow({ id: 81, conc: 64, metrics: { ...power, median_intvty: 20 } }),
      makeRow({ id: 82, conc: 16, metrics: lowPower }),
      makeRow({ id: 83, hardware: 'b200', conc: 4, metrics: { ...power, median_intvty: 300 } }),
    ];
    mockGetLatestBenchmarks.mockResolvedValue(rows);
    const url = 'metric=measuredAvgPower&powerBreakdown=true&breakdownAt=50';
    const body = await getResponse(viewsUrl(url));
    const { rows: compared, outOfRange } = body.breakdownComparison;
    expect(compared).toHaveLength(1);
    expect(compared[0]).toMatchObject({
      key: 'h200_trt|fp8',
      concurrency: 16,
      interactivity: 60,
      pinned: false,
      runUrl: null,
      point: { id: 82 },
    });
    const drawnPoint = body.powerBreakdowns
      .find((entry: { key: string }) => entry.key === 'h200_trt|fp8')
      .points.find((point: { concurrency: number }) => point.concurrency === 16);
    expect(compared[0].wattsPerGpu).toEqual(drawnPoint.wattsPerGpu);
    expect(compared[0].itWattsPerGpu).toBeCloseTo(
      drawnPoint.totalWattsPerGpu - drawnPoint.wattsPerGpu.facility,
      6,
    );
    expect(outOfRange).toEqual([
      { key: 'b200_trt|fp8', interactivityMin: 300, interactivityMax: 300 },
    ]);
    const pinned = await getResponse(viewsUrl(`${url}&breakdownPoints=h200_trt|fp8:64`));
    expect(pinned.breakdownComparison.rows[0]).toMatchObject({ pinned: true, concurrency: 64 });
    expect(pinned.params.breakdownPoints).toEqual({ 'h200_trt|fp8': 64 });
  });

  it('keeps unofficial runs apart: own curves and breakdown rows, never a preview', async () => {
    const vr200 = { hardware: 'vr200', framework: 'dynamo-trt' };
    const runUrl = 'https://github.com/org/repo/actions/runs/888';
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({ conc: 64, metrics: { ...power, median_intvty: 20 } }),
      makeRow({ conc: 16, metrics: lowPower }),
    ]);
    mockUnofficialRun.mockResolvedValue(
      Response.json({
        benchmarks: [
          makeRow({ conc: 64, run_url: runUrl, metrics: { ...power, median_intvty: 20 } }),
          makeRow({ conc: 16, run_url: runUrl, metrics: lowPower }),
          makeRow({ ...vr200, run_url: runUrl, metrics: { ...power, median_intvty: 20 } }),
        ],
      }),
    );
    const body = await getResponse(
      viewsUrl('metric=measuredAvgPower&readAt=30&breakdownAt=25&unofficialrun=888'),
    );
    expect(body.readings.map((row: { source: string }) => row.source)).toEqual([
      'official',
      runUrl,
    ]);
    expect(body.readings[0]).not.toHaveProperty('systemRank');
    const rows = body.breakdownComparison.rows
      .filter((row: { hwKey: string }) => row.hwKey === 'h200_trt')
      .map((row: { key: string; runUrl: string | null }) => [row.key, row.runUrl]);
    expect(rows).toEqual([
      ['h200_trt|fp8', null],
      ['h200_trt|fp8|run0', runUrl],
    ]);
    const overlay = body.overlays[0].series.find((entry: { gpu: string }) => entry.gpu === 'vr200');
    expect(overlay.preview).toBe(false);
    expect(overlay.points[0].preview).toBe(false);
    expect(body.previews).toEqual([]);
    expect(body.overlays[0]).not.toHaveProperty('curves');
  });

  it('keeps one serving configuration per side of a comparison', async () => {
    const single = pointAt('h200', 64, 20, 2000);
    const disagg = pointAt('h200', 32, 30, 1500, { disagg: true });
    mockGetLatestBenchmarks.mockResolvedValue([single, disagg]);
    const body = await getResponse(
      viewsUrl(
        `metric=tpPerGpu&dates=2026-02-01&currentConfig=${configParam(single)}&baselineConfig=${configParam(disagg)}`,
      ),
    );
    expect(drawnY(body)).toEqual([2000]);
    expect(drawnY(body.comparisons[0])).toEqual([1500]);
    expect(body.params.currentConfig).toBe(overviewServingSeriesKey(single));
    const none = await getResponse(viewsUrl('metric=tpPerGpu&currentConfig=unknown'));
    expect(none.series).toEqual([]);
  });

  it('rejects malformed values and combinations', async () => {
    mockGetLatestBenchmarks.mockResolvedValue(ROWS);
    for (const [query, param] of [
      ['readAt=0', 'readAt'],
      ['readAt=1,x', 'readAt'],
      ['readAt=1,', 'readAt'],
      ['readAt=1,2,3,4,5,6,7,8,9', 'readAt'],
      ['readBaseline=h200_trt', 'readBaseline'],
      ['readAt=20&readBaseline=nope', 'readBaseline'],
      ['readAt=20&format=csv', 'format'],
      ['breakdownAt=-1', 'breakdownAt'],
      ['breakdownAt=1,2', 'breakdownAt'],
      ['breakdownAt=20&format=csv', 'format'],
      ['breakdownPoints=h200_trt|fp8:64', 'breakdownPoints'],
      ['breakdownAt=20&breakdownPoints=bogus', 'breakdownPoints'],
      ['currentConfig=', 'currentConfig'],
      [`currentConfig=${'a'.repeat(4097)}`, 'currentConfig'],
      ['baselineConfig=a', 'baselineConfig'],
    ])
      expect([query, ...(await errorParam(viewsUrl(query)))]).toEqual([query, 400, param]);
  });

  it('withholds the deployment of a private preview from every panel', async () => {
    const layout =
      /Single\||Multi|TP=|TP8|GPU=|img:1|offload=|"(?:image|topologyKey|sourceKey|configLabel|recipeFingerprint)":/u;
    mockGetLatestBenchmarks.mockResolvedValue([
      makeRow({ model: 'minimaxm4', conc: 64, metrics: { ...power, median_intvty: 20 } }),
      makeRow({ model: 'minimaxm4', conc: 16, metrics: lowPower }),
    ]);
    const body = await getResponse(
      m4Url(
        'metric=measuredAvgPower&readAt=30&breakdownAt=25&powerBreakdown=true&roleShare=true&headroom=true',
      ),
    );
    expect(body.series[0].preview).toBe(true);
    expect(body.previews[0].id).toBe('minimax-m4-official-preview');
    expect(body.readings).toHaveLength(1);
    expect(body.breakdownComparison.rows).toHaveLength(1);
    expect(body.powerBreakdowns).toHaveLength(1);
    expect(JSON.stringify(body)).not.toMatch(layout);
    validate(body);
    expect(validate.errors).toBeNull();
    for (const param of ['serviceCompare', 'powerFit', 'currentConfig', 'baselineConfig']) {
      expect(await errorParam(m4Url(`${param}=true`))).toEqual([400, param]);
    }
  });
});
