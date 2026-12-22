import { gzipSync } from 'node:zlib';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';

import type { DbClient } from '../connection.js';
import { backfillChartSeriesSummary } from '../lib/chart-series-summary-backfill';
import { migratedPglite, pgliteDriverSql, type PgliteSql } from '../lib/test-pglite';
import { getTraceServerMetrics, getTraceServerMetricSource } from '../queries/trace-server-metrics';
import {
  CHART_SERIES_SUMMARY_VERSION,
  LEGACY_CHART_SERIES_SUMMARY_VERSION,
  decodeChartSeriesSummary,
  encodeChartSeriesSummary,
  projectMetricSource,
  projectTraceServerMetrics,
  summarizeChartSeries,
} from './chart-series-summary';
import {
  CHART_SERIES_VERSION,
  computeChartDataFromMetricPhases,
  type ChartSeries,
  type MetricSourceSeries,
  type TimeSeriesPoint,
} from './compute-chart-series';

const points = (...values: number[]): TimeSeriesPoint[] =>
  values.map((value, t) => ({ t: t * 0.5, value }));

function workerSource(
  role: 'prefill' | 'decode',
  workerId: string,
  ranks: number[],
): MetricSourceSeries {
  return {
    source: {
      id: `dynamo|${role}|${workerId}`,
      adapter: 'dynamo',
      role,
      endpointUrl: 'http://10.0.0.1:7500/metrics',
      nativeRole: role,
      workerId,
      dpRank: null,
      engine: null,
    },
    kvCacheUsage: points(ranks[0] ?? 0),
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    promptTps: points(1, 2),
    generationTps: [],
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: ranks.map((value, i) => ({
      engineLabel: `${role} ${i}`,
      points: points(value, value / 3),
    })),
  };
}

function trickySeries(metricSources: MetricSourceSeries[]): ChartSeries {
  return {
    version: CHART_SERIES_VERSION,
    startNs: 1_761_000_000_123_456_800,
    endNs: 1_761_000_000_123_456_800 + 612.345e9,
    durationS: 612.345_678_901_234_5,
    timeslicesCount: 3,
    kvCacheUsage: points(0.1 + 0.2, 1e-7, 5e-324),
    prefixCacheHitRate: points(2 / 3),
    queueDepth: [{ t: 0, running: 3, waiting: 1, total: 4 }],
    promptTokensBySource: {
      miss: points(1e21),
      'cache hit (HBM)': points(0.000_123),
      '10': points(10),
      '2': points(2),
      é: points(-0),
      z: points(1.5),
    },
    prefillTps: points(100.25, 1 / 7),
    decodeTps: points(3e-10),
    prefixCacheHitsTps: [],
    hostKvCacheUsage: points(0.5),
    kvCacheUsageByEngine: [
      { engineLabel: 'decode 0', points: points(0.1) },
      { engineLabel: 'decode 1', points: points(0.9) },
    ],
    metricSources,
  };
}

let db: PGlite;
let pg: PgliteSql;

beforeAll(async () => {
  db = await migratedPglite();
  pg = await pgliteDriverSql(db);
  await db.exec(`
    INSERT INTO workflow_runs (id, github_run_id, run_attempt, name, status, conclusion, created_at, date, html_url)
    VALUES (1, 34557177019, 1, 'Run Sweep', 'completed', 'success', '2026-10-01T04:19:00Z', '2026-10-01',
      'https://github.com/o/r/actions/runs/34557177019');
    INSERT INTO configs (id, model, hardware, framework, precision, spec_method, disagg,
      is_multinode, prefill_tp, decode_tp, num_prefill_gpu, num_decode_gpu)
    VALUES (1, 'dsv4', 'gb200', 'dynamo-vllm', 'fp4', 'none', true, true, 4, 8, 8, 16);
  `);
}, 30_000);

afterAll(async () => {
  await pg?.end();
  await db?.close();
});

async function insertPoint(id: number, series: ChartSeries): Promise<void> {
  await pg`
    insert into agentic_trace_replay (id, server_metrics_json_gz, chart_series)
    values (${id}, ${Buffer.from('metrics')}, ${series}::jsonb)
  `;
  await pg`
    insert into benchmark_results (id, workflow_run_id, config_id, benchmark_type, date, conc, metrics, trace_replay_id)
    values (${id}, 1, 1, 'agentic_traces', '2026-10-01', ${id}, '{"kv_cache_pool_tokens": 123456}', ${id})
  `;
}

async function routeJson(id: number): Promise<{ json: string; fromSummary: boolean }> {
  let fromSummary = false;
  const query: DbClient = pg;
  const spy: DbClient = (strings, ...values) =>
    query(strings, ...values).then((rows) => {
      if (rows[0]?.summary_gz) fromSummary = true;
      return rows;
    });
  const json = JSON.stringify(await getTraceServerMetrics(spy, id));
  return { json, fromSummary };
}

