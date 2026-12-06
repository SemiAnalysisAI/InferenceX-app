import { clipsPerSecond, positive, wholeGpus, type VideoPoint } from './metrics';

/**
 * How far the total-time speedup may sit from the median's before the two are said to disagree.
 * Requests of one deployment differ by well under 1% in production; a few slow or failed requests
 * move the total-time ratio far more.
 */
const SPEEDUP_TOLERANCE = 0.05;

/** `a / b`; null unless both are measured and positive. */
export const over = (a: number | null | undefined, b: number | null | undefined) =>
  positive(a) && positive(b) ? a / b : null;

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

type ComparisonSide = 'baseline' | 'candidate';

/** A condition that limits how far the two cells can be read against each other. */
export type ComparisonLimit =
  | { kind: 'runs'; dates: string[]; daysApart: number | null }
  | { kind: 'precision_unrecorded' | 'layout_unrecorded' | 'power_invalid'; side: ComparisonSide };

export interface PointComparison {
  /** False when either workload is unknown or the two differ; every ratio is then null. */
  comparable: boolean;
  /**
   * The speedup from total wall time over valid clips, which a few slow requests move. Null
   * unless it sits further than `SPEEDUP_TOLERANCE` from the median's.
   */
  totalTimeSpeedup: number | null;
  gpuSecondsPerClip: Record<ComparisonSide, number | null>;
  scalingEfficiency: number | null;
  limits: ComparisonLimit[];
}

type Compared = Scaled & Pick<VideoPoint, 'p50' | 'runId' | 'observedAt' | 'server'>;

/** One auditable reading of a candidate cell against a baseline cell of the same workload. */
export function comparePoints(baseline: Compared, candidate: Compared): PointComparison {
  const sides = { baseline, candidate };
  const comparable =
    Boolean(baseline.workloadKey) && baseline.workloadKey === candidate.workloadKey;
  const median = comparable ? medianSpeedup(baseline, candidate) : null;
  const mean = comparable ? over(clipsPerSecond(candidate), clipsPerSecond(baseline)) : null;
  const limits: ComparisonLimit[] = [];
  if (baseline.runId !== candidate.runId) {
    const dates = [baseline, candidate].flatMap((p) => p.observedAt?.slice(0, 10) || []).toSorted();
    limits.push({
      kind: 'runs',
      dates,
      daysApart:
        dates.length === 2
          ? Math.round((Date.parse(dates[1]) - Date.parse(dates[0])) / 86_400_000)
          : null,
    });
  }
  for (const side of ['baseline', 'candidate'] as const) {
    const { results, server } = sides[side];
    if (results?.precision === undefined) limits.push({ kind: 'precision_unrecorded', side });
    if (typeof server?.tp !== 'number' || typeof server.ulysses !== 'number')
      limits.push({ kind: 'layout_unrecorded', side });
  }
  for (const side of ['baseline', 'candidate'] as const)
    if (sides[side].results?.powerValid !== true) limits.push({ kind: 'power_invalid', side });
  return {
    comparable,
    totalTimeSpeedup:
      median !== null && mean !== null && Math.abs(median / mean - 1) > SPEEDUP_TOLERANCE
        ? mean
        : null,
    gpuSecondsPerClip: {
      baseline: gpuSecondsPerClip(baseline),
      candidate: gpuSecondsPerClip(candidate),
    },
    scalingEfficiency: scalingEfficiency(baseline, candidate),
    limits,
  };
}
