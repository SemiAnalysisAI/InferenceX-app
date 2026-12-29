import { buildCorrelationData, buildGroupedData } from '@/components/gpu-power/chart-data';
import {
  CACHE_REUSE_CSV_COLUMNS,
  cacheReuseCsvRows,
  FIRST_TOKEN_CSV_COLUMNS,
  PROFIT_CSV_COLUMNS,
} from '@/lib/views-api/calculator-extension-csv';
import { profitModelDefaults } from '@/components/calculator/profit-estimator';
import type { BenchmarkRow } from '@/lib/api/api';
import type { BenchmarkRequestParams } from '@/lib/benchmarks/benchmark-request-params';
import { Model } from '@/lib/catalog/data-mappings';
import { AIR_COOLED_SYSTEM_PUE } from '@/lib/power/facility-pue';
import { SYSTEM_POWER_MODEL_REVISION } from '@/lib/power/system-power-categories';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { GET as cache } from './cache-reuse/route';
import { GET as first } from './first-token/route';
import { GET as gpu } from './gpu-metrics/route';
import { GET as gw } from './profit-estimator-per-gigawatt/route';
import { GET as profit } from './profit-estimator/route';
import { GET as submissions } from './submissions/route';

const mocks = {
  metrics: vi.fn(),
  benchmarks: vi.fn(),
  unofficial: vi.fn(),
  submissions: vi.fn(),
};
mock.module('@/app/api/gpu-metrics/route', () => ({ readGpuMetricsForView: mocks.metrics }));
const benchmarksEndpoint = { ...(await import('@/lib/benchmarks/benchmarks-endpoint.server')) };
mock.module('@/lib/benchmarks/benchmarks-endpoint.server', () => ({
  ...benchmarksEndpoint,
  loadBenchmarks: async (query: BenchmarkRequestParams) => {
    const response: Response = await mocks.benchmarks(query);
    return response.json();
  },
}));
mock.module('@/app/api/unofficial-run/route', () => ({ GET: mocks.unofficial }));
mock.module('@/app/api/v1/submissions/route', () => ({ GET: mocks.submissions }));
mock.module('@/lib/cache/api-cache', () => ({
  cachedQuery: (fn: unknown) => fn,
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));
const req = (view: string, query = '') =>
  new NextRequest(`https://example.test/api/v1/views/${view}?${query}`);

function agenticRow(overrides: Partial<BenchmarkRow> = {}): BenchmarkRow {
  return {
    id: 1,
    model: 'dsv4',
    hardware: 'b200',
    framework: 'sglang',
    precision: 'fp4',
    spec_method: 'none',
    disagg: false,
    is_multinode: false,
    prefill_tp: 8,
    prefill_ep: 1,
    prefill_dp_attention: false,
    prefill_num_workers: 1,
    decode_tp: 8,
    decode_ep: 1,
    decode_dp_attention: false,
    decode_num_workers: 1,
    num_prefill_gpu: 8,
    num_decode_gpu: 8,
    benchmark_type: 'agentic_traces',
    isl: null,
    osl: null,
    conc: 16,
    offload_mode: 'off',
    image: 'sglang:test',
    date: '2026-09-10',
    run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/123',
    metrics: {
      p90_itl: 1 / 45,
      p90_ttft: 0.5,
      tput_per_gpu: 6000,
      input_tput_per_gpu: 5400,
      output_tput_per_gpu: 600,
      server_gpu_cache_hit_rate: 0.9,
      power_valid: 1,
      power_metric_schema_version: 2,
      avg_power_w: 600,
      avg_total_gpu_power_w: 4800,
    },
    ...overrides,
  };
}

const hardwareKeys = (data: { rows: { hwKey: string }[] }) =>
  [...new Set(data.rows.map((row) => row.hwKey))].sort();

const metricRows = [0, 1].flatMap((index) =>
  [0, 1].map((second) => ({
    index,
    timestamp: `2026-01-01T00:00:0${second}Z`,
    power: 100 + index * 10 + second,
    temperature: 40 + index,
    smClock: 1000,
    memClock: 900,
    gpuUtil: 50,
    memUtil: 20,
  })),
);
beforeEach(() => {
  vi.resetAllMocks();
  mocks.metrics.mockImplementation(() =>
    Response.json({ runInfo: { id: 123 }, artifacts: [{ name: 'h200', data: metricRows }] }),
  );
  mocks.benchmarks.mockImplementation(() => Response.json([]));
  mocks.unofficial.mockImplementation(() => Response.json({ benchmarks: [], evaluations: [] }));
  mocks.submissions.mockImplementation(() => Response.json({ summary: [], volume: [] }));
});
const correlation = async (query: string) => {
  const response = await gpu(req('gpu-metrics', `runId=123&chartView=correlation${query}`));
  return response.json();
};

const curve = (scale: number, date: string) =>
  [
    [20, 9000, 1],
    [40, 8000, 0],
    [60, 3000, 1],
  ].map(([interactivity, throughput, powerValid], index) =>
    agenticRow({
      id: scale * 100 + index,
      conc: 3 - index,
      date: scale === 2 && index === 0 ? '2026-09-08' : date,
      run_url:
        scale === 2 && index === 0
          ? 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/122'
          : agenticRow().run_url,
      curve_workflow_run_id: scale * 1000,
      curve_date: date,
      metrics: {
        ...agenticRow().metrics,
        p90_itl: 1 / interactivity,
        tput_per_gpu: throughput * scale,
        input_tput_per_gpu: throughput * scale * 0.9,
        output_tput_per_gpu: throughput * scale * 0.1,
        power_valid: powerValid,
      },
    }),
  );

const nvl72Tray = (metrics: Record<string, number>, sensor: 'grace_socket' | 'module') =>
  agenticRow({
    hardware: 'gb300',
    prefill_tp: 4,
    decode_tp: 4,
    num_prefill_gpu: 4,
    num_decode_gpu: 4,
    power_audit: {
      cpu: { sensor_kind: sensor, expected_sockets: 2, observed_sockets: 2 },
    },
    metrics: { ...agenticRow().metrics, avg_total_gpu_power_w: 2400, ...metrics },
  });

/** The modeled per-gigawatt view of one row. */
async function priced(row: BenchmarkRow) {
  mocks.benchmarks.mockImplementation(() => Response.json([row]));
  const response = await gw(
    req(
      'profit-estimator-per-gigawatt',
      'model=DeepSeek-V4-Pro&target=45&priceSource=custom&powerBasis=modeled',
    ),
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  return body.data;
}

describe('new dashboard projections', () => {
  it('GPU visibility, axes, statistics and no-store match shared helpers', async () => {
    const result = await gpu(
      req('gpu-metrics', 'runId=123&gpus=1&metric=temperature&sort=mean&direction=desc'),
    );
    expect(result.headers.get('cache-control')).toContain('no-store');
    const body = await result.json();
    expect(body.rows).toEqual(metricRows.filter((r) => r.index === 1));
    expect(body.coverage).toBeNull();
    expect(body.chart).toEqual(
      Object.fromEntries(buildGroupedData(metricRows, new Set([1]), 'temperature')),
    );
    expect(body.stats).toHaveLength(2);
    expect(body.stats[0].gpuIndex).toBe(1);
    const corrResponse = await gpu(
      req(
        'gpu-metrics',
        'runId=123&gpus=0&chartView=correlation&corrXMetric=temperature&corrYMetric=power',
      ),
    );
    const corr = await corrResponse.json();
    expect(corr.chart).toEqual(
      buildCorrelationData(metricRows, new Set([0]), 'temperature', 'power'),
    );
  });
  it('preserves run-wide partial coverage when selecting one stored host', async () => {
    const coverage = { status: 'partial', missingArtifacts: ['gpu_metrics_missing_host'] };
    const artifact = 'gpu_metrics_run/host-a/gpu_metrics.csv';
    mocks.metrics.mockImplementation(() =>
      Response.json({
        runInfo: { id: 123 },
        coverage,
        artifactNames: [artifact, 'gpu_metrics_run/host-b/gpu_metrics.csv'],
        artifacts: [{ name: artifact, data: metricRows }],
      }),
    );
    const response = await gpu(
      req('gpu-metrics', `runId=123&artifact=${encodeURIComponent(artifact)}`),
    );
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.coverage).toEqual(coverage);
    expect(body.params.artifact).toBe(artifact);
    expect(body.artifacts).toHaveLength(2);
  });
  it('rejects invalid GPU indices, artifacts and unsafe IDs', async () => {
    for (const query of [
      'runId=123&gpus=9',
      'runId=123&artifact=missing',
      'runId=9007199254740992',
    ]) {
      const response = await gpu(req('gpu-metrics', query));
      expect(response.status).toBe(400);
    }
  });
  it('preserves sanitized upstream failure status', async () => {
    mocks.metrics.mockImplementation(() =>
      Response.json({ secret: 'do not expose' }, { status: 503 }),
    );
    const result = await gpu(req('gpu-metrics', 'runId=123'));
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ error: 'Source data unavailable' });
  });
  it('keeps the live reader status and reason for missing or retryable telemetry', async () => {
    for (const [status, body] of [
      [404, { error: 'No Chip metrics data found in artifacts', code: 'NO_TELEMETRY' }],
      [503, { error: 'Telemetry artifacts could not be downloaded', code: 'GITHUB_UNAVAILABLE' }],
    ] as const) {
      mocks.metrics.mockImplementation(() => Response.json(body, { status }));
      const result = await gpu(req('gpu-metrics', 'runId=123'));
      expect(result.status).toBe(status);
      expect(await result.json()).toEqual(body);
    }
  });
  it("returns the reader's all-chip statistics instead of recomputing them from GPU-filtered rows", async () => {
    const stats = [0, 1].map((gpuIndex) => ({
      gpuIndex,
      metric: 'power_w',
      count: 10,
      min: 0,
      max: 800,
      mean: 350,
      median: 300,
      p95: 750,
      p99: 790,
      stddev: 200,
    }));
    mocks.metrics.mockImplementation(() =>
      Response.json({
        runInfo: { id: 123 },
        artifacts: [{ name: 'h200', data: metricRows, series: { stats } }],
      }),
    );
    const response = await gpu(req('gpu-metrics', 'runId=123&gpus=0'));
    const body = await response.json();
    expect(body.stats).toEqual(stats.map(({ metric: _metric, ...stat }) => stat));
    expect(mocks.metrics.mock.calls[0][0].nextUrl.searchParams.get('runId')).toBe('123');
  });
  it('returns no statistics when the reader withholds them for incomplete samples', async () => {
    mocks.metrics.mockImplementation(() =>
      Response.json({
        runInfo: { id: 123 },
        artifacts: [{ name: 'h200', data: metricRows, series: { stats: [] } }],
      }),
    );
    const response = await gpu(req('gpu-metrics', 'runId=123'));
    const body = await response.json();
    expect(body.stats).toEqual([]);
  });

  it('reports the correlation y-axis it draws when the series has no temperature', async () => {
    const data = [
      { timestamp: '2026-09-08T00:00:00Z', index: 0, power: 100, smClock: 1500 },
      { timestamp: '2026-09-08T00:00:01Z', index: 0, power: 300, smClock: 1900 },
    ];
    mocks.metrics.mockImplementation(() =>
      Response.json({ runInfo: { id: 123 }, artifacts: [{ name: 'h200', data }] }),
    );
    const defaulted = await correlation('');
    expect(defaulted.params.corrYMetric).toBe('smClock');
    expect(defaulted.chart).toEqual([
      { x: 100, y: 1500, gpuIndex: 0, raw: data[0] },
      { x: 300, y: 1900, gpuIndex: 0, raw: data[1] },
    ]);
    const explicit = await correlation('&corrYMetric=temperature');
    expect(explicit.params.corrYMetric).toBe('temperature');
    expect(explicit.chart).toEqual([]);
  });
  it('empty calculator extension evidence remains empty, with resolved assumptions', async () => {
    for (const [view, handler] of [
      ['first-token', first],
      ['cache-reuse', cache],
      ['profit-estimator', profit],
      ['profit-estimator-per-gigawatt', gw],
    ] as const) {
      const query = `model=DeepSeek-V4-Pro${view.startsWith('profit') ? '&priceSource=custom&utilization=50&labCut=10&powerBasis=compare' : ''}`;
      const result = await handler(req(view, query));
      expect(result.status, JSON.stringify(await result.clone().json())).toBe(200);
      const body = await result.json();
      expect(body.view).toBe(view);
      if (view.startsWith('profit'))
        expect(body.params).toMatchObject({ utilization: 50, labCut: 10, powerBasis: 'compare' });
      if (view === 'cache-reuse') expect(body.data).toBeNull();
    }
  });
  it.each([
    ['profit-estimator', profit],
    ['profit-estimator-per-gigawatt', gw],
  ] as const)(
    '%s shares the DeepSeek V4 Pro default and preserves explicit targets',
    async (view, handler) => {
      const baseRow = agenticRow();
      const row = agenticRow({ metrics: { ...baseRow.metrics, p90_itl: 1 / 190 } });
      mocks.benchmarks.mockImplementation(() =>
        Response.json([
          row,
          agenticRow({
            id: 2,
            conc: 32,
            metrics: {
              ...row.metrics,
              p90_itl: 1 / 20,
              tput_per_gpu: 9000,
              input_tput_per_gpu: 8100,
              output_tput_per_gpu: 900,
            },
          }),
        ]),
      );
      const response = await handler(req(view, 'model=DeepSeek-V4-Pro'));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params).toMatchObject({ target: 170, priceSource: 'list', labCut: 0 });
      expect(body.params.target).toBe(profitModelDefaults(Model.DeepSeek_V4_Pro).interactivity);
      expect(hardwareKeys(body.data)).toEqual(['b200_sglang']);

      const explicit = await handler(req(view, 'model=DeepSeek-V4-Pro&target=170'));
      expect(explicit.status).toBe(200);
      const explicitBody = await explicit.json();
      expect(explicitBody.data).toEqual(body.data);

      const custom = await handler(req(view, 'model=DeepSeek-V4-Pro&target=12'));
      expect(custom.status).toBe(200);
      const customBody = await custom.json();
      expect(customBody.params.target).toBe(12);
      expect(customBody.data).not.toEqual(body.data);
    },
  );
  it.each([
    [Model.Kimi_K3, 'kimik3', 60],
    [Model.GLM_5_2, 'glm5.2', 135],
    [Model.MiniMax_M3, 'minimaxm3', 115],
    [Model.DeepSeek_V4_Pro, 'dsv4', 170],
    [Model.DeepSeek_V4_1_Flash, 'dsv41flash', 150],
    [Model.Muse_Spark_Open, 'musespark', 100],
  ] as const)(
    'prices supported agentic model %s at its default through both public profit views',
    async (model, dbKey, target) => {
      const baseRow = agenticRow({ model: dbKey });
      const firstRow = agenticRow({
        model: dbKey,
        metrics: { ...baseRow.metrics, p90_itl: 1 / 250 },
      });
      mocks.benchmarks.mockImplementation(() =>
        Response.json([
          firstRow,
          agenticRow({
            id: 2,
            model: dbKey,
            conc: 32,
            metrics: {
              ...firstRow.metrics,
              p90_itl: 1 / 20,
              tput_per_gpu: 9000,
              input_tput_per_gpu: 8100,
              output_tput_per_gpu: 900,
            },
          }),
        ]),
      );
      for (const [view, handler] of [
        ['profit-estimator', profit],
        ['profit-estimator-per-gigawatt', gw],
      ] as const) {
        const query = `model=${encodeURIComponent(model)}&priceSource=custom`;
        const response = await handler(req(view, query));
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.params).toMatchObject({ model, sequence: 'agentic-traces', target });
        expect(hardwareKeys(body.data)).toEqual(['b200_sglang']);
        expect(body.data.rows[0].profit).toBeTypeOf('number');
        if (model === Model.Muse_Spark_Open) {
          const listResponse = await handler(req(view, `model=${encodeURIComponent(model)}`));
          expect(listResponse.status).toBe(200);
          const listBody = await listResponse.json();
          expect(listBody.params).toMatchObject({ target: 100, priceSource: 'list', labCut: 30 });
          expect(listBody.pricing).toEqual({
            source: 'normalized',
            inputPerMillion: 1.25,
            cachedInputPerMillion: 0.15,
            outputPerMillion: 4.25,
          });
          expect(listBody.data.rows[0].profit).toBeTypeOf('number');
        }

        const overridden = await handler(req(view, `${query}&target=35`));
        expect(overridden.status).toBe(200);
        const overriddenBody = await overridden.json();
        expect(overriddenBody.params.target).toBe(35);
      }
    },
  );
  it.each([
    ['profit-estimator', profit],
    ['profit-estimator-per-gigawatt', gw],
  ] as const)(
    '%s applies model defaults to official and unofficial runs',
    async (view, handler) => {
      for (const [model, dbKey, target] of [
        ['DeepSeek-V4-Pro', 'dsv4', 170],
        ['Muse-Spark-Open', 'musespark', 100],
      ] as const) {
        const low = agenticRow({
          model: dbKey,
          metrics: {
            ...agenticRow().metrics,
            p90_itl: 1 / 20,
            tput_per_gpu: 9000,
            input_tput_per_gpu: 8100,
            output_tput_per_gpu: 900,
          },
        });
        const high = agenticRow({
          model: dbKey,
          id: 2,
          conc: 2,
          metrics: {
            ...low.metrics,
            p90_itl: 1 / 250,
            tput_per_gpu: 6000,
            input_tput_per_gpu: 5400,
            output_tput_per_gpu: 600,
          },
        });
        mocks.benchmarks.mockImplementation(() => Response.json([low, high]));
        const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456';
        mocks.unofficial.mockImplementation(() =>
          Response.json({
            benchmarks: [
              { ...low, id: 456, hardware: 'b300', run_url: runUrl },
              { ...high, id: 457, hardware: 'b300', run_url: runUrl },
            ],
            evaluations: [],
          }),
        );

        const response = await handler(
          req(view, `model=${model}&priceSource=list&unofficialrun=456`),
        );
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.params.target).toBe(target);
        expect(hardwareKeys(body.data)).toEqual(['b200_sglang']);
        expect(hardwareKeys(body.overlays)).toEqual(['b300_sglang']);
      }
    },
  );
  it.each([
    ['profit-estimator', profit],
    ['profit-estimator-per-gigawatt', gw],
  ] as const)(
    '%s uses roofline pricing even for legacy cache mode requests',
    async (view, handler) => {
      const row = agenticRow();
      mocks.benchmarks.mockImplementation(() =>
        Response.json([
          {
            ...row,
            metrics: { ...row.metrics, theoretical_cache_hit_rate: 0.98 },
          },
        ]),
      );
      const query =
        'model=DeepSeek-V4-Pro&target=45&priceSource=custom&inputPrice=1&cachedInputPrice=0&outputPrice=1';
      const read = async (suffix = '') => {
        const response = await handler(req(view, query + suffix));
        expect(response.status).toBe(200);
        return response.json();
      };
      const implicit = await read();
      expect(implicit.params.cacheHitMode).toBe('theoretical');
      // At $1/M uncached tokens, charge 600 output tok/s plus 2% of 5,400 input tok/s.
      expect(implicit.data.rows[0].revenuePerGpuHour).toBeCloseTo((708 * 3600) / 1e6, 6);
      for (const mode of ['theoretical', 'actual', 'Actual', 'THEORETICAL', '']) {
        const legacy = await read(`&cacheHitMode=${mode}`);
        expect(legacy.params.cacheHitMode).toBe('theoretical');
        expect(legacy.data).toEqual(implicit.data);
      }

      mocks.benchmarks.mockImplementation(() => Response.json([row]));
      const fallback = await read();
      // The measured 90% hit rate leaves 540 input tok/s to charge.
      expect(fallback.data.rows[0].revenuePerGpuHour).toBeCloseTo((1140 * 3600) / 1e6, 6);
      const invalid = await handler(req(view, `${query}&cacheHitMode=unknown`));
      expect(invalid.status).toBe(400);
      const duplicate = await handler(
        req(view, `${query}&cacheHitMode=actual&cacheHitMode=theoretical`),
      );
      expect(duplicate.status).toBe(400);
    },
  );

  it('exact-run and public-overlay selectors are forwarded only to fixed GET handlers', async () => {
    await first(
      req(
        'first-token',
        'model=DeepSeek-V4-Pro&runId=123&unofficialrun=456&caps=1,2&costType=output',
      ),
    );
    const query: BenchmarkRequestParams = mocks.benchmarks.mock.calls[0][0];
    expect(query.runId).toBe('123');
    expect(query.exactRun).toBe(true);
    expect(mocks.unofficial.mock.calls[0][0].nextUrl.pathname).toBe('/api/unofficial-run');
  });
  it.each([false, true])(
    'retains an explicitly selected overlay-only precision with official rows present: %s',
    async (hasOfficialRows) => {
      mocks.benchmarks.mockImplementation(() =>
        Response.json(hasOfficialRows ? [agenticRow()] : []),
      );
      mocks.unofficial.mockImplementation(() =>
        Response.json({
          benchmarks: [agenticRow({ id: 200, precision: 'fp8' })],
          evaluations: [],
        }),
      );
      const response = await first(
        req(
          'first-token',
          'model=DeepSeek-V4-Pro&precisions=fp8&unofficialrun=123&caps=1&minInteractivity=40',
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.precisions).toEqual(['fp8']);
      expect(body.data.measuredRows).toBe(0);
      expect(body.data.overlayMeasuredRows).toBe(1);
      expect(body.data.cells).toMatchObject([
        {
          series: { key: 'run:0' },
          winner: { precision: 'fp8', point: { sourceRow: { id: 200 } } },
        },
      ]);
    },
  );
  it.each([
    ['first-token', first],
    ['cache-reuse', cache],
    ['profit-estimator', profit],
    ['profit-estimator-per-gigawatt', gw],
  ] as const)('answers %s with FP4 and FP8 where the dashboard shows both', async (view, get) => {
    const chips = ['h100', 'h200', 'b200', 'b300', 'mi355x'];
    const model = 'glm5.3flash';
    mocks.benchmarks.mockImplementation(() =>
      Response.json([
        ...chips.map((hardware) => agenticRow({ model, hardware, precision: 'fp8' })),
        ...chips.slice(1).map((hardware) => agenticRow({ model, hardware, precision: 'fp4' })),
      ]),
    );
    const pricing = view.startsWith('profit') ? '&priceSource=custom' : '';
    const response = await get(req(view, `model=GLM-5.3-Flash${pricing}`));
    const { params } = await response.json();
    expect(params.precisions).toEqual(['fp4', 'fp8']);
  });
  it.each([
    [4, undefined],
    [5, undefined],
    [4, 'fp8'],
    [5, 'fp8'],
  ])(
    'keeps the official default alongside %s overlay curves unless precision %s is explicit',
    async (overlayCurveCount, precision) => {
      const hardwares = ['h100', 'h200', 'b200', 'b300', 'mi355x'];
      const officialRows = hardwares
        .slice(0, 4)
        .map((hardware, index) => agenticRow({ id: index + 1, hardware }));
      const overlayRows = hardwares
        .slice(0, overlayCurveCount)
        .map((hardware, index) => agenticRow({ id: index + 101, hardware, precision: 'fp8' }));
      mocks.benchmarks.mockImplementation(() => Response.json(officialRows));
      mocks.unofficial.mockImplementation(() =>
        Response.json({ benchmarks: overlayRows, evaluations: [] }),
      );
      const response = await first(
        req(
          'first-token',
          `model=DeepSeek-V4-Pro&unofficialrun=123&caps=1&minInteractivity=40${precision ? `&precisions=${precision}` : ''}`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.precisions).toEqual(precision ? ['fp8'] : ['fp4', 'fp8']);
      expect(body.data.measuredRows).toBe(precision ? 0 : 4);
      expect(body.data.overlayMeasuredRows).toBe(overlayCurveCount);
      expect(body.data.series.map((series: { key: string }) => series.key)).toEqual(
        precision ? ['run:0'] : ['vendor:NVIDIA', 'run:0'],
      );
      const overlayWinner = body.data.cells.at(-1).winner;
      expect(overlayWinner.precision).toBe('fp8');
      expect(overlayRows.map((row) => row.id)).toContain(overlayWinner.point.sourceRow.id);
    },
  );
  it.each([
    ['123, 456', ''],
    ['123,123,456', '/attempts/1'],
  ])('keeps normalized overlay identities distinct for %s', async (runIds, suffix) => {
    mocks.unofficial.mockImplementation(() =>
      Response.json({
        benchmarks: [
          agenticRow({ id: 123 }),
          agenticRow({
            id: 456,
            run_url: `https://github.com/SemiAnalysisAI/InferenceX/actions/runs/456${suffix}`,
          }),
        ],
        evaluations: [],
      }),
    );
    const response = await first(
      req(
        'first-token',
        `model=DeepSeek-V4-Pro&unofficialrun=${encodeURIComponent(runIds)}&caps=1&minInteractivity=40`,
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.series.map((series: { key: string }) => series.key)).toEqual([
      'run:0',
      'run:1',
    ]);
    expect(
      body.data.cells.map(
        (cell: { winner: { runIndex: number; point: { sourceRow: BenchmarkRow } } }) => [
          cell.winner.runIndex,
          cell.winner.point.sourceRow.id,
        ],
      ),
    ).toEqual([
      [0, 123],
      [1, 456],
    ]);
  });
  it.each(['', '&precisions=fp8'])(
    'fetches overlays once per comparison request and preserves precision selection %s',
    async (precision) => {
      mocks.benchmarks.mockImplementation(() => Response.json([agenticRow()]));
      let overlay = agenticRow({ id: 456, hardware: 'b300', precision: 'fp8' });
      mocks.unofficial.mockImplementation(() =>
        Response.json({ benchmarks: [overlay], evaluations: [] }),
      );
      const query = `model=DeepSeek-V4-Pro&date=2026-09-11&dates=2026-09-09,2026-09-10&unofficialrun=456&target=45&priceSource=custom${precision}`;
      const response = await profit(req('profit-estimator', query));
      expect(response.status).toBe(200);
      const body = await response.json();
      const firstFetchCount = mocks.unofficial.mock.calls.length;
      expect(body.params.precisions).toEqual(precision ? ['fp8'] : ['fp4', 'fp8']);
      expect(hardwareKeys(body.data)).toEqual(precision ? [] : ['b200_sglang']);
      expect(hardwareKeys(body.overlays)).toEqual(['b300_sglang']);
      expect(body.comparisons.map((comparison: { data: unknown }) => comparison.data)).toEqual([
        body.data,
        body.data,
      ]);

      overlay = { ...overlay, hardware: 'mi355x' };
      const freshResponse = await profit(req('profit-estimator', query));
      expect(freshResponse.status).toBe(200);
      const fresh = await freshResponse.json();
      expect(hardwareKeys(fresh.overlays)).toEqual(['mi355x_sglang']);
      expect(fresh.comparisons).toEqual(body.comparisons);
      expect([firstFetchCount, mocks.unofficial.mock.calls.length]).toEqual([1, 2]);
    },
  );
  it.each(['modeled'])(
    'uses exact comparison snapshots with %s power while keeping the primary date cutoff',
    async (powerBasis: string) => {
      const rows = [
        agenticRow({ id: 90, hardware: 'mi355x', date: '2026-09-09' }),
        agenticRow({ id: 100 }),
      ];
      const pinned = agenticRow({ id: 789, hardware: 'b300', date: '2026-09-08' });
      mocks.benchmarks.mockImplementation((query: BenchmarkRequestParams) => {
        if (query.runId === '789' && query.exactRun) return Response.json([pinned]);
        const date = query.date!;
        return Response.json(
          rows.filter((row) => (query.exact ? row.date === date : row.date <= date)),
        );
      });
      const response = await gw(
        req(
          'profit-estimator-per-gigawatt',
          `model=DeepSeek-V4-Pro&date=2026-09-11&dates=2026-09-10,2026-09-10~r789&precisions=fp4&target=45&priceSource=custom&powerBasis=${powerBasis}`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.date).toBe('2026-09-11');
      expect(hardwareKeys(body.data)).toEqual(['b200_sglang', 'mi355x_sglang']);
      expect(body.comparisons.map((comparison: { entry: string }) => comparison.entry)).toEqual([
        '2026-09-10',
        '2026-09-10~r789',
      ]);
      expect(hardwareKeys(body.comparisons[0].data)).toEqual(['b200_sglang']);
      expect(hardwareKeys(body.comparisons[1].data)).toEqual(['b300_sglang']);
      expect(body.comparisons[0].data.skipped).toEqual([]);
      expect(body.comparisons[0].data.rows).toHaveLength(powerBasis === 'compare' ? 2 : 1);
      expect(body.comparisons[0].data.rows[0].revenuePerGpuHour).toBeCloseTo(5.8536, 4);
    },
  );

  it.each(['modeled', 'compare'])(
    'uses valid power curves at the same target in official, historical and overlay %s estimates',
    async (powerBasis) => {
      mocks.benchmarks.mockImplementation((query: BenchmarkRequestParams) =>
        Response.json(query.exact ? curve(2, '2026-09-09') : curve(1, '2026-09-10')),
      );
      mocks.unofficial.mockImplementation(() =>
        Response.json({ benchmarks: curve(3, '2026-09-10'), evaluations: [] }),
      );
      const query = `model=DeepSeek-V4-Pro&precisions=fp4&target=45&priceSource=custom&inputPrice=1&cachedInputPrice=1&outputPrice=1&powerBasis=${powerBasis}&dates=2026-09-09&unofficialrun=456`;
      const response = await gw(
        req('profit-estimator-per-gigawatt', `${query}&throughputMode=interpolated`),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      for (const [output, scale] of [
        [body.data, 1],
        [body.comparisons[0].data, 2],
        [body.overlays, 3],
      ]) {
        expect(output.skipped).toEqual([]);
        expect(output.rows).toHaveLength(powerBasis === 'compare' ? 2 : 1);
        for (const row of output.rows)
          expect(row.revenuePerGpuHour).toBeCloseTo(17.159765625 * scale);
      }
      const provisioned = await gw(
        req(
          'profit-estimator-per-gigawatt',
          `${query.replace(`powerBasis=${powerBasis}`, 'powerBasis=provisioned')}&throughputMode=interpolated`,
        ),
      );
      const baseline = await provisioned.json();
      expect(baseline.data.rows).toHaveLength(1);
      expect(baseline.data.rows[0].revenuePerGpuHour).toBeGreaterThan(17.159765625);
      const measured = await gw(req('profit-estimator-per-gigawatt', query));
      const strict = await measured.json();
      expect(strict.params.throughputMode).toBe('measured');
      for (const [output, scale] of [
        [strict.data, 1],
        [strict.comparisons[0].data, 2],
        [strict.overlays, 3],
      ]) {
        expect(output.rows).toHaveLength(powerBasis === 'compare' ? 2 : 1);
        for (const row of output.rows) {
          expect(row.measuredInteractivity).toBe(60);
          expect(row.throughputPerChip).toBe(3000 * scale);
          expect(row.revenuePerGpuHour).toBeCloseTo(10.8 * scale);
        }
      }
    },
  );
  const grace = {
    cpu_power_valid: 1,
    avg_cpu_socket_power_w: 98.066,
    avg_total_cpu_power_w: 196.132,
  };
  it('retains provisioned NVL72 estimates with invalid GPU telemetry and explains missing measured power', async () => {
    mocks.benchmarks.mockImplementation(() =>
      Response.json([nvl72Tray({ power_valid: 0 }, 'grace_socket')]),
    );
    for (const powerBasis of ['compare', 'modeled']) {
      const response = await gw(
        req(
          'profit-estimator-per-gigawatt',
          `model=DeepSeek-V4-Pro&target=45&priceSource=custom&powerBasis=${powerBasis}`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.data.rows).toHaveLength(powerBasis === 'compare' ? 1 : 0);
      if (powerBasis === 'compare') {
        expect(body.data.rows[0].powerLabel).toBe('All in Provisioned');
        expect(body.data.rows[0].powerSource).toBeUndefined();
      }
      expect(body.data.skipped).toMatchObject([{ reason: 'no-measured-power' }]);
    }
  });
  it.each([
    ['GPU-only telemetry', {}, 'grace_socket'],
    ['a module-sensor CPU audit', grace, 'module'],
  ] as const)(
    'prices NVL72 trays with %s on the modeled Grace sockets',
    async (_name, metrics, sensor) => {
      mocks.benchmarks.mockImplementation(() => Response.json([nvl72Tray(metrics, sensor)]));
      const response = await gw(
        req(
          'profit-estimator-per-gigawatt',
          'model=DeepSeek-V4-Pro&target=45&priceSource=custom&powerBasis=compare',
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.data.skipped).toEqual([]);
      expect(body.data.rows.map((row: { powerSource?: unknown }) => row.powerSource)).toEqual([
        undefined,
        {
          topology: 'nvl72-tray',
          cpu: 'modeled',
          pue: 1.1,
          modelRevision: SYSTEM_POWER_MODEL_REVISION,
        },
      ]);
    },
  );
  it('prices an NVL72 aggregate on its measured GPU and Grace-socket rack share', async () => {
    const trays = agenticRow({
      hardware: 'gb300',
      is_multinode: true,
      prefill_tp: 16,
      decode_tp: 16,
      num_prefill_gpu: 16,
      num_decode_gpu: 16,
      power_audit: {
        cpu: { sensor_kind: 'grace_socket', expected_sockets: 8, observed_sockets: 8 },
      },
      metrics: {
        ...agenticRow().metrics,
        avg_power_w: 594.191,
        avg_total_gpu_power_w: 9507.056,
        ...grace,
        avg_total_cpu_power_w: 784.528,
      },
    });
    mocks.benchmarks.mockImplementation(() => Response.json([trays]));
    const response = await gw(
      req(
        'profit-estimator-per-gigawatt',
        'model=DeepSeek-V4-Pro&target=45&priceSource=custom&powerBasis=compare',
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.skipped).toEqual([]);
    expect(body.data.rows.map((row: { powerSource?: unknown }) => row.powerSource)).toEqual([
      undefined,
      {
        topology: 'nvl72-tray',
        cpu: 'measured',
        pue: 1.1,
        modelRevision: SYSTEM_POWER_MODEL_REVISION,
      },
    ]);
  });
  it('prices a whole x86 chassis on its measured RAPL CPU packages', async () => {
    const rapl = agenticRow({
      hardware: 'mi355x',
      power_audit: {
        cpu: { sensor_kind: 'rapl_package', expected_sockets: 2, observed_sockets: 2 },
      },
      metrics: {
        ...agenticRow().metrics,
        cpu_power_valid: 1,
        avg_cpu_socket_power_w: 210.25,
        avg_total_cpu_power_w: 420.5,
      },
    });
    const measured = await priced(rapl);
    const modeled = await priced({ ...rapl, power_audit: undefined });
    expect(measured.skipped).toEqual([]);
    const source = { topology: 'chassis', pue: AIR_COOLED_SYSTEM_PUE };
    expect([measured.rows[0].powerSource, modeled.rows[0].powerSource]).toEqual([
      { ...source, cpu: 'measured', modelRevision: SYSTEM_POWER_MODEL_REVISION },
      { ...source, cpu: 'modeled', modelRevision: SYSTEM_POWER_MODEL_REVISION },
    ]);
    // The measured packages change the per-GPU budget, so a gigawatt buys other GPU-hours.
    expect(measured.rows[0].gpuHours).not.toBeCloseTo(modeled.rows[0].gpuHours, 0);
  });
  it.each(['modeled'])(
    'labels full-chassis extrapolation for official and overlay %s estimates',
    async (powerBasis: string) => {
      const partial = agenticRow({
        prefill_tp: 4,
        decode_tp: 4,
        num_prefill_gpu: 4,
        num_decode_gpu: 4,
        metrics: { ...agenticRow().metrics, avg_total_gpu_power_w: 2400 },
      });
      mocks.benchmarks.mockImplementation(() => Response.json([partial]));
      mocks.unofficial.mockImplementation(() =>
        Response.json({ benchmarks: [{ ...partial, id: 456 }], evaluations: [] }),
      );
      const response = await gw(
        req(
          'profit-estimator-per-gigawatt',
          `model=DeepSeek-V4-Pro&target=45&priceSource=custom&powerBasis=${powerBasis}&unofficialrun=456`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      for (const output of [body.data, body.overlays]) {
        expect(output.skipped).toEqual([]);
        expect(output.rows.map((row: { powerLabel: string }) => row.powerLabel)).toEqual(
          powerBasis === 'compare'
            ? ['All in Provisioned', 'All in Measured · Full-chassis extrapolation']
            : ['Full-chassis extrapolation'],
        );
      }
    },
  );
  it('rejects unsupported extension options rather than silently ignoring them', async () => {
    for (const query of [
      'caps=-1',
      'caps=2,abc',
      'caps=2,0',
      'caps=2,-1',
      'caps=2,Infinity',
      'caps=2,',
      'costProvider=costn',
      'chipBasis=decode',
      'surprise=true',
      'runId=0',
      'date=2026-02-30',
    ]) {
      const response = await first(req('first-token', `model=DeepSeek-V4-Pro&${query}`));
      expect(response.status).toBe(400);
    }
    const invalidUtilization = await profit(
      req('profit-estimator', 'model=DeepSeek-V4-Pro&priceSource=custom&utilization=101'),
    );
    expect(invalidUtilization.status).toBe(400);
  });
  it('sorts and deduplicates valid first-token caps', async () => {
    const response = await first(req('first-token', 'model=DeepSeek-V4-Pro&caps=5,2,2,0.5'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.caps).toEqual([0.5, 2, 5]);
  });
  it('leaves the placeholder deployment of a private preview out of first-token winners', async () => {
    const placeholder = agenticRow({
      model: 'minimaxm4',
      hardware: 'gb300',
      spec_method: 'mtp',
      prefill_tp: 1,
      decode_tp: 1,
      num_prefill_gpu: 1,
      num_decode_gpu: 1,
      offload_mode: 'undisclosed',
    });
    mocks.benchmarks.mockImplementation(() => Response.json([placeholder]));
    const response = await first(req('first-token', 'model=MiniMax-M4&minInteractivity=30'));
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.cells[0].winner).toMatchObject({ hwKey: 'gb300_sglang', ttft: 0.5 });
    expect(data.cells[0].winner.point.sourceRow.metrics.tput_per_gpu).toBe(6000);
    expect(JSON.stringify(data)).not.toMatch(
      /"(?:num_\w+|prefill_\w+|decode_\w+|offload_mode|disagg|is_multinode|dp_attention|image|tp|ep)":/u,
    );

    mocks.benchmarks.mockImplementation(() => Response.json([agenticRow()]));
    const known = await first(req('first-token', 'model=DeepSeek-V4-Pro&minInteractivity=30'));
    const { data: knownData } = await known.json();
    expect(knownData.cells[0].winner.point.sourceRow.num_decode_gpu).toBe(8);
  });
  it('echoes the first-token chip basis and keeps it off views without the control', async () => {
    for (const chipBasis of ['pool', 'total']) {
      const response = await first(
        req('first-token', `model=DeepSeek-V4-Pro&costType=output&chipBasis=${chipBasis}`),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.chipBasis).toBe(chipBasis);
    }
    const defaulted = await first(req('first-token', 'model=DeepSeek-V4-Pro'));
    const defaultedBody = await defaulted.json();
    expect(defaultedBody.params.chipBasis).toBe('pool');
    const profitResponse = await profit(
      req('profit-estimator', 'model=DeepSeek-V4-Pro&chipBasis=total'),
    );
    expect(profitResponse.status).toBe(400);
  });
  it('empty submission history is a successful empty view', async () => {
    const result = await submissions(
      req('submissions', 'search=notfound&lines=amd&mode=cumulative'),
    );
    const body = await result.json();
    expect(result.status).toBe(200);
    expect(body.rows).toEqual([]);
    expect(body.series).toEqual([{ key: 'amd', points: [] }]);
  });
  it('defaults submission series to every vendor with submissions plus total', async () => {
    mocks.submissions.mockImplementationOnce(() =>
      Response.json({
        summary: [],
        volume: [
          { date: '2026-08-22', hardware: 'jalapeno', datapoints: 4 },
          { date: '2026-08-26', hardware: 'tpuv7', datapoints: 3 },
          { date: '2026-08-26', hardware: 'h200', datapoints: 5 },
        ],
      }),
    );
    const result = await submissions(req('submissions', 'mode=cumulative'));
    const body = await result.json();
    expect(result.status).toBe(200);
    expect(body.params.lines).toEqual(['nvidia', 'openai', 'google', 'total']);
    expect(
      Object.fromEntries(
        body.series.map((line: { key: string; points: { value: number }[] }) => [
          line.key,
          line.points.map((point) => point.value),
        ]),
      ),
    ).toEqual({ nvidia: [0, 5], openai: [4, 4], google: [0, 3], total: [4, 12] });
  });
});

describe('cache-reuse recipe selection', () => {
  const query = 'model=DeepSeek-V4-Pro&scenario=agentic-traces&precisions=fp4';
  const linked = 'agg|sn|p1x8/1/-|d1x16/1/-|g8+16|spec-none|offload-on|';
  const rows = [
    agenticRow({ id: 1, conc: 8 }),
    agenticRow({ id: 2, conc: 16 }),
    agenticRow({
      id: 3,
      conc: 16,
      decode_tp: 16,
      num_decode_gpu: 16,
      offload_mode: 'on',
      metrics: {
        ...agenticRow().metrics,
        server_gpu_cache_hit_rate: 0.6,
        server_cpu_cache_hit_rate: 0.2,
      },
    }),
  ];
  it('returns the selected recipe without mixing another recipe at the same concurrency', async () => {
    mocks.benchmarks.mockImplementation(() => Response.json(rows));
    const response = await cache(
      req('cache-reuse', `${query}&recipe=${encodeURIComponent('TP16 · KV offload')}`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.recipe).toBe('TP16 · KV offload');
    expect(body.data.recipes).toHaveLength(2);
    expect(body.data.recipe).toBe('TP16 · KV offload');
    expect(body.data.bars).toHaveLength(1);
    expect(body.data.bars[0]).toMatchObject({ concurrency: 16, share: { hbm: 0.6, host: 0.2 } });
    expect(body.data.bars[0].point.sourceRow.id).toBe(3);
  });
  it('offers recipe selection for overlay-only configurations', async () => {
    mocks.unofficial.mockImplementation(() => Response.json({ benchmarks: rows, evaluations: [] }));
    const response = await cache(
      req('cache-reuse', `${query}&unofficialrun=123&recipe=${encodeURIComponent(linked)}`),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.params.recipe).toBe('TP16 · KV offload');
    expect(body.data.recipes).toHaveLength(2);
    expect(body.data.series).toHaveLength(1);
    expect(body.data.bars).toHaveLength(1);
    expect(body.data.bars[0]).toMatchObject({ seriesKey: 'run:0', share: { hbm: 0.6, host: 0.2 } });
  });
  it.each(['', '&recipe=unknown'])(
    'uses the dashboard default for missing or stale recipe keys (%s)',
    async (suffix) => {
      mocks.benchmarks.mockImplementation(() => Response.json(rows));
      const response = await cache(req('cache-reuse', query + suffix));
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.params.recipe).toBe('TP8 · no offload');
      expect(
        body.data.bars.map((bar: { point: { sourceRow: BenchmarkRow } }) => bar.point.sourceRow.id),
      ).toEqual([1, 2]);
    },
  );
});

// None of the cells asserted here contain a comma or a quote.
const table = async (response: Response) => {
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toContain('text/csv');
  const text = await response.text();
  const [header, ...lines] = text.trim().split(/\r?\n/u);
  const columns = header.split(',');
  return {
    columns,
    rows: lines.map((line) =>
      Object.fromEntries(line.split(',').map((cell, index) => [columns[index], cell])),
    ),
  };
};

describe('format=csv on the calculator extension views', () => {
  const views = [
    ['first-token', first, FIRST_TOKEN_CSV_COLUMNS],
    ['cache-reuse', cache, CACHE_REUSE_CSV_COLUMNS],
    ['profit-estimator', profit, PROFIT_CSV_COLUMNS],
    ['profit-estimator-per-gigawatt', gw, PROFIT_CSV_COLUMNS],
  ] as const;

  it.each(views)('%s keeps its header without rows and rejects other formats', async (...args) => {
    const [view, handler, columns] = args;
    const empty = await table(await handler(req(view, 'model=DeepSeek-V4-Pro&format=csv')));
    expect(empty.columns).toEqual([...columns]);
    const rejected = await handler(req(view, 'model=DeepSeek-V4-Pro&format=xml'));
    const body = await rejected.json();
    expect(rejected.status).toBe(400);
    expect(body.param).toBe('format');
    const json = await handler(req(view, 'model=DeepSeek-V4-Pro'));
    const jsonBody = await json.json();
    expect(jsonBody.params.format).toBe('json');
  });

  it('exports one first-token row per cap and series, empty without a winner', async () => {
    mocks.benchmarks.mockImplementation(() => Response.json([agenticRow()]));
    const query = 'model=DeepSeek-V4-Pro&minInteractivity=30&caps=0.1,2';
    const json = await first(req('first-token', query));
    const { data } = await json.json();
    const { rows } = await table(await first(req('first-token', `${query}&format=csv`)));
    expect(rows).toHaveLength(data.cells.length);
    const missed = rows.find((row) => row.capSeconds === '0.1')!;
    expect([missed.hwKey, missed.tp, missed.cost]).toEqual(['', '', '']);
    const won = rows.find((row) => row.capSeconds === '2')!;
    const { winner } = data.cells.find((cell: { cap: number }) => cell.cap === 2);
    expect(won).toMatchObject({ hwKey: winner.hwKey, tp: '8', ttft: '0.5', concurrency: '16' });
    expect(Number(won.cost)).toBe(winner.cost);
  });

  it('exports the cache tiers, leaving host empty where tiers are combined', async () => {
    const split = agenticRow({
      metrics: {
        ...agenticRow().metrics,
        server_gpu_cache_hit_rate: 0.6,
        server_cpu_cache_hit_rate: 0.2,
      },
    });
    mocks.benchmarks.mockImplementation(() => Response.json([split]));
    const query = 'model=DeepSeek-V4-Pro&precisions=fp4';
    const json = await cache(req('cache-reuse', query));
    const { data } = await json.json();
    const { rows } = await table(await cache(req('cache-reuse', `${query}&format=csv`)));
    expect(rows).toHaveLength(data.bars.length);
    expect(rows[0]).toMatchObject({
      hwKey: 'b200_sglang',
      precision: 'fp4',
      concurrency: '16',
      hbm: '0.6',
      host: '0.2',
      combined: 'false',
      recipe: data.recipe,
    });
    const combined = cacheReuseCsvRows({
      ...data,
      bars: [
        {
          ...data.bars[0],
          share: { ...data.bars[0].share, combined: true, hostSource: null, host: 0 },
        },
      ],
    });
    expect(combined[0].host).toBeNull();
  });

  it.each([
    ['only the chip tier', { server_gpu_cache_hit_rate: 0.6 }, 0.6, null],
    ['only the CPU tier', { server_cpu_cache_hit_rate: 0.2 }, null, 0.2],
    [
      'a measured zero on both',
      { server_gpu_cache_hit_rate: 0, server_cpu_cache_hit_rate: 0 },
      0,
      0,
    ],
  ])('keeps an unmeasured cache tier missing with %s', async (_case, tiers, hbm, host) => {
    const { server_gpu_cache_hit_rate: _gpu, ...metrics } = agenticRow().metrics;
    mocks.benchmarks.mockImplementation(() =>
      Response.json([agenticRow({ metrics: { ...metrics, ...tiers } as BenchmarkRow['metrics'] })]),
    );
    const query = 'model=DeepSeek-V4-Pro&precisions=fp4';
    const json = await cache(req('cache-reuse', query));
    const { data } = await json.json();
    expect(data.bars[0].share).toMatchObject({ hbm, host });
    const { rows } = await table(await cache(req('cache-reuse', `${query}&format=csv`)));
    expect([rows[0].hbm, rows[0].host]).toEqual([String(hbm ?? ''), String(host ?? '')]);
  });

  it.each([
    ['profit-estimator', profit],
    ['profit-estimator-per-gigawatt', gw],
  ] as const)('exports the priced %s rows with their source', async (view, handler) => {
    mocks.benchmarks.mockImplementation(() => Response.json([agenticRow()]));
    mocks.unofficial.mockImplementation(() =>
      Response.json({
        benchmarks: [agenticRow({ id: 456, hardware: 'b300' })],
        evaluations: [],
      }),
    );
    const query =
      'model=DeepSeek-V4-Pro&date=2026-09-11&dates=2026-09-10&unofficialrun=456&target=45&priceSource=custom';
    const json = await handler(req(view, query));
    const body = await json.json();
    const { rows } = await table(await handler(req(view, `${query}&format=csv`)));
    const expected = [
      ...body.data.rows,
      ...body.overlays.rows,
      ...body.comparisons.flatMap((entry: { data: { rows: unknown[] } }) => entry.data.rows),
    ];
    expect(rows.map((row) => row.source)).toEqual(['official', 'overlay', 'comparison']);
    expect(rows.map((row) => row.comparison)).toEqual(['', '', '2026-09-10']);
    expect(rows.map((row) => Number(row.profit))).toEqual(expected.map((row) => row.profit));
    expect(rows.map((row) => Number(row.profitMargin))).toEqual(
      expected.map((row) => row.profit / row.revenue),
    );
    expect(rows.map((row) => row.powerTopology)).toEqual(
      expected.map((row) => row.powerSource?.topology ?? ''),
    );
  });

  it('withholds the layout of a private preview from every export and from cache-reuse JSON', async () => {
    const preview = agenticRow({
      model: 'minimaxm4',
      hardware: 'gb300',
      disagg: true,
      prefill_tp: 4,
      decode_tp: 4,
      num_prefill_gpu: 4,
      num_decode_gpu: 4,
      offload_mode: 'on',
    });
    // Ingest hoists string runtime metadata into metrics beside the numbers.
    const layoutMetrics = {
      kv_offloading: 'on',
      kv_offload_backend: 'mooncake',
      kv_offload_nvme_gb: 512,
      dcp_size: 4,
      pcp_size: 8,
      prefill_dcp_size: 4,
    } as unknown as Record<string, number>;
    const previews = [
      { ...preview, metrics: { ...preview.metrics, ...layoutMetrics } },
      { ...preview, id: 2, conc: 32, disagg: false, offload_mode: 'off' },
    ];
    mocks.benchmarks.mockImplementation(() => Response.json(previews));
    const query = 'model=MiniMax-M4&precisions=fp4';
    const { rows: caps } = await table(
      await first(req('first-token', `${query}&minInteractivity=30&caps=2&format=csv`)),
    );
    expect(caps[0]).toMatchObject({ hwKey: 'gb300_sglang', tp: '' });

    const json = await cache(req('cache-reuse', query));
    const { data, params } = await json.json();
    expect(data.bars).toHaveLength(2);
    expect(params.recipe).toBe('—');
    expect(data.recipes).toEqual([{ key: '—', label: '—', rows: 2, tiered: 2 }]);
    expect(JSON.stringify(data)).not.toMatch(/offload|dcp_size|pcp_size|mooncake/iu);
    expect(JSON.stringify(data)).not.toMatch(
      /"(?:num_\w+|prefill_\w+|decode_\w+|offload_mode|disagg|is_multinode|dp_attention|image|tp|ep)":/u,
    );
    const { rows: bars } = await table(await cache(req('cache-reuse', `${query}&format=csv`)));
    for (const recipe of [data.recipe, ...bars.map((bar) => bar.recipe)]) expect(recipe).toBe('—');

    const { rows: profits } = await table(
      await profit(req('profit-estimator', `${query}&target=45&priceSource=custom&format=csv`)),
    );
    expect(profits).toHaveLength(1);
    for (const row of profits) expect(row.powerTopology).toBe('');
  });
});
