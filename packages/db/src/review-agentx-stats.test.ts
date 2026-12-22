import { gzipSync } from 'node:zlib';
import { it, expect } from 'bun:test';
import type { TraceServerMetrics } from './queries/trace-server-metrics';
import { chartPatch, readBounds, refreshServicePrefix } from './review-agentx-stats';

const bounds = { startNs: 5e9, endNs: 15e9 };
const samples = [0, 4.99, 5.01, 6, 7, 14, 15].map((t) => ({ t, value: t === 7 ? 0.5 : 0.25 }));
function trace() {
  return {
    scope: 'aggregate',
    meta: {
      framework: 'sglang',
      disagg: false,
      server_counter_status: 'verified',
      server_cache_available: true,
    },
    startNs: 0,
    endNs: 15e9,
    durationS: 15,
    kvCacheUsage: samples,
    prefixCacheHitRate: samples,
    prefillTps: samples.map(({ t }) => ({ t, value: 4 })),
    decodeTps: samples,
    prefixCacheHitsTps: samples.map(({ t, value }) => ({ t, value: value * 4 })),
  } as unknown as TraceServerMetrics;
}

const header = (phase: string, warmup: number, warmStart = 1e9) =>
  gzipSync(
    JSON.stringify({
      summary: {
        phase_time_ranges: {
          profiling: { start_ns: 5e9, end_ns: 15e9 },
          warmup: { start_ns: warmStart, end_ns: warmup },
        },
      },
      metrics_phase: phase,
      metrics: Array.from({ length: 4000 }, (_, i) => i),
    }),
  ).subarray(0, 512);