/** Two workers, a live URL alias, an empty endpoint and a decode mirror. */
function roleFixture(): ChartSeries {
  const p1 = workerSource('prefill', 'p1', [0.2]);
  const p2 = workerSource('prefill', 'p2', [0.6]);
  const d = workerSource('decode', 'd1', [0.7]);
  p1.promptTps = points(30, 5);
  p1.generationTps = points(1);
  p1.prefixCacheHitsTps = points(20, 0);
  p1.promptTokensBySource = { local: points(20) };
  p2.promptTps = points(70, 5);
  p2.prefixCacheHitsTps = points(5);
  p2.promptTokensBySource = { local: points(0, 3).slice(1) };
  d.promptTps = points(100, 10);
  d.generationTps = points(10, 20);
  d.prefixCacheHitsTps = points(90, 9);
  d.promptTokensBySource = { transfer: points(90, 9) };
  const alias = { ...p1, source: { ...p1.source, id: 'url', workerId: null } };
  const empty = workerSource('decode', 'empty', []);
  empty.promptTps = [];
  empty.kvCacheUsage = [];
  return {
    ...trickySeries([alias, p1, p2, d, empty]),
    prefillTps: points(200, 20),
    decodeTps: points(11, 20),
    promptTokensBySource: { local: points(20), miss: points(80, 10) },
  };
}

function vllmPhase(start: number, seconds: number) {
  const counter = (rate: number) => ({
    series: [
      {
        endpoint_url: 'http://worker:8000/metrics',
        labels: { engine: '0' },
        timeslices: Array.from({ length: Math.ceil(seconds) }, (_, i) => ({
          start_ns: (start + i) * 1e9,
          end_ns: (start + Math.min(i + 1, seconds)) * 1e9,
          rate,
          total: rate * Math.min(1, seconds - i),
        })),
      },
    ],
  });
  return {
    'vllm:prompt_tokens': counter(100),
    'vllm:generation_tokens': counter(10),
    'vllm:prefix_cache_hits': counter(60),
    'vllm:prefix_cache_queries': counter(100),
  };
}

