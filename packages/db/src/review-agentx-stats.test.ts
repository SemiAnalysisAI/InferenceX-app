import { gzipSync } from 'node:zlib';
import { it, expect } from 'bun:test';
import type { TraceServerMetrics } from './queries/trace-server-metrics';
import { chartPatch, readBounds } from './review-agentx-stats';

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
