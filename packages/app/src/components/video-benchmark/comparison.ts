import { compareLower, type Comparison } from './format';
import { clipsPerSecond, wholeGpus, type VideoPoint } from './metrics';
import type { ResultCell } from './results';
import type { ResultsEvidence } from './results-evidence';

const positive = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * How far the total-time speedup may sit from the median's before the two are said to disagree.
 * Requests of one deployment differ by well under 1% in production; a few slow or failed requests
 * move the total-time ratio far more.
 */
const SPEEDUP_TOLERANCE = 0.05;

/** Baseline over candidate; null unless both are measured and positive. */
const over = (baseline: number | null | undefined, candidate: number | null | undefined) =>
  positive(baseline) && positive(candidate) ? baseline / candidate : null;

/**
 * GPU-seconds one valid clip took: measurement wall time × the GPUs that served, over valid clips.
 * Wall-based, the basis of the cell's cost, so a failed request's time is charged to the valid clips.
 */
export function gpuSecondsPerClip(
  p: Pick<VideoPoint, 'valid' | 'wallSeconds' | 'participating'>,
): number | null {
  return positive(p.valid) && positive(p.wallSeconds) && wholeGpus(p.participating)
    ? (p.wallSeconds * p.participating) / p.valid
    : null;
}

/** How many times shorter the candidate's median request is than the baseline's. */
export const medianSpeedup = (
  baseline: Pick<VideoPoint, 'p50'>,
  candidate: Pick<VideoPoint, 'p50'>,
): number | null => over(baseline.p50, candidate.p50);

type Scaled = Pick<
  VideoPoint,
  | 'workloadKey'
  | 'hardwareKey'
  | 'results'
  | 'concurrency'
  | 'participating'
  | 'valid'
  | 'wallSeconds'
>;

/** Everything but the GPU count; null while any part is unrecorded, so an unknown never matches. */
function scalingIdentity(p: Scaled): string | null {
  const { engine, precision, optimizations } = p.results ?? {};
  return p.workloadKey && p.hardwareKey && engine && precision && optimizations && p.concurrency
    ? JSON.stringify([
        p.workloadKey,
        p.hardwareKey,
        engine,
        precision,
        optimizations,
        p.concurrency,
      ])
    : null;
}

/**
 * Baseline GPU-seconds per clip over the candidate's: 1 is linear scaling. Null unless the two
 * differ in GPU count alone, on one workload, hardware, engine, precision, optimizations and
 * concurrency.
 */
export function scalingEfficiency(baseline: Scaled, candidate: Scaled): number | null {
  const identity = scalingIdentity(baseline);
  return identity !== null &&
    identity === scalingIdentity(candidate) &&
    baseline.participating !== candidate.participating
    ? over(gpuSecondsPerClip(baseline), gpuSecondsPerClip(candidate))
    : null;
}

export type ComparisonSide = 'baseline' | 'candidate';

/** A side's request counts as recorded; null where the cell does not say. */
export interface ComparisonPopulation {
  scheduled: number | null;
  attempted: number | null;
  completed: number | null;
  valid: number | null;
  failed: number | null;
  notStarted: number | null;
  failures: ResultsEvidence['failures'];
}

/** A condition that limits how far the two cells can be read against each other. */
export type ComparisonLimit =
  | { kind: 'incomplete'; side: ComparisonSide; valid: number | null; scheduled: number | null }
  | {
      kind: 'runs';
      baseline: { runId: string; date: string | null };
      candidate: { runId: string; date: string | null };
      daysApart: number | null;
    }
  | { kind: 'precision_unrecorded'; side: ComparisonSide }
  | { kind: 'layout_unrecorded'; side: ComparisonSide }
  | { kind: 'median_mean_disagree'; medianSpeedup: number; meanSpeedup: number }
  | { kind: 'power_invalid'; side: ComparisonSide };

