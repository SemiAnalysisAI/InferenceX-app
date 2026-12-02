import { describe, expect, it } from 'bun:test';
import { comparePoints, gpuSecondsPerClip, medianSpeedup, scalingEfficiency } from './comparison';
import type { VideoPoint } from './metrics';
import { DEFAULT_RESULTS_STATE, resultCell } from './results';
import type { ResultsEvidence } from './results-evidence';

// Synthetic test fixtures, chosen to make each rule visible. They are not benchmark measurements.
const evidence = (overrides: Partial<ResultsEvidence> = {}): ResultsEvidence => ({
  workloadHash: 'a'.repeat(64),
  manifestHash: 'b'.repeat(64),
  verified: true,
  engine: 'vllm-omni',
  optimizations: [],
  precision: 'bf16',
  mode: 't2v',
  attempted: 20,
  notStarted: 0,
  latencies: null,
  powerValid: true,
  peakPowerW: null,
  gpuMemoryMiB: null,
  warmupSeconds: null,
  failures: { timeout: 0, oom: 0, engine: 0, transport: 0, other: 0 },
  ...overrides,
});
const point = (overrides: Partial<VideoPoint>): VideoPoint => ({
  results: evidence(),
  id: 'sha:c1',
  runId: '1',
  artifactId: 1,
  cell: 'c1',
  hardwareKey: 'b200',
  hardwareName: 'NVIDIA B200',
  runtime: 'rev',
  model: 'model',
  workload: 'w',
  workloadKey: 'workload',
  concurrency: 1,
  participating: 1,
  allocated: 8,
  replicas: null,
  valid: 20,
  completed: 20,
  scheduled: 20,
  failed: 0,
  samples: 20,
  p50: 100,
  p90: null,
  wallSeconds: 2000,
  durationSeconds: 5,
  frameCount: 80,
  energyKj: null,
  avgPowerW: null,
  enforcedLimitW: null,
  server: { tp: 1, ulysses: 1, attention: null },
  status: 'complete',
  observedAt: '2026-11-15T04:00:00Z',
  ...overrides,
});
const cell = (overrides: Partial<VideoPoint> = {}) =>
  resultCell(point(overrides), DEFAULT_RESULTS_STATE);
const kinds = (c: ReturnType<typeof comparePoints>) => c.limits.map((limit) => limit.kind);

describe('baseline against candidate', () => {
  it('reads controlled scaling from GPU-seconds per clip, not from the median alone', () => {
    // 20 of 20 valid on both sides: 2 GPUs at 200 s a clip against 4 GPUs at 110 s a clip.
    const baseline = cell({ participating: 2, p50: 200, wallSeconds: 4000 });
    const candidate = cell({ id: 'sha4:c1', participating: 4, p50: 110, wallSeconds: 2200 });
    const result = comparePoints(baseline, candidate);
    expect(result.comparable).toBe(true);
    expect(result.medianSpeedup).toBeCloseTo(1.818, 3);
    expect(result.gpuSecondsPerClip).toEqual({ baseline: 400, candidate: 440 });
    expect(result.scalingEfficiency).toBeCloseTo(0.909, 3);
    expect(result.costPerClip).toEqual({ direction: 'worse', percent: '10' });
    expect(kinds(result)).toEqual([]);
  });

  it('prices unequal request runtimes from total time, never from the median', () => {
    // Candidate: 19 clips at 50 s and one at 1050 s, the same 2000 s of wall time as the baseline.
    const result = comparePoints(cell(), cell({ id: 'sha2:c1', p50: 50 }));
    expect(result.medianSpeedup).toBe(2);
    expect(result.meanSpeedup).toBe(1);
    expect(result.costPerClip).toEqual({ direction: 'same' });
    expect(result.limits).toEqual([
      { kind: 'median_mean_disagree', medianSpeedup: 2, meanSpeedup: 1 },
    ]);
  });

  it('takes a median and a total-time speedup within tolerance as agreeing', () => {
    // B200 Wan2.2 BF16 at 2 and 4 GPUs as published (run 43669876970): 1.8245 against 1.8254.
    const result = comparePoints(
      cell({ participating: 2, p50: 57.7346, wallSeconds: 1156.18 }),
      cell({ id: 'sha4:c1', participating: 4, p50: 31.6443, wallSeconds: 633.39 }),
    );
    expect(kinds(result)).toEqual([]);
  });

  it('charges failed and invalid requests to the valid clips and reports who failed', () => {
    // Candidate: 18 valid clips at 100 s, a 300 s timeout and one invalid clip after 100 s.
    const candidate = cell({
      id: 'sha3:c1',
      valid: 18,
      failed: 2,
      samples: 18,
      wallSeconds: 2200,
      status: 'failed',
      results: evidence({
        failures: { timeout: 1, oom: 0, engine: 0, transport: 0, other: 0 },
      }),
    });
    const result = comparePoints(cell(), candidate);
    expect(result.medianSpeedup).toBe(1);
    expect(result.gpuSecondsPerClip.baseline).toBe(100);
    expect(result.gpuSecondsPerClip.candidate).toBeCloseTo(122.2, 1);
    expect(result.costPerClip).toEqual({ direction: 'worse', percent: '22' });
    expect(result.population.candidate).toMatchObject({
      scheduled: 20,
      valid: 18,
      failed: 2,
      failures: { timeout: 1 },
    });
    expect(result.limits).toContainEqual({
      kind: 'incomplete',
      side: 'candidate',
      valid: 18,
      scheduled: 20,
    });
    expect(result.scalingEfficiency).toBeNull();
  });

  it('forms no ratio across workloads or from a missing input', () => {
    const other = comparePoints(cell(), cell({ workloadKey: 'another', p50: 50 }));
    expect(other).toMatchObject({
      comparable: false,
      medianSpeedup: null,
      meanSpeedup: null,
      scalingEfficiency: null,
      costPerClip: null,
      costPerVideoSecond: null,
    });
    expect(comparePoints(cell({ workloadKey: null }), cell({ workloadKey: null })).comparable).toBe(
      false,
    );
    expect(gpuSecondsPerClip({ valid: 20, wallSeconds: 2000, participating: null })).toBeNull();
    expect(gpuSecondsPerClip({ valid: 0, wallSeconds: 2000, participating: 2 })).toBeNull();
    expect(medianSpeedup({ p50: null }, { p50: 50 })).toBeNull();
  });

  it('names what limits a pair: other runs, an unrecorded precision or layout, invalid power', () => {
    const unrecorded = evidence({ powerValid: false });
    delete unrecorded.precision;
    const baseline = cell({ participating: 2, results: unrecorded, server: null });
    const candidate = cell({
      id: 'sha4:c1',
      runId: '2',
      participating: 4,
      observedAt: '2026-11-28T08:00:00Z',
    });
    const result = comparePoints(baseline, candidate);
    expect(result.limits).toEqual([
      {
        kind: 'runs',
        baseline: { runId: '1', date: '2026-11-15' },
        candidate: { runId: '2', date: '2026-11-28' },
        daysApart: 13,
      },
      { kind: 'precision_unrecorded', side: 'baseline' },
      { kind: 'layout_unrecorded', side: 'baseline' },
      { kind: 'power_invalid', side: 'baseline' },
    ]);
    // An unrecorded precision is never taken to match a recorded one.
    expect(scalingEfficiency(baseline.point, candidate.point)).toBeNull();
  });
});