it('rejects truncated headers, inverted ranges, full overlaps and incorrect phases', () => {
  expect(readBounds(header('profiling', 4e9))).toEqual(bounds);
  expect(readBounds(header('warmup', 4e9))).toBeNull();
  expect(readBounds(header('profiling', 15e9))).toBeNull();
  expect(readBounds(header('profiling', 6e9, 5.5e9))).toBeNull();
  expect(readBounds(header('profiling', 3e9, 4e9))).toBeNull();
  expect(readBounds(header('profiling', 4e9).subarray(0, 20))).toBeNull();
});
it('uses the uncontested profiling suffix and excludes the overlap and boundary bins', () => {
  const suffix = readBounds(header('profiling', 5.32e9));
  expect(suffix).toEqual({ startNs: 5.32e9, endNs: 15e9 });
  const patch = chartPatch(trace(), {}, suffix!);
  expect(patch.kvCacheUtil).toMatchObject({ n: 1, mean: 0.5 });
  expect(patch.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.5 });
  expect(patch.serverChartWindow?.startNs).toBe(5.32e9);
});
it('uses measured admission components for TokenSpeed, never completed TPS or padded misses', () => {
  const t = trace();
  t.meta.framework = 'tokenspeed';
  t.prefillTps = [{ t: 6, value: 100 }];
  t.promptTokensBySource = {
    'cache hit (HBM)': t.prefixCacheHitsTps,
    'cache hit (CPU offload)': [{ t: 6, value: 1 }],
    'compute (miss)': [{ t: 6, value: 2 }],
  };
  expect(chartPatch(t, {}, bounds).prefixCacheHitRate).toMatchObject({ mean: 0.25, n: 1 });
  t.promptTokensBySource['compute (miss)'] = [{ t: 6, value: 1 }];
  expect(chartPatch(t, {}, bounds).prefixCacheHitRate).toBeUndefined();
});
it('checks vLLM frontend reuse against the same-tick worker partition without replacing raw stats', () => {
  const t = trace();
  t.meta.framework = 'dynamo-vllm';
  t.meta.disagg = true;
  t.scope = 'frontend';
  t.prefillTps = [
    { t: 6, value: 100 },
    { t: 7, value: 50 },
  ];
  const local = [
    { t: 6, value: 1 },
    { t: 7, value: 2 },
  ];
  const compute = [
    { t: 6, value: 2 },
    { t: 7, value: 2 },
  ];
  const transfer = [
    { t: 6, value: 1 },
    { t: 7, value: 0 },
  ];
  t.promptTokensBySource = {
    local_cache_hit: local,
    local_compute: compute,
    external_kv_transfer: transfer,
  };
  const raw = chartPatch(trace(), {}, bounds).prefixCacheHitRate!;
  const prior = { prefixCacheHitRate: { ...raw, mean: 0.9 }, kvCacheUtil: raw };
  const patch = chartPatch(t, prior, bounds);
  expect(patch.serverPrefixScope).toBe('frontend');
  expect(patch.chartPrefixCacheHitRate).toEqual(raw);
  expect(patch.prefixCacheHitRate).toBeUndefined();
  expect(patch.kvCacheUtil).toBeUndefined();
  expect(chartPatch(t, { ...prior, ...patch }, bounds)).toEqual({});
  const replacements: TraceServerMetrics['promptTokensBySource'][] = [
    { local_cache_hit: [{ t: 6, value: 2 }, local[1]!] },
    { external_kv_transfer: transfer.slice(0, 1) },
    { local_compute: [{ t: 6.01, value: 2 }, compute[1]!] },
    { external_kv_transfer: [...transfer, transfer[1]!] },
    { local_compute: [{ t: 6, value: 3 }, compute[1]!] },
    { unclassified: local },
  ];
  for (const replacement of replacements) {
    expect(
      chartPatch(
        { ...t, promptTokensBySource: { ...t.promptTokensBySource, ...replacement } },
        prior,
        bounds,
      ),
    ).toEqual({});
  }
});
it('never recovers gauges or paired rates from empty profiling populations (#445010)', () => {
  for (const meta of [
    { server_profile_invalid: 1 },
    { total_requests_completed: 0 },
    { mean_input_tokens: -1 },
    { mean_output_tokens_actual: 0 },
  ]) {
    const t = trace();
    Object.assign(t.meta, meta);
    expect(chartPatch(t, {}, bounds)).toEqual({});
  }
});
it('omits ambiguous bins and labels only new distributions', () => {
  const patch = chartPatch(trace(), {}, bounds);
  expect(patch.kvCacheUtil?.n).toBe(2);
  expect(patch.prefixCacheHitRate?.mean).toBe(0.375);
  expect(patch.serverChartWindow).toEqual({
    ...bounds,
    kvCacheUtil: true,
    prefixCacheHitRate: true,
  });
  expect(chartPatch(trace(), patch, bounds)).toEqual({});
  const kvOnly = {
    kvCacheUtil: patch.kvCacheUtil,
    serverChartWindow: { ...bounds, kvCacheUtil: true as const },
  };
  const supplement = chartPatch(trace(), kvOnly, bounds);
  expect(supplement.kvCacheUtil).toBeUndefined();
  expect(supplement.prefixCacheHitRate).toEqual(patch.prefixCacheHitRate);
  expect(supplement.serverChartWindow).toEqual(patch.serverChartWindow);
  expect(chartPatch(trace(), kvOnly, { ...bounds, startNs: bounds.startNs + 1e8 })).toEqual({});
  expect(chartPatch(trace(), { kvCacheUtil: patch.kvCacheUtil }, bounds).serverChartWindow).toEqual(
    { ...bounds, prefixCacheHitRate: true },
  );
});
it('clips the profiling suffix to the chart clock at 95% coverage without extending samples', () => {
  const t = trace();
  t.endNs = 100e9;
  t.durationS = 100;
  t.kvCacheUsage = [
    { t: 98, value: 0.6 },
    { t: 99, value: 0.7 },
  ];
  const b = { startNs: 5e9, endNs: 105e9 };
  const patch = chartPatch(t, {}, b);
  expect(patch.kvCacheUtil).toMatchObject({ n: 1, mean: 0.6 });
  expect(patch.serverChartWindow).toEqual({
    startNs: 5e9,
    endNs: 100e9,
    missingEndSeconds: 5,
    kvCacheUtil: true,
    prefixCacheHitRate: true,
  });
  expect(chartPatch(t, {}, { ...b, endNs: 105.01e9 })).toEqual({});
  expect(chartPatch({ ...t, durationS: 99 }, {}, b)).toEqual({});
});
it('refuses pooled diagnostics or unsupported paired samples without suppressing independent KV', () => {
  const t = trace();
  t.meta.disagg = true;
  t.scope = 'pooled';
  expect(chartPatch(t, {}, bounds).serverChartWindow).toEqual({ ...bounds, kvCacheUtil: true });
  t.scope = 'service';
  t.prefixCacheHitsTps[3]!.t += 0.01;
  expect(chartPatch(t, {}, bounds).prefixCacheHitRate).toBeUndefined();
  t.meta.server_trace_identity_mismatch = 1;
  expect(chartPatch(t, {}, bounds)).toEqual({});
});
it('refreshes only the original chart-derived service prefix key after proven worker exclusions', () => {
  const before = trace();
  before.scope = 'service';
  before.meta.disagg = true;
  const prior = chartPatch(before, {}, bounds);
  const after = {
    ...before,
    prefixCacheHitRate: before.prefixCacheHitRate.filter((p) => p.t !== 6),
  };
  const invalid = new Set([6]);
  const next = refreshServicePrefix(after, before, invalid, prior, bounds);
  expect(Object.keys(next)).toEqual(['prefixCacheHitRate']);
  expect(next.prefixCacheHitRate).toMatchObject({ n: 1, mean: 0.5 });
  const alternate = {
    ...prior,
    chartPrefixCacheHitRate: prior.prefixCacheHitRate!,
    prefixCacheHitRate: { ...prior.prefixCacheHitRate!, mean: 0.9 },
  };
  expect(refreshServicePrefix(after, before, invalid, alternate, bounds)).toEqual({
    chartPrefixCacheHitRate: next.prefixCacheHitRate,
  });
  expect(refreshServicePrefix(after, before, invalid, { ...prior, ...next }, bounds)).toEqual({});
  expect(refreshServicePrefix(after, before, new Set([7]), prior, bounds)).toEqual({});
  expect(
    refreshServicePrefix(
      after,
      before,
      invalid,
      { ...prior, prefixCacheHitRate: { ...prior.prefixCacheHitRate!, p99: 0.99 } },
      bounds,
    ),
  ).toEqual({});
  expect(
    refreshServicePrefix(
      after,
      before,
      invalid,
      { ...prior, serverChartWindow: undefined },
      bounds,
    ),
  ).toEqual({});
  expect(
    refreshServicePrefix(
      after,
      before,
      invalid,
      { ...prior, serverPrefixScope: 'frontend' },
      bounds,
    ),
  ).toEqual({});
  expect(refreshServicePrefix(after, before, invalid, prior, { ...bounds, endNs: 14e9 })).toEqual(
    {},
  );
  expect(
    refreshServicePrefix({ ...after, scope: 'pooled' }, before, invalid, prior, bounds),
  ).toEqual({});
  expect(
    refreshServicePrefix({ ...after, prefixCacheHitsTps: [] }, before, invalid, prior, bounds),
  ).toEqual({});
  expect(
    refreshServicePrefix(
      { ...after, prefixCacheHitRate: [{ t: 7, value: 0.4 }] },
      before,
      invalid,
      prior,
      bounds,
    ),
  ).toEqual({});
  expect(
    refreshServicePrefix(
      { ...after, prefixCacheHitRate: [] },
      before,
      new Set([6, 7]),
      prior,
      bounds,
    ),
  ).toEqual({});
});

it('only authenticates the original split result when every percentile agrees', () => {
  const t = trace();
  t.meta.disagg = true;
  t.scope = 'frontend';
  const prior = chartPatch(t, {}, bounds);
  const existing = { kvCacheUtil: prior.kvCacheUtil, prefixCacheHitRate: prior.prefixCacheHitRate };
  expect(chartPatch(t, existing, bounds)).toEqual({ serverPrefixScope: 'frontend' });
  const different = chartPatch(
    t,
    { ...existing, prefixCacheHitRate: { ...prior.prefixCacheHitRate!, p90: 0.88 } },
    bounds,
  );
  expect(different.prefixCacheHitRate).toBeUndefined();
  expect(different.chartPrefixCacheHitRate).toEqual(prior.prefixCacheHitRate!);
  expect(different.serverChartWindow).toEqual({ ...bounds, prefixCacheHitRate: true });
});
