import { describe, expect, it } from 'bun:test';

import {
  AGENTIC_POINT_DETAIL_STRINGS,
  agenticDetailViewOptions,
  clientTraceAccess,
  showMetricSourceToolbar,
} from './agentic-point-detail';
import { metricScope, stagePhaseLabels } from './metric-source-toolbar';
import { chartAvailability, counterAvailability } from './counter-availability';
import { availableOverlaySources } from './overlay-sources';
import { engineSeriesName, intervalHitRates } from './server-metric-cards';
import type { TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { timelinePhaseLabels } from './request-timeline';
import { formatSubagentLabel } from './timeline-rows';

const points = (values: number[]) => values.map((value, t) => ({ t, value }));

describe('agentic point detail copy', () => {
  it('requires independent confirmation for this point after a server metrics error', () => {
    const siblings = [
      { id: 7, has_trace: true },
      { id: 8, has_trace: false },
    ];
    expect(clientTraceAccess(7, undefined, false, siblings)).toBe('pending');
    expect(clientTraceAccess(7, undefined, true, siblings)).toBe('ready');
    expect(clientTraceAccess(7, undefined, true)).toBe('blocked');
    expect(clientTraceAccess(8, undefined, true, siblings)).toBe('blocked');
    expect(clientTraceAccess(9, undefined, true, siblings)).toBe('blocked');
    expect(clientTraceAccess(7, null, false)).toBe('ready');
    for (const meta of [
      { server_trace_identity_mismatch: 1 } as TraceServerMetrics['meta'],
      { server_profile_invalid: 1 } as TraceServerMetrics['meta'],
    ]) {
      expect(clientTraceAccess(7, meta, true, siblings)).toBe('blocked');
    }
  });

  it('distinguishes a missing trace from a rejected capture and keeps pending requests pending', () => {
    expect(counterAvailability(undefined, 'en').throughput).toBeUndefined();
    expect(counterAvailability(null, 'en').throughput).toContain('No server trace');
    expect(counterAvailability(null, 'zh').cache).toContain('未返回服务端 trace');
    const meta = {
      server_counter_status: 'verified',
      server_cache_available: false,
    } as TraceServerMetrics['meta'];
    expect(counterAvailability(meta, 'en').throughput).toBeUndefined();
    expect(counterAvailability(meta, 'zh').cache).toContain('命中数据不可用');
    const available = counterAvailability({ ...meta, server_cache_available: true }, 'en');
    expect(available.cache).toBeUndefined();
    expect(available.intervals).toContain('Cache intervals unavailable');
  });

  it('composes the Chinese warmup note without repeating warmup', () => {
    const copy = AGENTIC_POINT_DETAIL_STRINGS.zh;
    const note = `${copy.warmupNotePrefix}${copy.warmupWord}${copy.warmupNoteBody}`;

    expect(note).toContain('warmup');
    expect(note).not.toMatch(/warmup\s+warmup/iu);
  });

  it('keeps a gauge-only aggregate distinct from rejected rates and a metadata-only trace', () => {
    const aggregate: TraceServerMetrics = {
      scope: 'aggregate',
      meta: {
        server_counter_status: 'verified',
        server_response_requests: 3,
        server_response_prompt_tokens: 111,
        server_response_generation_tokens: 27,
      } as TraceServerMetrics['meta'],
      timeslicesCount: 1,
      startNs: 0,
      endNs: 0,
      durationS: 0,
      prefixCacheHitRate: [],
      prefixCacheHitsTps: [],
      promptTokensBySource: {},
      queueDepth: [],
      kvCachePoolTokens: null,
      kvCacheUsageByEngine: [],
      hostKvCacheUsage: [],
      prefillTps: [],
      decodeTps: [],
      kvCacheUsage: points([0.25]),
      metricSources: [],
    };
    expect(metricScope(aggregate, 'en').pooledGauges).toBe(false);
    expect(metricScope(aggregate, 'en').responseOnly).toBe(false);
    expect(
      metricScope(
        {
          ...aggregate,
          meta: { ...aggregate.meta, server_partial_capture: 1 },
        },
        'zh',
      ).pooledGauges,
    ).toBe(true);
    const empty = { ...aggregate, timeslicesCount: 0, kvCacheUsage: [] };
    expect(metricScope(empty, 'en').responseOnly).toBe(true);
    expect(
      metricScope({ ...empty, meta: { ...empty.meta, server_response_requests: undefined } }, 'en')
        .responseOnly,
    ).toBe(false);
  });

  it('separates worker coverage from pools and never displays endpoint identities', () => {
    const source = {
      id: 'decode-2',
      role: 'decode',
      adapter: 'vllm',
      endpointUrl: 'internal.example:8000',
      nativeRole: null,
      workerId: null,
      dpRank: null,
      engine: '2',
    } as const;

    const metrics = {
      scope: 'service',
      meta: { disagg: true, prefill_num_workers: 2, decode_num_workers: 1 },
      metricSources: [
        { source },
        { source: { ...source, role: 'prefill', id: 'prefill-a' } },
        { source: { ...source, role: 'prefill', id: 'role:prefill' } },
        { source: { ...source, id: 'role:decode' } },
        { source: { ...source, id: 'physical' } },
      ],
    } as TraceServerMetrics;
    const scope = metricScope(metrics, 'en');
    expect(scope.coverage).toContain('Prefill 1/2 · Decode 1/1');
    expect(scope.countNote).toContain('differ');
    expect(scope.choice).toBe('Service · count prompts once');
    expect(scope.prefillComplete).toBe(false);
    expect(scope.incomplete).toBe(true);
    expect(scope.sources.map(({ label }) => label)).toEqual([
      'Decode · worker 1',
      'Prefill · worker 1',
      'Prefill total',
      'Decode total',
    ]);
    expect(metricScope(metrics, 'zh').sources[0]?.label).toBe('解码 · worker 1');
    const rejected = metricScope(
      { ...metrics, scope: 'pooled', meta: { ...metrics.meta, server_counter_status: 'mismatch' } },
      'en',
    );
    expect(rejected.withheld).toBe(true);
    expect(rejected.label).toBe('Service');
    expect(rejected.sources).toEqual(scope.sources);
    const full = {
      ...metrics,
      scope: 'pooled' as const,
      meta: { ...metrics.meta, prefill_num_workers: 3, server_counter_status: 'mismatch' as const },
      metricSources: [
        ...metrics.metricSources,
        ...['b', 'c'].map((id) => ({
          ...metrics.metricSources[1]!,
          source: { ...source, id, role: 'prefill' as const },
        })),
      ],
    };
    const mixed = metricScope(full, 'en');
    expect(mixed.coverage).toContain('Prefill 3/3 · Decode 1/1');
    expect(mixed.incomplete).toBe(false);
    expect(mixed.countNote).toBeNull();
    expect(mixed.prefillComplete).toBe(false);
    expect(mixed.reason).toContain('completed profiling requests');
    expect(mixed.choice).toBe('Service · rates unavailable');
    expect(metricScope(full, 'zh').reason).toContain('已完成请求');
    expect(
      metricScope({ ...full, meta: { ...full.meta, server_counter_status: 'verified' } }, 'en')
        .reason,
    ).toContain('double counting');
    expect(
      metricScope({ ...full, meta: { ...full.meta, decode_num_workers: 0 } }, 'en').countNote,
    ).toContain('omits');
    const wrongTrace = {
      ...metrics,
      meta: { ...metrics.meta, server_trace_identity_mismatch: 1 as const },
    };
    expect(metricScope(wrongTrace, 'en').sources).toEqual([]);
    expect(availableOverlaySources(wrongTrace)).toEqual([]);
    const invalidProfile = {
      ...metrics,
      meta: { ...metrics.meta, id: 445010, server_profile_invalid: 1 as const },
    };
    expect(metricScope(invalidProfile, 'en').sources).toEqual([]);
    expect(availableOverlaySources(invalidProfile)).toEqual([]);
    expect(chartAvailability(invalidProfile, 'en', true).throughput).toContain(
      'Missing or invalid profiling counts',
    );
    const legacy = metricScope({ ...metrics, scope: undefined }, 'en');
    expect(legacy.label).toBe('Service');
    expect(legacy.sources).toEqual([]);
  });

  it('keeps pooled rates out of default charts and overlays even for a verified profile', () => {
    const metrics = {
      scope: 'pooled',
      meta: { disagg: true, server_counter_status: 'verified', server_cache_available: true },
      kvCacheUsage: points([0]),
      hostKvCacheUsage: points([0.6]),
      queueDepth: [{ t: 0, running: 2, waiting: 1, total: 3 }],
      prefillTps: points([600]),
      decodeTps: points([30]),
      prefixCacheHitRate: points([0.9]),
      prefixCacheHitsTps: points([540]),
    } as TraceServerMetrics;
    for (const scope of ['pooled', undefined] as const) {
      const pooled = { ...metrics, scope };
      expect(chartAvailability(pooled, 'en').throughput).toContain('Pooled counters');
      expect(chartAvailability(pooled, 'zh').cache).toContain('重复统计');
      expect(availableOverlaySources(pooled).map((s) => s.key)).toEqual([
        'kvCacheUsage',
        'hostKvCacheUsage',
        'queueDepth',
      ]);
    }
    expect(counterAvailability(metrics.meta, 'en').cache).toBeUndefined();
    expect(chartAvailability(metrics, 'en', true).throughput).toBeUndefined();
    expect(chartAvailability(metrics, 'en', true).cache).toBeUndefined();
    const rejected = {
      ...metrics,
      meta: { ...metrics.meta, server_counter_status: 'mismatch' as const },
    };
    expect(chartAvailability(rejected, 'en').throughput).toContain('disagree');
    expect(chartAvailability(rejected, 'en', true).cache).toContain('disagree');
    expect(chartAvailability(rejected, 'en', true).throughput).toBeUndefined();
    expect(availableOverlaySources({ ...rejected, scope: 'service' }).map((s) => s.key)).toEqual([
      'kvCacheUsage',
      'hostKvCacheUsage',
      'queueDepth',
    ]);
    const service = { ...metrics, scope: 'service' as const, decodeTps: [] };
    expect(chartAvailability(service, 'en').throughput).toBeUndefined();
    const incomplete = { ...service, scope: 'aggregate' as const, prefillTps: [] };
    expect(chartAvailability(incomplete, 'en').throughput).toContain('incomplete or inconsistent');
    expect(chartAvailability(incomplete, 'zh').throughput).toContain('服务端采样不完整');
    expect(chartAvailability(incomplete, 'en', true).throughput).toBeUndefined();
    expect(counterAvailability(incomplete.meta, 'en').cache).toBeUndefined();
  });

  it('keeps KV worker labels independent of line order and hides endpoint identities', () => {
    for (const locale of ['en', 'zh'] as const) {
      expect(
        ['P1', 'P2', 'D1', 'D2', 'D3', 'P12'].map((name, i) => engineSeriesName(name, i, locale)),
      ).toEqual(['P1', 'P2', 'D1', 'D2', 'D3', 'P12']);
      expect(engineSeriesName('3', 0, locale)).toBe('DP 3');
    }
    expect(engineSeriesName('P1.internal.example:8000', 2, 'en')).toBe('Engine 3');
    expect(engineSeriesName('D1:8000', 2, 'zh')).toBe('引擎 3');
  });

  it('preserves legacy KV ranks after reordering without revealing worker or endpoint suffixes', () => {
    for (const locale of ['en', 'zh'] as const) {
      const ranks = ['DP 0', 'decode 0', 'prefill 0', 'decode 10', 'prefill 2 #2'];
      for (const rank of ranks) {
        expect(engineSeriesName(rank, 0, locale)).toBe(rank);
        expect(engineSeriesName(rank, 9, locale)).toBe(rank);
      }
    }
    expect(engineSeriesName('decode 0 (internal.example:8000)', 1, 'en')).toBe(
      'decode 0 (Engine 2)',
    );
    expect(engineSeriesName('decode 0 (abcd)', 2, 'en')).toBe('decode 0 (Engine 3)');
    expect(engineSeriesName('0 (10.0.0.1:8000)', 3, 'zh')).toBe('DP 0 (引擎 4)');
    expect(engineSeriesName('decode 0.internal.example:8000', 1, 'en')).toBe('Engine 2');
  });

  it('weights matched prompts only, retaining measured zero but not invalid or missing legs', () => {
    const series = {
      prefixCacheHitRate: points([0, 0.5, 1.1, -0.1, 0.5, 0.7]),
      prefixCacheHitsTps: points([0, 450, 110, -10, 110]),
      prefillTps: points([100, 900, 100, 100, 100, 100]),
    };
    expect(intervalHitRates(series, true)).toEqual(points([0.45, 0.45]));
    expect(intervalHitRates({ ...series, prefixCacheHitsTps: [] }, true)).toEqual([]);
    expect(intervalHitRates({ ...series, prefixCacheHitRate: [] }, true)).toEqual([]);
  });

  it('does not divide admission hits by completed throughput or show impossible gauges', () => {
    const series = {
      prefixCacheHitRate: [
        { t: 1, value: 0.5 },
        { t: 2, value: 1.5 },
      ],
      prefixCacheHitsTps: [
        { t: 1, value: 50 },
        { t: 2, value: 150 },
      ],
      prefillTps: [
        { t: 1, value: 10 },
        { t: 2, value: 100 },
      ],
    };
    expect(intervalHitRates(series, false)).toEqual([{ t: 1, value: 0.5 }]);
    expect(intervalHitRates({ ...series, prefixCacheHitsTps: [] }, false)).toEqual([
      { t: 1, value: 0.5 },
    ]);
  });

  it('keeps warmup and profiling as established English terms in Chinese controls', () => {
    expect(stagePhaseLabels('en')).toEqual({ profiling: 'Profiling', warmup: 'Warmup' });
    expect(stagePhaseLabels('zh')).toEqual({ profiling: 'profiling', warmup: 'warmup' });
    expect(timelinePhaseLabels('en')).toEqual({ profiling: 'Profiling', warmup: 'Warmup' });
    expect(timelinePhaseLabels('zh')).toEqual({ profiling: 'profiling', warmup: 'warmup' });
  });

  it('keeps the established subagent term in generated Chinese row labels', () => {
    expect(formatSubagentLabel('subagent_001_abcd', 'en')).toBe('subagent 001 · abcd');
    expect(formatSubagentLabel('subagent_001_abcd', 'zh')).toBe('subagent 001 · abcd');
  });
});

describe('agentic point detail views', () => {
  const t = AGENTIC_POINT_DETAIL_STRINGS.en;
  const values = (
    featureGateUnlocked: boolean,
    currentView: Parameters<typeof agenticDetailViewOptions>[1]['currentView'],
  ) =>
    agenticDetailViewOptions(t, { featureGateUnlocked, currentView }).map((option) => option.value);

  it('hides the PowerX view while the feature gate is locked', () => {
    expect(values(false, 'point')).toEqual(['point', 'timeline', 'aggregates', 'logs']);
  });

  it('offers the PowerX view once the feature gate is unlocked', () => {
    expect(values(true, 'point')).toEqual(['point', 'timeline', 'power', 'aggregates', 'logs']);
  });

  it('keeps the PowerX view for a locked visitor who opened a shared ?view=power link', () => {
    expect(values(false, 'power')).toContain('power');
  });
});

describe('metric source toolbar slot', () => {
  it('shows the toolbar for warmup points or several metric sources', () => {
    expect(showMetricSourceToolbar({ sourceCount: 0, hasWarmup: true })).toBe(true);
    expect(showMetricSourceToolbar({ sourceCount: 2, hasWarmup: false })).toBe(true);
  });

  it('offers a single diagnostic alongside the default, but not while loading', () => {
    expect(showMetricSourceToolbar({ sourceCount: 0, hasWarmup: false })).toBe(false);
    expect(showMetricSourceToolbar({ sourceCount: 1, hasWarmup: false })).toBe(true);
  });
});

describe('preview model whose deployment is not published', () => {
  const metrics = {
    scope: null,
    meta: { model: 'minimaxm4', server_counter_status: 'verified' },
    startNs: 1,
    endNs: 2,
    timeslicesCount: 1,
    prefillTps: [],
    decodeTps: [],
    metricSources: [],
  } as unknown as TraceServerMetrics;

  it.each([
    ['en', 'not published'],
    ['zh', '尚未发布'],
  ] as const)(
    'explains the missing server charts instead of blaming the capture (%s)',
    (locale, note) => {
      expect(metricScope(metrics, locale)).toMatchObject({
        responseOnly: true,
        layoutWithheld: true,
        sources: [],
      });
      expect(chartAvailability(metrics, locale).throughput).toContain(note);
      expect(counterAvailability(metrics.meta, locale).cache).toContain(note);
    },
  );

  it('leaves other models alone', () => {
    const other = { ...metrics, meta: { ...metrics.meta, model: 'minimaxm3' } };
    expect(metricScope(other, 'en')).toMatchObject({ responseOnly: false, layoutWithheld: false });
  });
});
