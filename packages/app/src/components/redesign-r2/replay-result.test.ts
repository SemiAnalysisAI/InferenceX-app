import { describe, expect, test } from 'bun:test';

import type { InferenceData, RenderableGraph } from '@/components/inference/types';
import { replayDataDate, replayEvidence, replayPeak, replaySeriesCount } from './replay-result';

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

  test('pairs matching hardware and concurrency without interpolating', () => {
    const graphs = [
      graph([
        point({ y: 5000, x: 120, run_url: 'https://example.test/current' }),
        point({ y: 4000, x: 100, date: '2026-12-18', curve_date: '2026-12-18' }),
        point({ y: 9000, conc: 32, date: '2026-12-18', curve_date: '2026-12-18' }),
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
        point({ y: 4000, hwKey: 'mi355x', date: '2026-12-18', curve_date: '2026-12-18' }),
      ]),
    ]);
    expect(evidence?.baseline).toBeNull();
    expect(evidence?.throughputDeltaPct).toBeNull();
    expect(evidence?.sharedConcurrency).toBe(false);
  });
});
