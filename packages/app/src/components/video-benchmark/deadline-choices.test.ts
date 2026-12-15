import { expect, it } from 'bun:test';
import { deadlineChoices } from './deadline-choices';
import { videoHistoryEntry } from './history';
import type { VideoPoint } from './metrics';
import { videoPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
import { DEFAULT_RESULTS_STATE, resultProjection } from './results';
import type { ResultsEvidence } from './results-evidence';

it('requires a complete, approved, lossless C1 measurement with all 20 client timings', () => {
  const entry = videoHistoryEntry(referenceQualityFixture(20).stored, null);
  const points = videoPoints([
    { schemaVersion: 1, nextPage: null, entries: [{ ...entry, approved: true }] },
  ]);
  const [cell] = resultProjection(points, DEFAULT_RESULTS_STATE).cells;
  const point = (change: Partial<VideoPoint>) => ({ ...cell, point: { ...cell.point, ...change } });
  const evidence = (change: Partial<ResultsEvidence>) => {
    const results = { ...cell.evidence!, ...change };
    return { ...point({ results }), evidence: results };
  };
  const partial = cell.evidence!.latencies!.slice(1);
  const invalid = [
    point({ approved: false }),
    point({ approved: undefined }),
    point({ preview: true }),
    point({ concurrency: 2 }),
    point({ status: 'partial' }),
    point({ scheduled: 21 }),
    point({ valid: 19 }),
    { ...cell, overlay: true },
    { ...cell, evidence: null },
    evidence({ verified: false }),
    evidence({ optimizations: ['cache-dit'] }),
    evidence({ latencies: null }),
    evidence({ latencies: partial }),
    ...[0, -1, NaN, Infinity, 191].map((t) => evidence({ latencies: [t, ...partial] })),
    ...[null, 0, NaN, Infinity].flatMap((time) => [
      { ...cell, deliveryP50: time },
      { ...cell, deliveryMax: time },
    ]),
  ];
  expect(deadlineChoices(invalid, 180, 'h')).toMatchObject({ measured: 0, quickestMax: null });
  const graph = evidence({ optimizations: ['cuda-graph'] });
  expect(deadlineChoices([graph], 180, 'h').byTime[0]).toBe(graph);
});
