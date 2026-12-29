import type { RequestRecord } from '@semianalysisai/inferencex-db/etl/compute-request-timeline';
import { beforeEach, describe, expect, it, mock, vi } from 'bun:test';
import { NextRequest } from 'next/server';

import { sliceServerSeriesByPhase } from '@/components/inference/agentic-point/phase-slice';
import {
  requestChartData,
  requestRunFromWire,
  type RequestRunWire,
} from '@/components/inference/agentic-point/request-charts';
import {
  intervalHitRates,
  metricSourceSeries,
} from '@/components/inference/agentic-point/server-chart-data';
import {
  buildThroughputChartSeries,
  cumulativeSourceShares,
} from '@/components/inference/agentic-point/time-series-math';
import {
  cursorStatsAt,
  sortedRequestTimes,
} from '@/components/inference/agentic-point/timeline-cursor-stats';
import { requestIdleStats } from '@/components/inference/agentic-point/timeline-rows';
import {
  timelineLanesWire,
  timelineOf,
} from '@/components/inference/agentic-point/timeline-test-helpers';
import type {
  MetricSource,
  MetricSourceSeries,
  TimeSeriesPoint,
  TraceServerMetrics,
} from '@/hooks/api/use-trace-server-metrics';

const mocks = { charts: vi.fn(), metrics: vi.fn(), source: vi.fn(), lanes: vi.fn() };
mock.module('@/app/api/v1/request-chart-data/route', () => ({ GET: mocks.charts }));
mock.module('@/app/api/v1/trace-server-metrics/route', () => ({ GET: mocks.metrics }));
mock.module('@/app/api/v1/trace-server-metric-source/route', () => ({ GET: mocks.source }));
mock.module('@/app/api/v1/request-timeline-lanes/route', () => ({ GET: mocks.lanes }));
mock.module('@/lib/cache/api-cache', () => ({
  cachedJson: (_request: Request, data: unknown) => Response.json(data),
  cachedQuery: (fn: unknown) => fn,
}));
const { GET } = await import('./route');
const { publicServerMetrics } = await import('@/lib/benchmarks/partner-preview-metrics');

const COUNT = 400;
const START_NS = 1_790_000_000_000_000_000;
/** Warmup is the first 100 s; 200 requests in each phase, one a second in profiling. */
const wire: RequestRunWire = {
  startNs: START_NS,
  durationS: 400,
  phases: ['warmup', 'profiling'],
  columns: {
    cid: Array.from({ length: COUNT }, (_, i) => i % 7),
    phase: Array.from({ length: COUNT }, (_, i) => (i < 200 ? 0 : 1)),
    startUs: Array.from({ length: COUNT }, (_, i) => (i < 200 ? i * 0.5e6 : (i - 100) * 1e6)),
    endUs: Array.from({ length: COUNT }, (_, i) => (i < 200 ? i * 0.5e6 + 4e5 : (i - 97) * 1e6)),
    ttftMs: Array.from({ length: COUNT }, (_, i) => (i % 11 === 0 ? null : 100 + (i % 13) * 9)),
    tpotMs: Array.from({ length: COUNT }, (_, i) => 10 + (i % 5)),
    isl: Array.from({ length: COUNT }, (_, i) => 1000 + i * 3),
    osl: Array.from({ length: COUNT }, (_, i) => 50 + (i % 17)),
    cancelled: Array.from({ length: COUNT }, () => 0),
  },
};

const line = (value: (i: number) => number, length = 300): TimeSeriesPoint[] =>
  Array.from({ length }, (_, t) => ({ t, value: value(t) }));

const source = (id: string, role: MetricSource['role']): { source: MetricSource } => ({
  source: {
    id,
    adapter: 'vllm',
    role,
    endpointUrl: 'http://10.1.2.3:8000/metrics',
    nativeRole: null,
    workerId: null,
    dpRank: null,
    engine: null,
  },
});