describe('worker projections', () => {
  const meta = {
    disagg: true,
    framework: 'dynamo-vllm',
    server_counter_status: 'verified' as const,
    server_cache_available: true,
    clientPromptTokens: 55,
    clientGenerationTokens: 15,
  };
  const project = (
    series: ChartSeries,
    context: Parameters<typeof projectTraceServerMetrics>[2] = meta,
  ) =>
    projectTraceServerMetrics(
      summarizeChartSeries(series, series.metricSources),
      series.metricSources,
      context,
    );

  it.each(['dynamo', 'native'])(
    'matches %s KV lines to selector workers in both summary formats',
    (kind) => {
      const workers = ['b20b', 'b20d', 'b213', 'b211', 'b20f'].map((suffix, index) => {
        const w = workerSource(index < 2 ? 'prefill' : 'decode', `worker-${suffix}`, []);
        w.source.endpointUrl = `http://host-${index}:6100/metrics`;
        if (kind === 'native') w.source.workerId = null;
        if (index >= 2) w.generationTps = points(10);
        return w;
      });
      const series = trickySeries(workers);
      series.kvCacheUsageByEngine = workers
        .map(({ source }, i) => ({
          engineLabel: `${source.role} 0 (${source.workerId?.slice(-4) ?? `host-${i}:6100`})`,
          points: points(i / 10),
        }))
        .toReversed();
      const legacy = project(series);
      const current = projectTraceServerMetrics(
        decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(series))),
        [],
        meta,
      );
      for (const summary of [legacy, current]) {
        expect(summary.kvCacheUsageByEngine.map((e) => e.engineLabel)).toEqual([
          'P1',
          'P2',
          'D1',
          'D2',
          'D3',
        ]);
        expect(summary.kvCacheUsageByEngine.map((e) => e.points[0]!.value)).toEqual([
          0, 0.1, 0.2, 0.3, 0.4,
        ]);
      }
      expect(series.kvCacheUsageByEngine[0]!.engineLabel).toStartWith('decode 0');
    },
  );

  it('does not guess worker identities from rank order or conflicting suffixes', () => {
    const chart = trickySeries([
      workerSource('prefill', 'w-aaaa', []),
      workerSource('prefill', 'x-aaaa', []),
    ]);
    for (const labels of [
      ['prefill 0', 'prefill 1'],
      ['prefill 0 (aaaa)', 'prefill 1 (aaaa)'],
    ]) {
      chart.kvCacheUsageByEngine = labels.map((engineLabel) => ({
        engineLabel,
        points: points(0.5),
      }));
      expect(project(chart).kvCacheUsageByEngine).toEqual(chart.kvCacheUsageByEngine);
    }
  });

  it('uses P input and token-weighted hits, D generation, and measured workers only', () => {
    const chart = roleFixture();
    const view = project(chart);
    expect(view.scope).toBe('service');
    expect(project(chart, { ...meta, framework: 'tilert' }).scope).toBe('service');
    expect(view.prefillTps).toEqual(points(100, 10));
    expect(view.decodeTps).toEqual(points(10, 20));
    expect(view.promptTokensBySource).toEqual({ local: points(20, 3) });
    expect(view.prefixCacheHitsTps).toEqual(points(25));
    expect(view.prefixCacheHitRate).toEqual(points(0.25));
    expect(view.metricSources.map(({ source }) => source.id)).toEqual([
      'dynamo|prefill|p1',
      'dynamo|prefill|p2',
      'dynamo|decode|d1',
      'role:prefill',
      'role:decode',
      'physical',
    ]);
    expect(view.queueDepth).toEqual(chart.queueDepth);
    expect(chart.prefillTps).toEqual(points(200, 20));
  });

  it('preserves measured zero but omits impossible ratios and unsupported roles', () => {
    const chart = roleFixture();
    chart.metricSources[2]!.prefixCacheHitsTps = points(100, 0);
    expect(project(chart).prefixCacheHitRate).toEqual([{ t: 0.5, value: 0 }]);
    expect(project(chart, { ...meta, framework: 'atom' }).scope).toBe('pooled');
    expect(project(chart, { ...meta, disagg: false, clientPromptTokens: 110 }).prefillTps).toEqual(
      chart.prefillTps,
    );
    chart.metricSources[3]!.generationTps = [];
    expect(project(chart)).toMatchObject({ scope: 'pooled', prefillTps: [], decodeTps: [] });
  });

  it('checks actual rate workers separately from gauge-only diagnostics in both summary formats', () => {
    const chart = roleFixture();
    const counts = { ...meta, prefill_num_workers: 2, decode_num_workers: 1 };
    const p2 = chart.metricSources[2]!;
    p2.source.endpointUrl = 'http://host-2:7500/metrics';
    const extra = workerSource('prefill', 'gauge-only', [0.4]);
    extra.promptTps = [];
    extra.source.endpointUrl = 'http://host-3:7500/metrics';
    chart.metricSources.push(extra);
    const compact = decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(chart)));
    for (const view of [project(chart, counts), projectTraceServerMetrics(compact, [], counts)]) {
      expect(view).toMatchObject({
        scope: 'service',
        prefillTps: points(100, 10),
        decodeTps: points(10, 20),
        promptTokensBySource: { local: points(20, 3) },
      });
      expect(view.metricSources.some(({ source }) => source.workerId === 'gauge-only')).toBe(true);
      expect(view).not.toHaveProperty('rateWorkers');
    }
    expect(project(chart, meta).scope).toBe('pooled');
    expect(project(chart, { ...counts, prefill_num_workers: 3 }).scope).toBe('pooled');
    expect(project(chart, { ...counts, clientGenerationTokens: 30 }).scope).toBe('pooled');
    expect(project(chart, { ...counts, clientGenerationTokens: null }).scope).toBe('pooled');
    expect(
      projectTraceServerMetrics({ ...compact, rateWorkers: undefined }, [], counts).scope,
    ).toBe('pooled');
    for (const untrusted of [
      { generationTps: points(1) },
      { prefixCacheHitRate: points(0) },
      { prefixCacheHitsTps: points(1) },
      { promptTokensBySource: { local: points(1) } },
    ]) {
      expect(
        project(
          {
            ...chart,
            metricSources: [...chart.metricSources.slice(0, -1), { ...extra, ...untrusted }],
          },
          counts,
        ).scope,
      ).toBe('pooled');
    }
    p2.source.workerId = 'p1';
    expect(project(chart, counts).scope).toBe('pooled');
    p2.source.workerId = 'p2';
    p2.source.endpointUrl = chart.metricSources[1]!.source.endpointUrl;
    expect(project(chart, counts).scope).toBe('pooled');
  });

  it('never defaults to physical totals when only pooled measurements are available', () => {
    const chart = roleFixture();
    const pooled = project(chart, { ...meta, decode_num_workers: 4 });
    expect(pooled).toMatchObject({
      scope: 'pooled',
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
      kvCacheUsage: chart.kvCacheUsage,
      queueDepth: chart.queueDepth,
    });
    expect(pooled.metricSources.some(({ source }) => source.id === 'physical')).toBe(true);
    expect(projectMetricSource(chart.metricSources, 'physical')?.promptTps).toEqual(
      points(200, 20),
    );
  });

  it('preserves throughput and cache across a fractional warmup boundary on a one-second grid', () => {
    const boundary = 30.5;
    const context = {
      framework: 'vllm',
      disagg: false,
      server_counter_status: 'verified' as const,
      server_cache_available: true,
      total_prompt_tokens: 60_000,
      total_generation_tokens: 6_000,
      duration_seconds: 600,
    };
    const { series, promptTokenTotals } = computeChartDataFromMetricPhases(
      vllmPhase(boundary, 600),
      vllmPhase(0, boundary),
      context,
    );
    expect(promptTokenTotals).toMatchObject({ prompt: 60_000, prefixCacheHits: 36_000 });
    const stored = decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(series)));
    const view = projectTraceServerMetrics(stored, [], context);
    for (const name of [
      'prefillTps',
      'decodeTps',
      'prefixCacheHitsTps',
      'prefixCacheHitRate',
    ] as const) {
      expect(series[name]).toHaveLength(631);
      expect(view[name]).toEqual(series[name]);
    }
    expect(view.prefillTps.slice(30, 32)).toEqual([
      { t: 30, value: 50 },
      { t: 30.5, value: 100 },
    ]);
    expect(view.prefixCacheHitRate[31]).toEqual({ t: 30.5, value: 0.6 });
    expect(view.promptTokensBySource).toEqual(series.promptTokensBySource);

    // Half a tick would wrongly allow this rate through the cache budget.
    const oversized = projectTraceServerMetrics(
      { ...stored, prefixCacheHitsTps: [{ t: 30.5, value: 60_001 }] },
      [],
      context,
    );
    expect(oversized.prefillTps).toHaveLength(631);
    expect(oversized.prefixCacheHitRate).toEqual([]);
    expect(oversized.prefixCacheHitsTps).toEqual([]);
    expect(oversized.promptTokensBySource).toEqual({});

    // The half-second join made double profiling work look like 102.54%
    // of the expected total on both axes, including the unchanged warmup.
    const doubleProfile = (rates: TimeSeriesPoint[]) =>
      rates.map((p) => (p.t < boundary ? p : { t: p.t, value: p.value * 2 }));
    const doubled = {
      ...stored,
      prefillTps: doubleProfile(stored.prefillTps),
      decodeTps: doubleProfile(stored.decodeTps),
    };
    expect(projectTraceServerMetrics(doubled, [], context)).toMatchObject({
      prefillTps: [],
      decodeTps: [],
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
    });
  });

  it('does not integrate missing or invalid intervals as wider bins', () => {
    const context = {
      ...meta,
      disagg: false,
      total_prompt_tokens: 600,
      total_generation_tokens: 60,
    };
    for (const times of [
      [0, 0.5, 1, 2, 3, 4],
      [0, 0.5, 1.25, 2.25, 3.25, 4.25],
      [0, 1, 1, 2, 3, 4],
      [0, 1, 0.5, 1.5, 2.5, 3.5],
    ]) {
      const chart = {
        ...trickySeries([]),
        prefillTps: times.map((t) => ({ t, value: 100 })),
        decodeTps: times.map((t) => ({ t, value: 10 })),
      };
      expect(project(chart, context).prefillTps).toEqual([]);
    }
  });

  it('tests both chart axes against profiling work without guessing the warmup boundary', () => {
    const profile = {
      ...meta,
      disagg: false,
      duration_seconds: 2,
      total_prompt_tokens: 200,
      total_generation_tokens: 20,
    };
    const chart = {
      ...trickySeries([]),
      durationS: 3,
      prefillTps: points(350, 100, 100, 100, 100, 0),
      decodeTps: points(0, 10, 10, 10, 10, 20),
    };
    // The complete integrated grid exceeds the profile by 87.5% and 50%.
    // A supported two-second window exists; preserve every original tick.
    expect(project(chart, profile)).toMatchObject({
      prefillTps: chart.prefillTps,
      decodeTps: chart.decodeTps,
    });
    for (const bad of [
      { prefillTps: points(195, 195, 195, 195, 195, 195) },
      { decodeTps: points(20, 20, 20, 20, 20, 20) },
      { prefillTps: points(401, 100, 100, 100, 100, 0) },
      { decodeTps: points(0, 5, 5, 5, 5, 0) },
      { prefillTps: points(100, 100, 100) },
    ]) {
      expect(project({ ...chart, ...bad }, profile)).toMatchObject({
        scope: 'aggregate',
        prefillTps: [],
        decodeTps: [],
        prefixCacheHitRate: [],
        prefixCacheHitsTps: [],
        promptTokensBySource: {},
        kvCacheUsage: chart.kvCacheUsage,
        queueDepth: chart.queueDepth,
      });
    }
    expect(project(chart, { ...profile, duration_seconds: null }).prefillTps).toEqual([]);
  });

  it('respects validated frontend and rejected worker counters on newly scoped charts', () => {
    const chart = roleFixture();
    const view = project({ ...chart, serviceSource: 'frontend', prefillTps: points(101, 9) });
    expect(view).toMatchObject({ scope: 'frontend', prefillTps: points(101, 9) });
    expect(view).not.toHaveProperty('serviceSource');
    expect(view).not.toHaveProperty('serviceRates');
    const rejected = project({
      ...chart,
      serviceSource: 'workers',
      prefillTps: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
    });
    expect(rejected).toMatchObject({ scope: 'pooled', prefillTps: [], promptTokensBySource: {} });
  });

  it('keeps only verified TRT frontend cache totals when role counts differ', () => {
    const partial = {
      ...meta,
      framework: 'dynamo-trtllm',
      prefill_num_workers: 4,
      server_gpu_cache_hit_rate: 0.2,
      server_cache_hit_rate_source: 'trace_counters',
      total_prompt_tokens: 50,
    };
    const combined = {
      prefixCacheHitsTps: points(20),
      prefixCacheHitRate: points(0.2),
      promptTokensBySource: { 'cache hit': points(20), 'compute (miss)': points(80) },
    };
    const chart: ChartSeries = {
      ...roleFixture(),
      ...combined,
      prefillTps: points(100, 0),
      serviceSource: 'frontend',
      frontendCacheVerified: true,
    };
    const stored = decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(chart)));
    for (const view of [project(chart, partial), projectTraceServerMetrics(stored, [], partial)]) {
      expect(view).toMatchObject({ scope: 'frontend', ...combined });
      expect(view.metricSources.filter((w) => w.source.workerId !== null)).toHaveLength(3);
      expect(view).not.toHaveProperty('frontendCacheVerified');
    }
    for (const unverified of [
      { ...chart, frontendCacheVerified: undefined },
      { ...chart, prefixCacheHitRate: points(1.01) },
      {
        ...chart,
        promptTokensBySource: { ...chart.promptTokensBySource, 'cache hit (gpu)': points(20) },
      },
    ]) {
      expect(project(unverified, partial)).toMatchObject({
        scope: 'frontend',
        prefixCacheHitsTps: [],
        prefixCacheHitRate: [],
        promptTokensBySource: {},
      });
    }
    expect(project(chart, { ...partial, framework: 'vllm' }).prefixCacheHitRate).toEqual([]);
  });

  it('allows fully paired TRT warmup and counts verified external hits once on a half-second grid', () => {
    const context = {
      ...meta,
      framework: 'trtllm',
      disagg: false,
      clientPromptTokens: 100,
      duration_seconds: 0.5,
      server_cache_hit_rate_source: 'trace_counters',
      server_cache_tiers_verified: 1,
      server_gpu_cache_hit_rate: 0.5,
      server_external_cache_hit_rate: 0.25,
    };
    const chart = {
      ...trickySeries([]),
      durationS: 1,
      prefillTps: points(40, 200),
      decodeTps: points(10, 20),
      prefixCacheHitsTps: points(0, 150),
      prefixCacheHitRate: points(0, 0.75),
      promptTokensBySource: { 'cache hit': points(0, 150), 'compute (miss)': points(40, 50) },
    };
    expect(project(chart, context).prefixCacheHitRate).toEqual(chart.prefixCacheHitRate);
    for (const missing of [
      { server_gpu_cache_hit_rate: null },
      { server_cache_hit_rate_source: 'producer' },
      { clientPromptTokens: null },
    ]) {
      expect(project(chart, { ...context, ...missing }).prefixCacheHitRate).toEqual([]);
    }
    const single = {
      ...chart,
      timeslicesCount: 1,
      durationS: 0.5,
      prefillTps: points(200),
      prefixCacheHitRate: points(0.75),
      prefixCacheHitsTps: points(150),
      promptTokensBySource: { 'cache hit': points(150), 'compute (miss)': points(50) },
    };
    expect(project(single, context).prefixCacheHitRate).toEqual([]);
    expect(
      project(chart, { ...context, server_external_cache_hit_rate: 0 }).prefixCacheHitRate,
    ).toEqual([]);
    const sparse = { ...chart, prefillTps: points(40, 200, 20) };
    expect(project(sparse, context).prefixCacheHitRate).toEqual([]);
    expect(
      project(sparse, { ...context, server_gpu_cache_hit_rate: null }).prefixCacheHitRate,
    ).toEqual([]);
  });

  it('requires both independent TokenSpeed checks before accepting multiple endpoints per worker', () => {
    const context = {
      ...meta,
      framework: 'tokenspeed',
      prefill_num_workers: 1,
      decode_num_workers: 1,
    };
    const chart: ChartSeries = {
      ...roleFixture(),
      serviceSource: 'workers',
      prefillTps: points(100, 10),
      decodeTps: points(10, 20),
      prefixCacheHitsTps: points(20),
      prefixCacheHitRate: points(0.4),
    };
    expect(project(chart, context).scope).toBe('pooled');
    chart.tokenSpeedCoverageVerified = true;
    const stored = decodeChartSeriesSummary(encodeChartSeriesSummary(JSON.stringify(chart)));
    const view = projectTraceServerMetrics(stored, [], context);
    expect(view.scope).toBe('service');
    expect(view.prefixCacheHitRate).toEqual(points(0.4));
    expect(view.metricSources.filter((w) => w.source.workerId !== null)).toHaveLength(3);
    expect(view).not.toHaveProperty('tokenSpeedCoverageVerified');
    expect(project({ ...chart, decodeTps: [] }, context).scope).toBe('pooled');
    expect(project({ ...chart, metricSources: [] }, context).scope).toBe('pooled');
    expect(project(chart, { ...context, framework: 'vllm' }).scope).toBe('pooled');
  });

  it('requires an explicitly scoped ATOM pair and preserves admission-based reuse', () => {
    const chart = {
      ...roleFixture(),
      prefillTps: points(100, 10),
      prefixCacheHitsTps: points(20),
      prefixCacheHitRate: points(0.4),
    };
    const atom = { ...meta, framework: 'atom', prefill_num_workers: 2, decode_num_workers: 1 };
    expect(project(chart, atom).scope).toBe('pooled');
    const scoped = { ...chart, serviceSource: 'workers' as const };
    expect(project(scoped, atom)).toMatchObject({
      scope: 'service',
      decodeTps: points(11, 20),
      prefixCacheHitRate: points(0.4),
    });
    expect(project({ ...scoped, decodeTps: [] }, atom).scope).toBe('pooled');
    expect(project(scoped, { ...atom, decode_num_workers: 2 }).scope).toBe('pooled');
  });

  it('does not promote a miscounted or short worker capture, or suppress a validated frontend', () => {
    const chart = roleFixture();
    const counts = { ...meta, prefill_num_workers: 2, decode_num_workers: 1 };
    expect(project(chart, counts).scope).toBe('service');
    expect(project(chart, { ...counts, clientGenerationTokens: 120 }).scope).toBe('pooled');
    expect(project(chart, { ...counts, clientPromptTokens: 200 }).scope).toBe('pooled');
    const partial = { ...counts, prefill_num_workers: 4 };
    expect(project(chart, partial).scope).toBe('pooled');
    expect(
      project({ ...chart, serviceSource: 'frontend' }, { ...partial, clientPromptTokens: 110 }),
    ).toMatchObject({
      scope: 'frontend',
      prefillTps: chart.prefillTps,
      prefixCacheHitRate: [],
      promptTokensBySource: {},
    });
  });

  it('excludes routers and aligns worker and diagnostic gauges by timestamp', () => {
    const chart = roleFixture();
    const [p1, p2] = chart.metricSources.slice(1, 3);
    p1!.queueDepth = [{ t: 1, running: 2, waiting: 1, total: 3 }];
    p2!.queueDepth = [
      { t: 0, running: 1, waiting: 0, total: 1 },
      { t: 1 + Number.EPSILON, running: 0, waiting: 2, total: 2 },
    ];
    p1!.kvCacheUsage = points(0.2, 0.4);
    p2!.kvCacheUsage = [
      { t: 0.1, value: 0.6 },
      { t: 0.6, value: 0.8 },
    ];
    chart.metricSources.push({ ...p1!, source: { ...p1!.source, id: 'router', role: 'router' } });
    const total = projectMetricSource(chart.metricSources, 'role:prefill')!;
    expect(total.queueDepth).toEqual([
      { t: 0, running: 1, waiting: 0, total: 1 },
      { t: 1, running: 2, waiting: 3, total: 5 },
    ]);
    expect(total.kvCacheUsage).toEqual([
      { t: 0, value: 0.2 },
      { t: 0.1, value: 0.4 },
      { t: 0.5, value: 0.5 },
      { t: 0.6, value: 0.8 },
    ]);
    expect(projectMetricSource(chart.metricSources, 'physical')?.promptTps).toEqual(
      points(200, 20),
    );
  });
});

