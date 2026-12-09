import { describe, expect, it } from 'bun:test';

import {
  computeChartDataFromMetricPhases,
  type MetricsMap,
  type RawMetric,
} from './compute-chart-series';
import { cacheHitRatesFromPromptTokenTotals } from './trace-replay-ingest';

const ENDPOINT = 'http://10.0.0.1:6100/metrics';

function counter(totals: number[], start: number, labels: Record<string, string> = {}) {
  return {
    endpoint_url: ENDPOINT,
    labels: { engine_type: 'prefill', ...labels },
    timeslices: totals.map((total, index) => ({
      start_ns: (start + index) * 1e9,
      end_ns: (start + index + 1) * 1e9,
      total,
      rate: total,
    })),
  };
}

function sglangPhase(
  prompt: number[],
  device: number[],
  host: number[],
  start: number,
): MetricsMap {
  const metric = (...series: ReturnType<typeof counter>[]): RawMetric => ({ series });
  return {
    'sglang:prompt_tokens': metric(counter(prompt, start)),
    'sglang:cached_tokens': metric(
      counter(device, start, { cache_source: 'device' }),
      counter(host, start, { cache_source: 'host' }),
    ),
  };
}

describe('prompt token totals with a warmup phase', () => {
  // Warmup runs against a cold cache, so its hit rate is far below profiling's.
  const warmup = sglangPhase([100, 100], [20, 30], [10, 10], -2);
  const profiling = sglangPhase([100, 100], [80, 90], [10, 5], 0);

  it('keeps warmup slices in the chart series', () => {
    const { series } = computeChartDataFromMetricPhases(profiling, warmup, {
      framework: 'sglang',
    });
    expect(series.prefillTps).toHaveLength(4);
  });

  it('counts only the profiling window in the totals behind the cache hit rates', () => {
    const { promptTokenTotals } = computeChartDataFromMetricPhases(profiling, warmup, {
      framework: 'sglang',
    });
    expect(promptTokenTotals.prompt).toBe(200);
    expect(promptTokenTotals.bySource['cache hit (HBM)']).toBe(170);
    expect(promptTokenTotals.bySource['cache hit (CPU offload)']).toBe(15);
    expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({
      gpu: 0.85,
      cpu: 0.075,
    });
  });

  it('excludes warmup slices that overlap the start of profiling', () => {
    // A profiling boundary scrape can start before warmup's last scrape ends.
    const overlapping = sglangPhase([100, 100, 100], [20, 30, 40], [10, 10, 10], -3);
    const early = sglangPhase([100, 100], [80, 90], [10, 5], -2);
    const { promptTokenTotals } = computeChartDataFromMetricPhases(early, overlapping, {
      framework: 'sglang',
    });
    expect(cacheHitRatesFromPromptTokenTotals(promptTokenTotals)).toEqual({
      gpu: 0.85,
      cpu: 0.075,
    });
  });

  it('matches the totals of the profiling phase alone', () => {
    const withWarmup = computeChartDataFromMetricPhases(profiling, warmup, { framework: 'sglang' });
    const alone = computeChartDataFromMetricPhases(profiling, {}, { framework: 'sglang' });
    expect(withWarmup.promptTokenTotals).toEqual(alone.promptTokenTotals);
  });
});