function metrics(overrides: Partial<TraceServerMetrics['meta']> = {}): TraceServerMetrics {
  return {
    meta: {
      id: 7,
      hardware: 'gb200',
      framework: 'dynamo-vllm',
      model: 'dsr1',
      precision: 'fp8',
      spec_method: 'none',
      disagg: true,
      is_multinode: true,
      prefill_tp: 4,
      prefill_ep: 1,
      prefill_dp_attention: false,
      prefill_num_workers: 1,
      decode_tp: 16,
      decode_ep: 16,
      decode_dp_attention: true,
      decode_num_workers: 1,
      num_prefill_gpu: 8,
      num_decode_gpu: 64,
      recipe_fingerprint: null,
      conc: 128,
      offload_mode: 'on',
      kv_offloading: 'dram',
      kv_offload_backend: 'lmcache',
      kv_offload_backend_version: '1.2.3',
      kv_p2p_transfer: 'nixl',
      router_name: 'dynamo',
      router_version: '0.9.0',
      isl: null,
      osl: null,
      benchmark_type: 'agentic_traces',
      date: '2026-11-11',
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/1',
      server_gpu_cache_hit_rate: 0.5,
      server_cpu_cache_hit_rate: null,
      server_counter_status: 'verified',
      server_cache_available: true,
      server_cache_tiers_verified: 1,
      ...overrides,
    },
    scope: 'service',
    startNs: START_NS,
    endNs: START_NS + 300e9,
    durationS: 300,
    timeslicesCount: 300,
    kvCacheUsage: line((t) => (t % 50) / 50),
    prefixCacheHitRate: line((t) => 0.5 + (t % 10) / 100),
    queueDepth: Array.from({ length: 300 }, (_, t) => ({
      t,
      running: t % 9,
      waiting: t % 4,
      total: (t % 9) + (t % 4),
    })),
    promptTokensBySource: {
      local_compute: line((t) => 100 + (t % 3)),
      local_cache_hit: line((t) => 200 + (t % 5)),
    },
    prefillTps: line((t) => 300 + (t % 7)),
    decodeTps: line((t) => 40 + (t % 7)),
    prefixCacheHitsTps: line((t) => 150 + (t % 7)),
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: ['0', '1'].map((engineLabel) => ({
      engineLabel,
      points: line((t) => (t % 20) / 20),
    })),
    kvCachePoolTokens: 1000,
    metricSources: [
      source('role:prefill', 'prefill'),
      source('role:decode', 'decode'),
      source('http://10.1.2.3:8000/metrics#p', 'prefill'),
      source('http://10.1.2.4:8000/metrics#d', 'decode'),
    ],
  };
}

const prefillSeries: MetricSourceSeries = {
  source: source('role:prefill', 'prefill').source,
  kvCacheUsage: line(() => 0.25),
  prefixCacheHitRate: line((t) => 0.2 + (t % 10) / 100),
  queueDepth: [],
  promptTokensBySource: { local_compute: line(() => 5) },
  promptTps: line((t) => 200 + (t % 7)),
  generationTps: line(() => 1),
  prefixCacheHitsTps: line((t) => 80 + (t % 7)),
  hostKvCacheUsage: [],
  kvCacheUsageByEngine: [],
};