describe('chart_series_summary_gz', () => {
  it.each([
    [17, { server_trace_identity_mismatch: 1 }, 'server_trace_identity_mismatch'],
    [18, { mean_input_tokens: 0 }, 'server_profile_invalid'],
    [19, { mean_output_tokens_actual: -1 }, 'server_profile_invalid'],
    [20, { total_requests_completed: 0 }, 'server_profile_invalid'],
    [445010, { total_requests_completed: 1 }, 'server_profile_invalid'],
    [
      21,
      { total_requests_completed: 1, mean_input_tokens: null, mean_output_tokens_actual: null },
      'server_profile_invalid',
    ],
  ] as const)(
    'blocks replay %i in SQL even for explicit worker and diagnostic reads',
    async (id, metrics, flag) => {
      await insertPoint(id, roleFixture());
      await pg`update benchmark_results set metrics = ${metrics}::jsonb where id = ${id}`;
      let reads = 0;
      const read: DbClient = async (strings, ...values) => {
        expect(strings.join('?').trimStart()).toMatch(/^select/i);
        const rows = await pg(strings, ...values);
        reads++;
        expect(rows[0]?.has_blob).toBe(false);
        expect(rows[0]?.chart_series ?? null).toBeNull();
        expect(rows[0]?.metric_source ?? null).toBeNull();
        return rows;
      };
      const blocked = await getTraceServerMetrics(read, id);
      expect(blocked?.meta[flag]).toBe(1);
      expect(blocked?.meta.server_counter_status).toBe(
        flag === 'server_profile_invalid' ? 'missing' : 'mismatch',
      );
      expect(blocked?.kvCacheUsage).toEqual([]);
      expect(blocked?.queueDepth).toEqual([]);
      expect(blocked?.metricSources).toEqual([]);
      expect(await getTraceServerMetricSource(read, id, 'dynamo|decode|d1')).toBeNull();
      expect(await getTraceServerMetricSource(read, id, 'physical')).toBeNull();
      expect(reads).toBe(3);
    },
  );

  it.each([
    [22, { total_requests_completed: 1, mean_input_tokens: 10 }],
    [23, { total_requests_completed: 1, mean_output_tokens_actual: 10 }],
  ] as const)(
    'preserves independent gauges when only one mean is missing for %i',
    async (id, metrics) => {
      const chart = roleFixture();
      await insertPoint(id, chart);
      await pg`update benchmark_results set metrics = ${metrics}::jsonb where id = ${id}`;
      const result = await getTraceServerMetrics(pg, id);
      expect(result?.meta).not.toHaveProperty('server_profile_invalid');
      expect(result?.meta.server_counter_status).toBe('missing');
      expect(result?.kvCacheUsage).toEqual(chart.kvCacheUsage);
      expect(result?.prefillTps).toEqual([]);
    },
  );

  it('returns stored cache provenance independently of chart scope without writing back', async () => {
    const id = 16;
    await insertPoint(id, trickySeries([]));
    const commands: string[] = [];
    const read: DbClient = (strings, ...values) => {
      commands.push(strings.join('?'));
      return pg(strings, ...values);
    };
    const legacy = await getTraceServerMetrics(read, id);
    expect(legacy?.meta).toMatchObject({
      server_external_cache_hit_rate: null,
      server_metrics_ingest_version: null,
      server_cache_incomplete: null,
      server_cache_hit_rate_source: null,
    });
    await pg`
      update benchmark_results set metrics = '{"server_external_cache_hit_rate":0, "server_gpu_cache_hit_rate":0.6,
        "total_prompt_tokens":1000,"total_generation_tokens":100,"mean_input_tokens":100,"mean_output_tokens_actual":10,"total_requests_completed":10,
        "server_counter_pair_verified":1,"server_metrics_ingest_version":1,"server_cache_hit_rate_source":"trace_counters"}'::jsonb
      where id = ${id}
    `;
    const measured = await getTraceServerMetrics(read, id);
    expect(measured?.meta).toMatchObject({
      server_external_cache_hit_rate: 0,
      server_cpu_cache_hit_rate: null,
      server_metrics_ingest_version: 1,
      server_cache_incomplete: null,
      server_cache_hit_rate_source: 'trace_counters',
    });
    await pg`
      update benchmark_results set metrics = '{"server_cache_incomplete":1}'::jsonb where id = ${id}
    `;
    const incomplete = await getTraceServerMetrics(read, id);
    expect(incomplete?.meta).toMatchObject({
      server_external_cache_hit_rate: null,
      server_cache_incomplete: 1,
      server_cache_hit_rate_source: null,
    });
    expect(commands).toHaveLength(3);
    for (const command of commands) expect(command.trimStart()).toMatch(/^select/i);
  });
  const cases: [string, number, ChartSeries][] = [
    [
      'collapsed per-worker overlay',
      11,
      trickySeries([
        workerSource('prefill', 'wpre-aaaa', [0.1, 0.3]),
        workerSource('prefill', 'wpre-bbbb', [0.5, 0.7]),
        workerSource('decode', 'wdec-cccc', [0.3]),
      ]),
    ],
    ['stored per-rank overlay', 12, trickySeries([])],
  ];

  it.each(cases)(
    'serves the same bytes as deriving from chart_series (%s)',
    async (_, id, series) => {
      await insertPoint(id, series);
      const derived = await routeJson(id);
      expect(derived.fromSummary).toBe(false);

      await pg`
      update agentic_trace_replay
      set chart_series_summary_gz = ${encodeChartSeriesSummary(JSON.stringify(series))},
          chart_series_summary_version = ${CHART_SERIES_SUMMARY_VERSION}
      where id = ${id}
    `;
      const stored = await routeJson(id);
      expect(stored.fromSummary).toBe(true);
      expect(stored.json).toBe(derived.json);
    },
  );

  it('backfills the summary from the stored jsonb', async () => {
    const id = 13;
    await insertPoint(id, cases[0]![2]);
    const derived = await routeJson(id);

    await expect(backfillChartSeriesSummary(pg, id)).resolves.toBe(true);
    const stored = await routeJson(id);
    expect(stored.fromSummary).toBe(true);
    expect(stored.json).toBe(derived.json);
  });

  it('keeps later invalid worker ratios out of a plausible legacy service sum', async () => {
    const id = 24;
    const chart = roleFixture();
    const p1 = chart.metricSources[1]!;
    const p2 = chart.metricSources[2]!;
    p1.prefixCacheHitRate = points(2 / 3, 1.2, 0.5, -0.01, 1);
    p1.prefixCacheHitsTps = points(20, 6);
    p2.prefixCacheHitsTps = points(5, 0);
    await insertPoint(id, chart);
    await pg`
      update benchmark_results set metrics = '{"total_prompt_tokens":55,"total_generation_tokens":15,
        "mean_input_tokens":55,"mean_output_tokens_actual":15,"total_requests_completed":1,
        "server_counter_pair_verified":1,"server_metrics_ingest_version":1,"server_gpu_cache_hit_rate":0.6,"server_cache_hit_rate_source":"trace_counters"}'::jsonb
      where id = ${id}
    `;
    const legacy = gzipSync(JSON.stringify(summarizeChartSeries(chart, chart.metricSources)));
    await pg`
      update agentic_trace_replay set chart_series_summary_gz = ${legacy},
          chart_series_summary_version = ${LEGACY_CHART_SERIES_SUMMARY_VERSION} where id = ${id}
    `;
    const read: DbClient = async (strings, ...values) => {
      const rows = await pg(strings, ...values);
      if (rows[0]?.worker) {
        const workers = rows.map((row) => row.worker as MetricSourceSeries);
        const inspected = workers.find((w) => w.source.workerId === 'p1');
        expect(inspected?.prefixCacheHitRate).toEqual(
          p1.prefixCacheHitRate.filter((p) => p.t === 0 || p.value < 0 || p.value > 1),
        );
      }
      return rows;
    };
    const result = await getTraceServerMetrics(read, id);
    // At 0.5s the aggregate ratio 6 / 10 looks valid despite P1's 6 / 5.
    expect(result).toMatchObject({
      scope: 'service',
      prefillTps: points(100, 10),
      decodeTps: points(10, 20),
      prefixCacheHitRate: points(0.25),
      prefixCacheHitsTps: points(25),
      promptTokensBySource: { local: points(20) },
    });
    expect(result?.meta).not.toHaveProperty('server_prefix_samples_omitted');
  });

  it('reads v20/23/24/25 summaries and physical workers without promoting unmarked counters', async () => {
    const id = 29;
    const chart = { ...roleFixture(), version: 24 };
    await insertPoint(id, chart);
    await pg`
      update benchmark_results set metrics = '{"total_prompt_tokens":110,"total_generation_tokens":15,
        "mean_input_tokens":55,"mean_output_tokens_actual":15,"total_requests_completed":1,
        "server_gpu_cache_hit_rate":0.6,"server_cache_hit_rate_source":"producer"}'::jsonb
      where id = ${id}
    `;
    const read: DbClient = (strings, ...values) => {
      expect(strings.join('?').trimStart()).toMatch(/^select/i);
      return pg(strings, ...values);
    };
    for (const version of [2001, 2301, 2401, 2402, 2502]) {
      chart.version = Math.floor(version / 100);
      const summary =
        version % 100 === 2
          ? encodeChartSeriesSummary(JSON.stringify(chart))
          : gzipSync(JSON.stringify(summarizeChartSeries(chart, chart.metricSources)));
      await pg`
        update agentic_trace_replay set chart_series_summary_gz = ${summary},
          chart_series = ${chart}::jsonb, chart_series_summary_version = ${version} where id = ${id}
      `;
      const { fromSummary } = await routeJson(id);
      expect(fromSummary).toBe(true);
      const view = await getTraceServerMetrics(read, id);
      if (version === 2001) {
        expect(view?.metricSources.map(({ source }) => source.id)).toContain('worker:2');
        expect(JSON.stringify(view)).not.toContain('p1');
        const worker = await getTraceServerMetricSource(read, id, 'worker:2');
        expect(worker?.promptTps).toEqual(points(30, 5));
        expect(JSON.stringify(worker)).not.toContain('p1');
        expect(
          await getTraceServerMetricSource(read, id, chart.metricSources[1]!.source.id),
        ).toBeNull();
      }
      expect(view?.meta).not.toHaveProperty('server_counter_status');
      expect(view?.meta).not.toHaveProperty('server_cache_available');
      expect(view?.meta.server_gpu_cache_hit_rate).toBe(0.6);
      expect(view?.scope).toBe('service');
      expect(view?.prefillTps).toEqual(points(100, 10));
      expect(view?.prefixCacheHitRate.length).toBeGreaterThan(0);
      const decode = await getTraceServerMetricSource(read, id, 'role:decode');
      expect(decode?.promptTokensBySource).toEqual({ transfer: points(90, 9) });
    }
    await pg`update benchmark_results set metrics = metrics || '{"server_mixed_window":1}'::jsonb where id = ${id}`;
    const blocked = await getTraceServerMetrics(read, id);
    expect(blocked?.meta.server_counter_status).toBe('mismatch');
    expect(blocked?.prefillTps).toEqual([]);
    expect(blocked?.prefixCacheHitRate).toEqual([]);
  });

  it('projects existing summaries without writing, and serves the same bytes after ingest', async () => {
    const id = 15;
    const chart = roleFixture();
    await insertPoint(id, chart);
    await pg`
      update benchmark_results set metrics = '{"total_prompt_tokens":55,"total_generation_tokens":15,
        "mean_input_tokens":55,"mean_output_tokens_actual":15,"total_requests_completed":1,
        "server_counter_pair_verified":1,"server_metrics_ingest_version":1,"server_gpu_cache_hit_rate":0.6,"server_cache_hit_rate_source":"trace_counters"}'::jsonb
      where id = ${id}
    `;
    const derived = await routeJson(id);
    const [row] = await pg`select chart_series from agentic_trace_replay where id = ${id}`;
    const stored = row!.chart_series as ChartSeries;
    const legacy = gzipSync(JSON.stringify(summarizeChartSeries(stored, stored.metricSources)));
    await pg`
      update agentic_trace_replay set chart_series_summary_gz = ${legacy},
          chart_series_summary_version = ${LEGACY_CHART_SERIES_SUMMARY_VERSION} where id = ${id}
    `;
    const commands: string[] = [];
    const read: DbClient = (strings, ...values) => {
      commands.push(strings.join('?'));
      return pg(strings, ...values);
    };
    const view = await getTraceServerMetrics(read, id);
    expect(view?.scope).toBe('service');
    expect(JSON.stringify(view)).toEqual(derived.json);
    expect(commands).toHaveLength(2);
    expect(commands[1]).toContain('pg_column_size');
    expect(commands.join(' ')).not.toMatch(/\bupdate\b|server_metrics_json_gz as blob/i);
    const decode = await getTraceServerMetricSource(pg, id, 'role:decode');
    const physical = await getTraceServerMetricSource(pg, id, 'physical');
    expect(decode?.promptTokensBySource).toEqual({ transfer: points(90, 9) });
    expect(physical?.generationTps).toEqual(points(11, 20));
    expect(await getTraceServerMetricSource(pg, id, 'dynamo|decode|d1')).toEqual(
      stored.metricSources[3]!,
    );
    await pg`
      update agentic_trace_replay set chart_series_summary_gz = ${encodeChartSeriesSummary(JSON.stringify(chart))},
          chart_series_summary_version = ${CHART_SERIES_SUMMARY_VERSION} where id = ${id}
    `;
    commands.length = 0;
    expect(JSON.stringify(await getTraceServerMetrics(read, id))).toEqual(derived.json);
    expect(commands).toHaveLength(1);
  });

  it('does not backfill from a stale chart series, and ignores a stale summary', async () => {
    const id = 14;
    const stale = { ...trickySeries([]), version: CHART_SERIES_VERSION - 1 };
    await insertPoint(id, stale);
    await expect(backfillChartSeriesSummary(pg, id)).resolves.toBe(false);

    await pg`
      update agentic_trace_replay
      set chart_series = ${trickySeries([])}::jsonb,
          chart_series_summary_gz = ${encodeChartSeriesSummary(JSON.stringify(stale))},
          chart_series_summary_version = ${LEGACY_CHART_SERIES_SUMMARY_VERSION - 1}
      where id = ${id}
    `;
    const served = await routeJson(id);
    expect(served.fromSummary).toBe(false);
  });
});
