import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, mock } from 'bun:test';
import { setSystemTime, useFakeTimers, useRealTimers } from '@/test/helpers';

import { resolveDrafterVariant, rowInDrafterVariant } from '@semianalysisai/inferencex-constants';

import type { BenchmarkRow } from '@/lib/api/api';

const { mockGetAllBenchmarksForHistory, mockGetDb } = {
  mockGetAllBenchmarksForHistory: vi.fn(),
  mockGetDb: vi.fn(() => 'mock-sql'),
};

mock.module('@semianalysisai/inferencex-db/connection', () => ({
  getDb: mockGetDb,
  FIXTURES_MODE: false,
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
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedText: (data: string, contentType: string) =>
    new Response(data, { headers: { 'Content-Type': contentType } }),
}));

import { buildImprovementWaterfall } from '@/components/inference/utils/improvement-waterfall';
import {
  groupTrendRowsByDate,
  buildTrendLines,
  trendMetricDependencies,
} from '@/components/inference/hooks/interpolated-trend-core';
import {
  buildFrontierHistory,
  comparisonBuckets,
  FRONTIER_COMPARISON_BUCKETS,
  frontierAreas,
  frontierChapters,
  frontierRegressions,
  leadMargins,
  averageSoftwareGain,
  commonSoftwareGainRate,
  softwareGainRates,
  softwareGainByInteractivity,
  softwareGains,
  territoryShares,
  vendorsAtOtherPrecisions,
} from '@/components/trends/frontier-history-core';

const { GET } = await import('./route');

function request(path: string): NextRequest {
  return new NextRequest(new URL(path, 'http://localhost'));
}

it('exposes the same waterfall steps as the dashboard without changing the default series', async () => {
  const path = '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&target=35';
  const response = await GET(request(`${path}&chart=waterfall`));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.params.chart).toBe('waterfall');
  expect(body.series.length).toBeGreaterThan(0);
  for (const series of body.series) {
    const expected = buildImprovementWaterfall(
      series.points.map((point: { date: string; value: number; synthetic?: boolean }) => ({
        ...point,
        x: 35,
      })),
    );
    expect(
      series.steps.map(
        ({ linksAvailable: _links, prLinks: _prs, ...step }: Record<string, unknown>) => step,
      ),
    ).toEqual(expected);
  }
  const csv = await GET(request(`${path}&chart=waterfall&format=csv`));
  expect(await csv.text()).toContain('runUrls,prLinks,linksAvailable');
  const invalid = await GET(request(`${path}&chart=invalid`));
  expect(invalid.status).toBe(400);
});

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
      tput_per_gpu: 300,
      output_tput_per_gpu: 280,
      input_tput_per_gpu: 20,
      median_ttft: 0.15,
      median_intvty: 35,
      median_e2el: 2.3,
    },
    date: '2026-03-01',
    run_url: null,
    ...overrides,
  } as BenchmarkRow;
}