const records: RequestRecord[] = Array.from({ length: 10 }, (_, i) => ({
  cid: `c${i}`,
  ri: 0,
  ti: i,
  srcOuter: 0,
  srcInner: 0,
  wid: 'w',
  ad: 0,
  phase: 'profiling' as const,
  credit: i * 2e9,
  start: i * 2e9 + 1e8,
  ack: null,
  end: i * 2e9 + 1.5e9,
  ttftMs: 1,
  tpotMs: null,
  isl: 100,
  osl: 1,
  cancelled: false,
}));

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/v1/views/agentx-point?${query}`));
const json = async (query: string) => {
  const response = await get(query);
  expect(response.status).toBe(200);
  return response.json();
};
const status = async (query: string) => {
  const response = await get(query);
  return response.status;
};
const plain = <T>(value: T): T => structuredClone(value);
const missing = () => Response.json({ error: 'Not found' }, { status: 404 });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.charts.mockImplementation(() => Response.json(wire));
  mocks.metrics.mockImplementation(() => Response.json(metrics()));
  mocks.source.mockImplementation(() => Promise.resolve(Response.json(prefillSeries)));
  mocks.lanes.mockImplementation(() => Response.json(timelineLanesWire(records)));
});

describe('GET /api/v1/views/agentx-point', () => {
  it('returns the request charts the page draws, for each phase', async () => {
    const expected = plain(requestChartData(requestRunFromWire(wire), 1000));
    const profiling = await json('id=7');
    expect(profiling.params).toEqual({
      id: 7,
      phase: 'profiling',
      source: 'all',
      at: null,
      timeline: false,
      maxSamples: 1000,
    });
    expect(profiling.phases).toEqual(['profiling', 'warmup']);
    expect(profiling.requests).toEqual(expected.phases.profiling);
    expect(profiling.requests.latency.ttft.raw.length).toBeGreaterThan(100);
    expect(await json('id=7&phase=warmup')).toHaveProperty('requests', expected.phases.warmup);
    expect(mocks.lanes).not.toHaveBeenCalled();
  });

  it('slices the server series by phase before computing the charts', async () => {
    const all = metrics();
    const seen: number[] = [];
    for (const phase of ['warmup', 'profiling'] as const) {
      const body = await json(`id=7&phase=${phase}&maxSamples=5000`);
      expect(body.profilingStartS).toBeGreaterThan(0);
      const { series, durationS } = sliceServerSeriesByPhase(
        all,
        phase,
        body.profilingStartS,
        all.durationS,
      );
      const shares = cumulativeSourceShares(series.promptTokensBySource)!;
      expect(body.server.durationS).toBe(durationS);
      expect(body.server.prefixCacheHitRate).toMatchObject({
        unavailable: null,
        denominator: 'prompt-tokens',
        average: plain(intervalHitRates(series, true)),
      });
      expect(body.server.throughput).toEqual({
        unavailable: null,
        ...Object.fromEntries(
          buildThroughputChartSeries(
            series.prefillTps,
            series.decodeTps,
            new Set(['input', 'decode']),
          ).map(({ data }, i) => [['input', 'decode', 'totalRunningAverage'][i], plain(data)]),
        ),
      });
      expect(body.server.promptSourceShares.t).toEqual(
        shares.tValues.filter((t) => t >= 0 && t <= durationS),
      );
      const local = body.server.promptSourceShares.shares.local_cache_hit;
      expect(local.length).toBe(body.server.promptSourceShares.t.length);
      expect(local[0]).toBe(shares.shares.local_cache_hit![0]);
      expect(body.server.kvCacheUtilization.engines).toHaveLength(2);
      seen.push(durationS);
    }
    expect(seen[0]).not.toBe(seen[1]);
  });

  it('selects one metrics source by key and never returns its address', async () => {
    const response = await get('id=7&source=role:prefill&maxSamples=5000');
    const raw = await response.text();
    const body = JSON.parse(raw);
    expect(body.params.source).toBe('role:prefill');
    expect(body.scope.label).toBe('Prefill total');
    const { series } = sliceServerSeriesByPhase(
      metricSourceSeries(prefillSeries),
      'profiling',
      body.profilingStartS,
      300,
    );
    expect(body.server.prefixCacheHitRate.average).toEqual(plain(intervalHitRates(series, true)));
    expect(raw).not.toContain('10.1.2.3');
    expect(body.metricSources.map(({ key }: { key: string }) => key)).toEqual([
      'role:prefill',
      'role:decode',
      'prefill:1',
      'decode:1',
    ]);

    await json('id=7&source=prefill:1');
    const url = new URL((mocks.source.mock.lastCall![0] as Request).url);
    expect(url.searchParams.get('source')).toBe('http://10.1.2.3:8000/metrics#p');
  });

  it('counts the timeline at a moment and its idle time', async () => {
    const timeline = timelineOf(records);
    const times = sortedRequestTimes(timeline, timeline.phases.profiling);
    const idle = requestIdleStats(times);
    const body = await json('id=7&at=4.05');
    expect(body.params).toMatchObject({ at: 4.05, timeline: true });
    expect(body.timeline).toMatchObject({
      requests: 10,
      idleS: idle.idleNs / 1e9,
      idleShare: idle.idleNs / idle.spanNs,
      at: { t: 4.05, ...cursorStatsAt(times, 4.05e9) },
    });
    expect(body.timeline.at).toMatchObject({ waiting: 1, completed: 2 });
    expect(await json('id=7&timeline=1')).toHaveProperty('timeline.at', null);
    const late = await get('id=7&at=19.6');
    expect(late.status).toBe(400);
    expect(await late.json()).toMatchObject({ param: 'at' });
  });

  it('bounds every line and keeps the sampled values', async () => {
    const full = await json('id=7&maxSamples=5000');
    const small = await json('id=7&maxSamples=100');
    const kept = new Map(full.server.queueDepth.total.map((p: TimeSeriesPoint) => [p.t, p.value]));
    expect(full.server.queueDepth.total.length).toBeGreaterThan(102);
    expect(small.server.queueDepth.total.length).toBeLessThanOrEqual(102);
    for (const p of small.server.queueDepth.total) expect(p.value).toBe(kept.get(p.t));
    for (const p of [small.requests.completed, small.requests.latency.ttft.raw])
      expect(p.length).toBeLessThanOrEqual(102);

    const stored = requestChartData(requestRunFromWire(wire), 1000);
    mocks.charts.mockImplementation(() => Response.json(stored));
    expect(await json('id=7')).toHaveProperty('requests', plain(stored.phases.profiling));
    const cut = await json('id=7&maxSamples=100');
    expect(cut.requests.latency.ttft.raw.length).toBeLessThanOrEqual(102);
    expect(cut.requests.lengths).toEqual(plain(stored.phases.profiling.lengths));
  });

  it('explains rates the page hides instead of returning numbers', async () => {
    mocks.metrics.mockImplementation(() =>
      Response.json(metrics({ server_counter_status: 'mismatch', server_cache_available: false })),
    );
    const { server, scope, summary } = await json('id=7');
    expect(server.throughput.input).toBeNull();
    expect(server.throughput.unavailable).toBeString();
    expect(server.promptSourceShares.shares).toBeNull();
    expect(scope.ratesUnavailable).toContain('disagree');
    expect(summary.tokenCoverageVerified).toBe(false);
    expect(server.queueDepth.total.length).toBeGreaterThan(0);
  });

  it('withholds everything about the deployment of a preview model', async () => {
    mocks.metrics.mockImplementation(() => Response.json(metrics({ model: 'minimaxm4' })));
    const response = await get('id=7');
    const raw = await response.text();
    const body = JSON.parse(raw);
    expect(body).toMatchObject({
      summary: { model: 'minimaxm4', deployment: null, cacheHitRates: null },
      metricSources: [],
      scope: null,
      server: null,
      kvCachePoolTokens: null,
    });
    expect(body.serverUnavailable).toContain('withheld');
    expect(body.requests.latency.ttft.count).toBeGreaterThan(0);
    for (const secret of ['lmcache', 'nixl', 'dynamo-router', 'role:prefill', '10.1.2.3', 'worker'])
      expect(raw).not.toContain(secret);

    // The metrics route already strips the payload, so the view must not need the rest of it.
    const stored = { ...metrics({ model: 'minimaxm4' }), scope: 'service' } as Parameters<
      typeof publicServerMetrics
    >[0];
    mocks.metrics.mockImplementation(() => Response.json(publicServerMetrics(stored)));
    const fromStripped = await get('id=7');
    expect(await fromStripped.text()).toBe(raw);

    const selected = await get('id=7&source=role:prefill');
    expect(selected.status).toBe(400);
    expect(await selected.json()).toMatchObject({ param: 'source', allowed: ['all'] });
    expect(mocks.source).not.toHaveBeenCalled();
  });

  it('returns the recording that exists, and 404 when neither does', async () => {
    mocks.metrics.mockImplementation(missing);
    const body = await json('id=7');
    expect(body).toMatchObject({ summary: null, server: null, scope: null });
    expect(body.requests).not.toBeNull();
    mocks.charts.mockImplementation(missing);
    expect(await status('id=7')).toBe(404);
  });

  it.each([
    ['', 'id'],
    ['id=0', 'id'],
    ['id=7x', 'id'],
    ['id=7&phase=both', 'phase'],
    ['id=7&source=nope', 'source'],
    ['id=7&at=-1', 'at'],
    ['id=7&at=1&timeline=0', 'timeline'],
    ['id=7&timeline=maybe', 'timeline'],
    ['id=7&maxSamples=99', 'maxSamples'],
    ['id=7&maxSamples=5001', 'maxSamples'],
    ['id=7&id=8', 'id'],
    ['id=7&surprise=1', 'surprise'],
  ])('rejects %p', async (query, param) => {
    const response = await get(query);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ param });
  });

  it('rejects warmup on a point without warmup', async () => {
    mocks.charts.mockImplementation(() =>
      Response.json({
        ...wire,
        columns: { ...wire.columns, phase: wire.columns.phase.map(() => 1) },
      }),
    );
    expect(await json('id=7')).toMatchObject({ phases: ['profiling'] });
    const response = await get('id=7&phase=warmup');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ param: 'phase', allowed: ['profiling'] });
  });
});
