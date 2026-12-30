import { expect, it } from 'bun:test';
import { videoHistoryEntry } from './history';
import { packInitialData, unpackInitialData, videoClipSourceKey } from './initial-data';
import { namedRunPoints } from './points';
import { referenceQualityFixture } from './reference-quality.fixture';
import { DEFAULT_RESULTS_STATE } from './results';
import { publishedResultsSide } from './results-clips';

it('sends a workload shared by two runs and their clips once, and the browser gets both back', () => {
  const runs = [
    referenceQualityFixture(20, '123', 7).stored,
    referenceQualityFixture(20, '456', 8, 'b'.repeat(64), 'NVIDIA H100').stored,
  ];
  const unkeyed = videoHistoryEntry(runs[0], null);
  unkeyed.sources[0].observations[0].workloadKey = null;
  const page = {
    schemaVersion: 1 as const,
    entries: [...runs.map((saved) => videoHistoryEntry(saved, null)), unkeyed],
    nextPage: 6,
  };
  const sides = runs.map((saved) => {
    const point = namedRunPoints([page], saved.runId).find(({ cell }) => cell === 'c1')!;
    return [videoClipSourceKey(point), publishedResultsSide(saved, point)] as const;
  });
  const shared = sides[0][1].generationKey;
  expect(shared).toContain('A drummer taps a snare drum.');
  const data = {
    state: DEFAULT_RESULTS_STATE,
    history: { pages: [page], replay: false },
    sides: { ...Object.fromEntries(sides), unread: null },
  };
  const seed = packInitialData(data);
  expect(seed.workloadKeys.filter((key) => key === shared)).toHaveLength(1);
  expect(JSON.stringify([seed.history, seed.sides]).split(JSON.stringify(shared))).toHaveLength(1);
  expect(unpackInitialData(seed)).toEqual(data);
});