function curve(date: string, hardware: string, framework: string, scale = 1): BenchmarkRow[] {
  return [
    [10, 500],
    [35, 300],
    [60, 100],
  ].map(([intvty, tput]) =>
    makeRow({
      hardware,
      framework,
      date,
      conc: 64 / (intvty / 10),
      metrics: {
        ...makeRow().metrics,
        median_intvty: intvty,
        tput_per_gpu: tput * scale,
        output_tput_per_gpu: tput * scale,
      },
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useFakeTimers();
  setSystemTime(new Date('2026-03-15T00:30:00Z'));
  mockGetAllBenchmarksForHistory.mockResolvedValue([
    ...curve('2026-02-01', 'h200', 'trt'),
    ...curve('2026-03-01', 'h200', 'trt', 1.2),
    ...curve('2026-02-01', 'mi300x', 'vllm'),
  ]);
});

afterEach(() => useRealTimers());

// Median and P90 disagree on purpose: at target 35, the P90 axis reads
// 300 → 360 (+60) while the median axis would read ~397 → 476.
const agenticCurve = (date: string, scale: number) =>
  [
    [10, 25, 500],
    [35, 45, 300],
    [60, 70, 100],
  ].map(([p90, median, tput]) =>
    makeRow({
      benchmark_type: 'agentic_traces',
      isl: null,
      osl: null,
      date,
      conc: Math.round(640 / p90),
      metrics: {
        ...makeRow().metrics,
        median_intvty: median,
        p90_intvty: p90,
        p90_itl: 1 / p90,
        tput_per_gpu: tput * scale,
        output_tput_per_gpu: tput * scale,
      },
    }),
  );

// Kimi K3.1 Pro history on three engines: SGLang (b300), vLLM (h200) and TRT-LLM (b200).
const kimiHistoryRows = (): BenchmarkRow[] =>
  [
    { framework: 'dynamo-sglang', hardware: 'b300', spec_method: 'draft_model' },
    { framework: 'vllm', hardware: 'h200', spec_method: 'mtp' },
    { framework: 'trt', hardware: 'b200', spec_method: 'none' },
  ].flatMap((engine) =>
    curve('2026-02-01', engine.hardware, engine.framework).map((row) => ({
      ...row,
      model: 'kimik3.1',
      spec_method: engine.spec_method,
    })),
  );

async function kimiTrendHardware(query: string): Promise<{ engine: unknown; hardware: string[] }> {
  const response = await GET(
    request(
      `/api/v1/views/historical?model=Kimi-K3.1-Pro&metric=tpPerGpu&target=35&extendToDate=2026-03-01${query}`,
    ),
  );
  const body = await response.json();
  return {
    engine: body.params.engine,
    hardware: body.series.map((series: { hwKey: string }) => series.hwKey.split('_')[0]).toSorted(),
  };
}

/** The hardware the dashboard's Historical Trends plots for that engine: the shared predicate. */
function uiTrendHardware(engine: string): string[] {
  const variant = resolveDrafterVariant('Kimi-K3.1-Pro', engine);
  return [
    ...new Set(
      kimiHistoryRows()
        .filter((row) => rowInDrafterVariant(variant, row.spec_method, row.framework))
        .map((row) => row.hardware),
    ),
  ].toSorted();
}

describe('GET /api/v1/views/historical', () => {
  it('matches dashboard history at P90 and rejects the median-only reachable range', async () => {
    const rows = curve('2026-03-01', 'h200', 'trt').map((row) => ({
      ...row,
      benchmark_type: 'agentic_traces' as const,
      isl: null,
      osl: null,
      metrics: {
        ...row.metrics,
        p90_full_response_itl: 1 / row.metrics.median_intvty,
        p90_itl: 1 / (row.metrics.median_intvty * 5),
        median_intvty: row.metrics.median_intvty * 2,
        p90_intvty: 999,
      },
    }));
    mockGetAllBenchmarksForHistory.mockResolvedValue(rows);
    for (const target of [10, 25, 35, 60, 70]) {
      const response = await GET(
        request(
          `/api/v1/views/historical?model=DeepSeek-R1-0528&sequence=agentic&metric=tpPerGpu&target=${target}&extendToDate=2026-03-01`,
        ),
      );
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.interactivity).toEqual({
        statistic: 'p90',
        field: 'p90_intvty',
        unit: 'tok/s/user',
      });
      const { trendLines } = buildTrendLines(
        groupTrendRowsByDate(rows, {
          selectedPrecisions: ['fp8'],
          selectedYAxisMetric: 'y_tpPerGpu',
          requestedMetrics: ['tpPerGpu'],
        }),
        { targetInteractivity: target, trendMetricKey: 'tpPerGpu', extendToDate: '2026-03-01' },
      );
      expect(
        body.series.map((series: { points: { value: number }[] }) =>
          series.points.map((point) => point.value),
        ),
      ).toEqual([...trendLines.values()].map((points) => points.map((point) => point.value)));
      if (target === 35) expect(body.series[0].points[0].value).toBeCloseTo(300, 10);
      if (target === 70) expect(body.series).toEqual([]);
    }
    const csv = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&sequence=agentic&metric=tpPerGpu&target=35&extendToDate=2026-03-01&format=csv',
      ),
    );
    expect(await csv.text()).toContain('35,p90,p90_intvty');
  });

  it('omits AgentX rows missing P90 latency rather than using supplied rate or median', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue(
      curve('2026-03-01', 'h200', 'trt').map((row) => ({
        ...row,
        benchmark_type: 'agentic_traces',
        isl: null,
        osl: null,
        metrics: { ...row.metrics, p90_intvty: 35 },
      })),
    );
    const response = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&sequence=agentic&metric=tpPerGpu&target=35',
      ),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.interactivity.statistic).toBe('p90');
    expect(body.series).toEqual([]);
  });

  it('builds interpolated trend lines at the target interactivity', async () => {
    const res = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&target=35&extendToDate=2026-03-01',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(mockGetAllBenchmarksForHistory).toHaveBeenCalledWith('mock-sql', ['dsr1'], 8192, 1024);
    expect(body.view).toBe('historical');
    expect(body.apiVersion).toBe('v1');
    expect(body.params).toMatchObject({
      model: 'DeepSeek-R1-0528',
      sequence: '8k/1k',
      metric: 'y_tpPerGpu',
      target: 35,
      precisions: ['fp8'],
    });
    expect(body.metric.key).toBe('tpPerGpu');
    expect(body.interactivity).toEqual({
      statistic: 'median',
      field: 'median_intvty',
      unit: 'tok/s/user',
    });

    expect(body.series.length).toBe(2);
    const h200 = body.series.find((s: { hwKey: string }) => s.hwKey.startsWith('h200'));
    expect(h200.points).toHaveLength(2);
    expect(h200.points[0]).toMatchObject({ date: '2026-02-01', value: 300 });
    expect(h200.points[1].date).toBe('2026-03-01');
    expect(body.hwKeysWithData.length).toBe(2);
  });

  it('applies chipBasis to disaggregated trend lines and rejects unknown values', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue(
      curve('2026-02-01', 'gb200', 'dynamo-trt').map((row) => ({
        ...row,
        disagg: true,
        is_multinode: true,
        prefill_num_workers: 1,
        decode_num_workers: 1,
        num_prefill_gpu: 4,
        num_decode_gpu: 12,
      })),
    );
    const value = async (chipBasis: string) => {
      const res = await GET(
        request(
          `/api/v1/views/historical?model=DeepSeek-R1-0528&metric=outputTputPerGpu&target=35&extendToDate=2026-02-01&chipBasis=${chipBasis}`,
        ),
      );
      const body = await res.json();
      expect(body.params.chipBasis).toBe(chipBasis);
      return body.series[0].points[0].value as number;
    };
    const pool = await value('pool');
    expect(pool).toBeCloseTo(300, 6);
    expect(await value('total')).toBeCloseTo((pool * 12) / 16, 6);

    const invalid = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&chipBasis=decode'),
    );
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json();
    expect(invalidBody.param).toBe('chipBasis');
  });

  it('extends shorter lines to the explicit end date with a synthetic point', async () => {
    const bodyRes = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&extendToDate=2026-03-01',
      ),
    );
    const body = await bodyRes.json();

    const mi300x = body.series.find((s: { hwKey: string }) => s.hwKey.startsWith('mi300x'));
    expect(body.params.extendToDate).toBe('2026-03-01');
    expect(mi300x.points).toHaveLength(2);
    expect(mi300x.points[1]).toMatchObject({ date: '2026-03-01', synthetic: true });
    expect(mi300x.points[1].value).toBe(mi300x.points[0].value);
  });

  it('lists the runs behind each measured point as the dashboard does', async () => {
    const runUrl = 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/777';
    const rows = [
      ...curve('2026-02-01', 'h200', 'trt'),
      ...curve('2026-02-15', 'h200', 'trt', 1.1),
    ].map((row) => ({ ...row, run_url: runUrl }));
    mockGetAllBenchmarksForHistory.mockResolvedValue(rows);
    const path =
      '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&target=35&extendToDate=2026-03-01';
    const [json, waterfall] = await Promise.all([
      GET(request(path)),
      GET(request(`${path}&chart=waterfall`)),
    ]);
    const { series } = await json.json();
    const [measured, , extended] = series[0].points;
    expect(measured.sources).toEqual([
      {
        date: '2026-02-01',
        runId: 777,
        runUrl,
        model: 'dsr1',
        precision: 'fp8',
        hwKey: 'h200_trt',
        benchmarkType: 'single_turn',
      },
    ]);
    expect(extended).toMatchObject({ synthetic: true, sources: [] });
    const { series: waterfallSeries } = await waterfall.json();
    expect(waterfallSeries[0].steps[0].sources).toEqual(measured.sources);

    const csv = await GET(request(`${path}&format=csv`));
    const csvText = await csv.text();
    const [header, first, , last] = csvText.trim().split(/\r?\n/u);
    expect(header.endsWith(',interactivityField,runUrls')).toBe(true);
    expect(first).toContain(runUrl);
    expect(last.endsWith(',[]')).toBe(true);
  });

  it('defaults to the current UTC date, preserving the last measured value', async () => {
    const res = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu'),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.params.extendToDate).toBe('2026-03-15');
    expect(body.series).toHaveLength(2);
    for (const series of body.series) {
      const lastMeasured = series.points.at(-2);
      expect(lastMeasured.synthetic).not.toBe(true);
      expect(series.points.at(-1)).toMatchObject({
        date: '2026-03-15',
        synthetic: true,
        value: lastMeasured.value,
      });
    }
  });

  it('applies vendor and date-range row filters', async () => {
    const amdRes = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&vendors=amd'),
    );
    const amd = await amdRes.json();
    expect(amd.series).toHaveLength(1);
    expect(amd.series[0].hwKey.startsWith('mi300x')).toBe(true);

    const earlyRes = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&end=2026-02-15&extendToDate=2026-02-01',
      ),
    );
    const early = await earlyRes.json();
    expect(early.params.end).toBe('2026-02-15');
    for (const series of early.series) {
      expect(series.points).toHaveLength(1);
      expect(series.points[0].date).toBe('2026-02-01');
    }
  });

  it('uses both Qwen3.8 Flash Next precisions even with four curves per precision', async () => {
    const rows = ['b200', 'b300', 'gb200', 'gb300'].flatMap((hardware) =>
      ['fp4', 'fp8'].flatMap((precision) =>
        agenticCurve('2026-12-15', 1).map((row) => ({
          ...row,
          model: 'qwen3.8next',
          hardware,
          precision,
        })),
      ),
    );
    mockGetAllBenchmarksForHistory.mockResolvedValue(rows);
    const path =
      '/api/v1/views/historical?model=Qwen3.8-Flash-Next&scenario=agentic-traces&metric=tpPerGpu&target=35';
    const response = await GET(request(path));
    const body = await response.json();
    expect(body.params.precisions).toEqual(['fp4', 'fp8']);
  });

  it('queries the agentic history for agentic-traces', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue([]);
    const res = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&sequence=agentic'),
    );
    expect(res.status).toBe(200);
    expect(mockGetAllBenchmarksForHistory).toHaveBeenCalledWith(
      'mock-sql',
      ['dsr1'],
      null,
      null,
      'agentic_traces',
    );
    const resBody = await res.json();
    expect(resBody.params.sequence).toBe('agentic-traces');
    expect(resBody.params.scenario).toBe('agentic-traces');
  });

  it('interpolates AgentX trends and waterfall steps at P90 interactivity', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue([
      ...agenticCurve('2026-02-01', 1),
      ...agenticCurve('2026-03-01', 1.2),
    ]);
    const res = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&sequence=agentic&target=35&chart=waterfall',
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const h200 = body.series.find((series: { hwKey: string }) => series.hwKey.startsWith('h200'));
    const measured = h200.points.filter((point: { synthetic?: boolean }) => !point.synthetic);
    expect(measured.map((point: { value: number }) => point.value)).toEqual([300, 360]);
    const gain = h200.steps.find((step: { kind: string }) => step.kind === 'gain');
    expect(gain.from).toBeCloseTo(300);
    expect(gain.delta).toBeCloseTo(60);
  });

  it('rejects unknown metrics and out-of-range targets', async () => {
    const badMetric = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=bogus'),
    );
    expect(badMetric.status).toBe(400);
    const badMetricBody = await badMetric.json();
    expect(badMetricBody.param).toBe('metric');

    // A trend value blends points whose cached share is Measured or Assumed, so it cannot be labelled.
    const activeToken = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=measuredJPerActiveToken'),
    );
    expect(activeToken.status).toBe(400);
    const activeTokenBody = await activeToken.json();
    expect(activeTokenBody.param).toBe('metric');
    // The per-query median and P90 likewise label their token weights Measured or Assumed per point.
    const queryP90 = await GET(
      request(
        '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=itModeledP90WhPerSuccessfulQuery',
      ),
    );
    expect(queryP90.status).toBe(400);
    const queryP90Body = await queryP90.json();
    expect(queryP90Body.param).toBe('metric');

    const utilization = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&utilization=100'),
    );
    const utilizationBody = await utilization.json();
    expect(utilization.status).toBe(400);
    expect(utilizationBody.param).toBe('utilization');

    const badTarget = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&target=0'),
    );
    expect(badTarget.status).toBe(400);
    const badTargetBody = await badTarget.json();
    expect(badTargetBody.param).toBe('target');
  });

  it('returns flat CSV rows when format=csv', async () => {
    const res = await GET(
      request('/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&format=csv'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const resText = await res.text();
    const [header, ...lines] = resText.trim().split(/\r?\n/);
    expect(header).toContain('hwKey');
    expect(header).toContain('date');
    expect(header).toContain('value');
    expect(lines.length).toBeGreaterThan(0);
  });
});