export interface PointComparison {
  /** False when either workload is unknown or the two differ; every ratio is then null. */
  comparable: boolean;
  medianSpeedup: number | null;
  /** The same ratio from total wall time over valid clips, which a few slow requests move. */
  meanSpeedup: number | null;
  gpuSecondsPerClip: Record<ComparisonSide, number | null>;
  scalingEfficiency: number | null;
  /** The candidate's modelled cost on the participating GPUs against the baseline's. */
  costPerClip: Comparison | null;
  costPerVideoSecond: Comparison | null;
  population: Record<ComparisonSide, ComparisonPopulation>;
  limits: ComparisonLimit[];
}

/** A result cell, or the two parts of one this reads: its point and, where modelled, its cost. */
export type ComparedCell = Pick<ResultCell, 'point'> & Partial<Pick<ResultCell, 'cost'>>;

export const cellPopulation = ({ point }: Pick<ResultCell, 'point'>): ComparisonPopulation => ({
  scheduled: point.scheduled,
  attempted: point.results ? point.results.attempted : null,
  completed: point.completed,
  valid: point.valid,
  failed: point.failed,
  notStarted: point.results ? point.results.notStarted : null,
  failures: point.results ? point.results.failures : null,
});

const dateOf = (point: VideoPoint) => point.observedAt?.slice(0, 10) || null;

/** One auditable reading of a candidate cell against a baseline cell of the same workload. */
export function comparePoints(baseline: ComparedCell, candidate: ComparedCell): PointComparison {
  const sides = { baseline, candidate };
  const comparable =
    Boolean(baseline.point.workloadKey) &&
    baseline.point.workloadKey === candidate.point.workloadKey;
  const median = comparable ? medianSpeedup(baseline.point, candidate.point) : null;
  const mean = comparable
    ? over(clipsPerSecond(candidate.point), clipsPerSecond(baseline.point))
    : null;
  const cost = (key: 'perVideo' | 'perVideoSecond') =>
    comparable
      ? compareLower(candidate.cost?.participating?.[key], baseline.cost?.participating?.[key])
      : null;
  const limits: ComparisonLimit[] = [];
  for (const side of ['baseline', 'candidate'] as const) {
    const { valid, scheduled } = sides[side].point;
    if (valid === null || scheduled === null || valid < scheduled)
      limits.push({ kind: 'incomplete', side, valid, scheduled });
  }
  if (baseline.point.runId !== candidate.point.runId) {
    const from = dateOf(baseline.point),
      to = dateOf(candidate.point);
    limits.push({
      kind: 'runs',
      baseline: { runId: baseline.point.runId, date: from },
      candidate: { runId: candidate.point.runId, date: to },
      daysApart:
        from === null || to === null
          ? null
          : Math.round(Math.abs(Date.parse(to) - Date.parse(from)) / 86_400_000),
    });
  }
  for (const side of ['baseline', 'candidate'] as const) {
    const { results, server } = sides[side].point;
    if (results?.precision === undefined) limits.push({ kind: 'precision_unrecorded', side });
    if (typeof server?.tp !== 'number' || typeof server.ulysses !== 'number')
      limits.push({ kind: 'layout_unrecorded', side });
  }
  if (median !== null && mean !== null && Math.abs(median / mean - 1) > SPEEDUP_TOLERANCE)
    limits.push({ kind: 'median_mean_disagree', medianSpeedup: median, meanSpeedup: mean });
  for (const side of ['baseline', 'candidate'] as const)
    if (sides[side].point.results?.powerValid !== true)
      limits.push({ kind: 'power_invalid', side });
  return {
    comparable,
    medianSpeedup: median,
    meanSpeedup: mean,
    gpuSecondsPerClip: {
      baseline: gpuSecondsPerClip(baseline.point),
      candidate: gpuSecondsPerClip(candidate.point),
    },
    scalingEfficiency: scalingEfficiency(baseline.point, candidate.point),
    costPerClip: cost('perVideo'),
    costPerVideoSecond: cost('perVideoSecond'),
    population: { baseline: cellPopulation(baseline), candidate: cellPopulation(candidate) },
    limits,
  };
}
