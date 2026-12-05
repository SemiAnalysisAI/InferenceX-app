import { describe, expect, it } from 'bun:test';
import { comparePoints, gpuSecondsPerClip, medianSpeedup, scalingEfficiency } from './comparison';
import type { VideoPoint } from './metrics';

// Synthetic test fixtures, chosen to make each rule visible. They are not benchmark measurements.
type Compared = Parameters<typeof comparePoints>[0];
type Evidence = NonNullable<VideoPoint['results']>;
const results = (overrides: Partial<Evidence> = {}) => {
  const recorded: Partial<Evidence> = {
    engine: 'vllm-omni',
    optimizations: [],
    precision: 'bf16',
    powerValid: true,
    ...overrides,
  };
  return recorded as Evidence;
};
const point = (overrides: Partial<Compared> = {}): Compared => ({
  results: results(),
  runId: '1',
  hardwareKey: 'b200',
  workloadKey: 'workload',
  concurrency: 1,
  participating: 1,
  valid: 20,
  p50: 100,
  wallSeconds: 2000,
  server: { tp: 1, ulysses: 1, attention: null },
  observedAt: '2026-11-15T04:00:00Z',
  ...overrides,
});

describe('baseline against candidate', () => {
  it('reads controlled scaling from GPU-seconds per clip, not from the median alone', () => {
    // 20 of 20 valid on both sides: 2 GPUs at 200 s a clip against 4 GPUs at 110 s a clip.
    const baseline = point({ participating: 2, p50: 200, wallSeconds: 4000 });
    const candidate = point({ participating: 4, p50: 110, wallSeconds: 2200 });
    const result = comparePoints(baseline, candidate);
    expect(result.comparable).toBe(true);
    expect(result.gpuSecondsPerClip).toEqual({ baseline: 400, candidate: 440 });
    expect(result.scalingEfficiency).toBeCloseTo(0.909, 3);
    expect(result.limits).toEqual([]);
  });

  it('gives the total-time speedup only when it is not the median one', () => {
    // Candidate: 19 clips at 50 s and one at 1050 s, the same 2000 s of wall time as the baseline.
    expect(comparePoints(point(), point({ p50: 50 })).totalTimeSpeedup).toBe(1);
    // B200 Wan2.2 BF16 at 2 and 4 GPUs as published (run 43669876970): 1.8245 against 1.8254.
    const published = comparePoints(
      point({ participating: 2, p50: 57.7346, wallSeconds: 1156.18 }),
      point({ participating: 4, p50: 31.6443, wallSeconds: 633.39 }),
    );
    expect(published.totalTimeSpeedup).toBeNull();
  });

  it('charges failed and invalid requests to the valid clips', () => {
    // Candidate: 18 valid clips at 100 s, a 300 s timeout and one invalid clip after 100 s.
    const result = comparePoints(point(), point({ valid: 18, wallSeconds: 2200 }));
    expect(result.gpuSecondsPerClip.baseline).toBe(100);
    expect(result.gpuSecondsPerClip.candidate).toBeCloseTo(122.2, 1);
    expect(result.scalingEfficiency).toBeNull();
  });

  it('forms no ratio across workloads or from a missing input', () => {
    const other = comparePoints(point(), point({ workloadKey: 'another', p50: 50 }));
    expect(other).toMatchObject({
      comparable: false,
      totalTimeSpeedup: null,
      scalingEfficiency: null,
    });
    expect(
      comparePoints(point({ workloadKey: null }), point({ workloadKey: null })).comparable,
    ).toBe(false);
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: 2000, participating: null })).toBeNull();
    expect(gpuSecondsPerClip({ valid: 0, wallSeconds: 2000, participating: 2 })).toBeNull();
    expect(medianSpeedup({ p50: null }, { p50: 50 })).toBeNull();
  });

  it('names what limits a pair: other runs, an unrecorded precision or layout, invalid power', () => {
    const baseline = point({
      participating: 2,
      results: results({ precision: undefined, powerValid: false }),
      server: null,
    });
    const candidate = point({ runId: '2', participating: 4, observedAt: '2026-11-28T08:00:00Z' });
    expect(comparePoints(baseline, candidate).limits).toEqual([
      { kind: 'runs', dates: ['2026-11-15', '2026-11-28'], daysApart: 13 },
      { kind: 'precision_unrecorded', side: 'baseline' },
      { kind: 'layout_unrecorded', side: 'baseline' },
      { kind: 'power_invalid', side: 'baseline' },
    ]);
    // An unrecorded precision is never taken to match a recorded one.
    expect(scalingEfficiency(baseline, candidate)).toBeNull();
  });
});
