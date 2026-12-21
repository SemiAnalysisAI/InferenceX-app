import { describe, expect, test } from 'bun:test';

import type { InferenceData, RenderableGraph } from '@/components/inference/types';
import {
  formatReplayMetric,
  replayCuratedHardware,
  replayDataDate,
  replayEvidence,
  replayMetricUnit,
  replayPeak,
  replayScopedDashboardHardware,
  replaySeriesCount,
} from './replay-result';

function point(overrides: Partial<InferenceData>): InferenceData {
  return {
    x: 100,
    y: 1000,
    date: '2026-12-19',
    curve_date: '2026-12-19',
    hwKey: 'b200',
    conc: 64,
    precision: 'fp4',
    framework: 'SGLang',
    run_url: 'https://inferencex.semianalysis.com/run/example',
    ...overrides,
  } as InferenceData;
}

function graph(data: InferenceData[]): RenderableGraph {
  return { data } as RenderableGraph;
}

describe('Benchmark Replay measured-result transformations', () => {
  test('uses compact tokens per dollar, never dollars per million for cost', () => {
    expect(formatReplayMetric(2108136965, 'y_tokensPerDollarH', 'en')).toBe('2.11B');
    expect(replayMetricUnit('y_tokensPerDollarH', 'en')).toBe('tok/$1 TCO');
    expect(replayMetricUnit('y_tokensPerDollarH', 'zh')).toBe('tok/$1 TCO');
    expect(replayMetricUnit('y_tpPerGpu', 'en')).toBe('tok/s/chip');
    expect(replayMetricUnit('y_tpPerGpu', 'zh')).toBe('tok/s/chip');
    expect(replayMetricUnit('y_tpPerMw', 'en')).toBe('tok/s/MW');
    expect(replayMetricUnit('y_tpPerMw', 'zh')).toBe('tok/s/MW');
    expect(formatReplayMetric(80462.508, 'y_tpPerGpu', 'en')).toBe('80,463');
    expect(formatReplayMetric(5234.21, 'y_tpPerMw', 'en')).toBe('5,234');
  });
  test('reports the maximum measured point in the newest plotted date', () => {
    const graphs = [
      graph([
        point({ y: 5000, x: 70 }),
        point({ y: 8000, x: 90, date: '2026-12-18', curve_date: '2026-12-18' }),
      ]),
    ];
    expect(replayPeak(graphs)?.point.y).toBe(5000);
    expect(replayDataDate(graphs)).toBe('2026-12-19');
    expect(replaySeriesCount(graphs)).toBe(2);
  });

  test('curates at most five hardware series and keeps the measured peak featured', () => {
    const graphs = [
      graph(
        Array.from({ length: 7 }, (_, i) =>
          point({
            hwKey: `system-${i}`,
            y: 1000 * (i + 1),
          }),
        ),
      ),
    ];
    const selected = replayCuratedHardware(graphs);
    expect(selected).toHaveLength(5);
    expect(selected[0]).toBe('system-6');
    expect(new Set(selected).size).toBe(5);
    expect(selected.some((key) => /^[0-9]/.test(key))).toBe(false);
    expect(replayScopedDashboardHardware(graphs, new Set(), false)).toBeNull();
    const scope = replayScopedDashboardHardware(graphs, new Set(), true);
    expect(scope?.size).toBe(5);
    expect(scope?.has(selected[0])).toBe(true);
    const narrowed = replayScopedDashboardHardware(graphs, new Set([selected[0]]), true);
    expect(narrowed?.size).toBe(1);
    expect(narrowed?.has(selected[0])).toBe(true);
  });

  test('pairs matching hardware and concurrency without interpolating', () => {
    const graphs = [
      graph([
        point({ y: 5000, x: 120, run_url: 'https://example.test/current' }),
        point({
          y: 4000,
          x: 100,
          date: '2026-12-18',
          curve_date: '2026-12-18',
        }),
        point({
          y: 9000,
          conc: 32,
          date: '2026-12-18',
          curve_date: '2026-12-18',
        }),
      ]),
    ];
    const evidence = replayEvidence(graphs);
    expect(evidence?.baseline?.point.y).toBe(4000);
    expect(evidence?.sharedConcurrency).toBe(true);
    expect(evidence?.throughputDeltaPct).toBe(25);
    expect(evidence?.interactivityDeltaPct).toBe(20);
    expect(evidence?.current.point.run_url).toBe('https://example.test/current');
  });

  test('refuses a delta when no baseline shares hardware and concurrency', () => {
    const evidence = replayEvidence([
      graph([
        point({ y: 5000 }),
        point({
          y: 4000,
          hwKey: 'mi355x',
          date: '2026-12-18',
          curve_date: '2026-12-18',
        }),
      ]),
    ]);
    expect(evidence?.baseline).toBeNull();
    expect(evidence?.throughputDeltaPct).toBeNull();
    expect(evidence?.sharedConcurrency).toBe(false);
  });
});