describe('GET /api/v1/views/historical?chart=frontier', () => {
  const path = '/api/v1/views/historical?model=DeepSeek-R1-0528&metric=tpPerGpu&chart=frontier';

  it('labels Trainium as Amazon without breaking the AWS filter or grouped series key', async () => {
    mockGetAllBenchmarksForHistory.mockResolvedValue([
      ...curve('2026-02-01', 'trn3', 'vllm'),
      ...curve('2026-02-01', 'h200', 'trt'),
    ]);
    const response = await GET(request(`${path}&groupBy=vendor&vendors=AWS`));
    const body = await response.json();
    expect(body.params.vendors).toEqual(['AWS']);
    expect(body.frontier.series).toEqual([
      expect.objectContaining({ key: 'AWS', vendor: 'AWS', label: 'Amazon' }),
    ]);
  });

  it('returns the same frontier history as the dashboard', async () => {
    const response = await GET(request(path));
    expect(response.status).toBe(200);
    const body = await response.json();
    const rows = await mockGetAllBenchmarksForHistory();
    const expected = buildFrontierHistory(rows, {
      selectedPrecisions: body.params.precisions,
      selectedYAxisMetric: 'tpPerGpu',
      metricKey: 'tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
      higherIsBetter: true,
      groupBy: 'gpu',
    });
    expect(body.params).toMatchObject({ chart: 'frontier', groupBy: 'gpu' });
    expect(body.series).toEqual([]);
    expect(body.frontier.dates).toEqual(expected.dates);
    expect(body.frontier.overtakes).toEqual(expected.overtakes);
    expect(body.frontier.series.map((s: { key: string }) => s.key)).toEqual(
      expected.series.map((s) => s.key),
    );
    expect(body.frontier.territory.at(-1).shares).toEqual(
      territoryShares(expected, expected.dates.length - 1),
    );
    const areas = frontierAreas(expected);
    const gains = softwareGains(expected);
    const buckets = comparisonBuckets(expected, FRONTIER_COMPARISON_BUCKETS);
    for (const series of body.frontier.series) {
      expect(series.areas).toEqual(areas.get(series.key));
      expect(series.softwareGain).toEqual(gains.get(series.key));
      expect(series.softwareGainByInteractivity).toEqual(
        softwareGainByInteractivity(expected, series.key, expected.dates.length - 1, buckets),
      );
      for (const days of [30, 60, 90])
        expect(series.softwareGainRate[days]).toEqual(
          softwareGainRates(expected, days).get(series.key),
        );
      expect(series.softwareGainAverage).toEqual(
        averageSoftwareGain(
          softwareGainByInteractivity(expected, series.key, expected.dates.length - 1, buckets),
        ),
      );
    }
    for (const days of [30, 60, 90])
      expect(body.frontier.commonSoftwareGainRate[days]).toEqual(
        commonSoftwareGainRate(softwareGainRates(expected, days), expected.dates.length),
      );
    expect(body.frontier.comparison).toBeNull();
    expect(body.frontier.otherPrecisionVendors).toEqual(
      vendorsAtOtherPrecisions(rows, {
        selectedPrecisions: body.params.precisions,
        selectedYAxisMetric: 'tpPerGpu',
        metricKey: 'tpPerGpu',
        requestedMetrics: trendMetricDependencies('tpPerGpu'),
        higherIsBetter: true,
        groupBy: 'gpu',
      }),
    );
    expect(body.frontier.chapters).toEqual(
      frontierChapters(
        expected,
        expected.series.map((s) => s.key),
        true,
      ),
    );
    expect(body.frontier.regressions).toEqual(
      frontierRegressions(
        expected,
        expected.dates.length - 1,
        expected.series.map((s) => s.key),
      ),
    );
  });

  it('groups by configuration on request and rejects unknown groupings', async () => {
    const response = await GET(request(`${path}&groupBy=config`));
    const body = await response.json();
    expect(body.frontier.series.map((s: { key: string }) => s.key).toSorted()).toEqual([
      'h200_trt',
      'mi300x_vllm',
    ]);
    const invalid = await GET(request(`${path}&groupBy=chip`));
    expect(invalid.status).toBe(400);
  });

  it('groups by vendor and compares the requested series like the dashboard', async () => {
    const response = await GET(request(`${path}&groupBy=vendor&compare=NVIDIA,AMD,Intel`));
    const body = await response.json();
    const rows = await mockGetAllBenchmarksForHistory();
    const expected = buildFrontierHistory(rows, {
      selectedPrecisions: body.params.precisions,
      selectedYAxisMetric: 'tpPerGpu',
      metricKey: 'tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
      higherIsBetter: true,
      groupBy: 'vendor',
    });
    expect(body.frontier.series.map((s: { key: string }) => s.key)).toEqual(['AMD', 'NVIDIA']);
    expect(body.frontier.comparison.keys).toEqual(['NVIDIA', 'AMD']);
    expect(body.frontier.comparison.chapters).toEqual(
      frontierChapters(expected, ['NVIDIA', 'AMD'], false),
    );
    const buckets = comparisonBuckets(expected, FRONTIER_COMPARISON_BUCKETS);
    expect(body.frontier.comparison.buckets).toEqual(buckets);
    const last = expected.dates.length - 1;
    expect(body.frontier.comparison.margins.at(-1).margins).toEqual(
      leadMargins(expected, last, ['NVIDIA', 'AMD'], buckets),
    );
  });

  it('matches the dashboard vendor picker when filtered to one vendor', async () => {
    const response = await GET(request(`${path}&vendors=AMD`));
    const body = await response.json();
    const rows = await mockGetAllBenchmarksForHistory();
    const all = buildFrontierHistory(rows, {
      selectedPrecisions: body.params.precisions,
      selectedYAxisMetric: 'tpPerGpu',
      metricKey: 'tpPerGpu',
      requestedMetrics: trendMetricDependencies('tpPerGpu'),
      higherIsBetter: true,
      groupBy: 'gpu',
    });
    const amd = all.series.filter((series) => series.vendor === 'AMD');
    expect(amd.length).toBeGreaterThan(0);
    expect(
      body.frontier.series.map((s: { key: string; changes: unknown }) => [s.key, s.changes]),
    ).toEqual(amd.map((series) => [series.key, series.changes]));
  });

  it('exports one CSV row per frontier vertex and change date', async () => {
    const response = await GET(request(`${path}&format=csv`));
    const text = await response.text();
    expect(text.split('\r\n')[0]).toBe(
      'series,label,date,interactivity,value,concurrency,precision,measured,runUrl,config,image',
    );
    expect(text).toContain('h200,H200');
  });

  describe('engine', () => {
    beforeEach(() => mockGetAllBenchmarksForHistory.mockResolvedValue(kimiHistoryRows()));

    it('defaults Kimi K3.1 Pro to the SGLang graph, keeping other engines and dropping vLLM', async () => {
      expect(await kimiTrendHardware('')).toEqual({ engine: 'sglang', hardware: ['b200', 'b300'] });
    });

    it('returns the vLLM graph for engine=vllm', async () => {
      expect(await kimiTrendHardware('&engine=vllm')).toEqual({
        engine: 'vllm',
        hardware: ['b200', 'h200'],
      });
    });

    it('matches the hardware the dashboard plots for each engine', async () => {
      for (const engine of ['sglang', 'vllm']) {
        const { hardware } = await kimiTrendHardware(`&engine=${engine}`);
        expect(hardware).toEqual(uiTrendHardware(engine));
      }
    });

    it('rejects an unknown engine, and any engine for a model without engine variants', async () => {
      for (const url of [
        '/api/v1/views/historical?model=Kimi-K3.1-Pro&engine=trt',
        '/api/v1/views/historical?model=DeepSeek-R1-0528&engine=vllm',
      ]) {
        const response = await GET(request(url));
        expect(response.status).toBe(400);
        const body = await response.json();
        expect(body.param).toBe('engine');
      }
    });
  });
});
