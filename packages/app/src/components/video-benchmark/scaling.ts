import type { VideoPoint } from './metrics';
import type { ResultCell } from './results';
import type { CostBasis } from './results-chart';

const positive = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

// The next three move to comparison.ts, which defines them for every comparison on the page.
/** GPU-seconds one valid clip took, on the measurement wall clock the modelled cost uses. */
export function gpuSecondsPerClip(
  p: Pick<VideoPoint, 'valid' | 'wallSeconds' | 'participating'>,
): number | null {
  return positive(p.valid) &&
    positive(p.wallSeconds) &&
    positive(p.participating) &&
    Number.isInteger(p.participating)
    ? (p.wallSeconds * p.participating) / p.valid
    : null;
}

/** How many times sooner the candidate's median clip arrives. */
export function medianSpeedup(baseline: VideoPoint, candidate: VideoPoint): number | null {
  return positive(baseline.p50) && positive(candidate.p50) ? baseline.p50 / candidate.p50 : null;
}

/** The share of ideal linear scaling kept: the baseline's GPU-seconds per clip over the candidate's. */
export function scalingEfficiency(baseline: VideoPoint, candidate: VideoPoint): number | null {
  const from = gpuSecondsPerClip(baseline),
    to = gpuSecondsPerClip(candidate);
  return from === null || to === null ? null : from / to;
}

type ScalingCell = Pick<ResultCell, 'point' | 'cost'>;

export interface ScalingStep<T> {
  cell: T;
  /** Its GPU count over the baseline's: the speedup linear scaling would give. */
  ideal: number;
  speedup: number | null;
  efficiency: number | null;
  /** Its cost per clip over the baseline's; null when either cost could not be modelled. */
  relativeCost: number | null;
}

export interface ScalingLine<T> {
  /** The fewest GPUs the line measured, which is not 1 where the model does not fit one board. */
  baseline: T;
  steps: ScalingStep<T>[];
}

/**
 * One plotted line (a hardware's cells of one engine, precision and workload) as strong
 * scaling of a single request: every larger GPU count against the smallest measured one,
 * its faster layout when two share that count. Null unless two GPU counts were measured.
 */
export function scalingLine<T extends ScalingCell>(
  cells: readonly T[],
  basis: CostBasis,
): ScalingLine<T> | null {
  const [baseline, ...rest] = cells
    .filter(({ point }) => positive(point.participating))
    .toSorted(
      (a, b) =>
        a.point.participating! - b.point.participating! ||
        (a.point.p50 ?? Infinity) - (b.point.p50 ?? Infinity),
    );
  const larger = rest.filter((cell) => cell.point.participating! > baseline.point.participating!);
  if (larger.length === 0) return null;
  const cost = (cell: T) => cell.cost[basis]?.perVideo ?? null;
  return {
    baseline,
    steps: larger.map((cell) => {
      const from = cost(baseline),
        to = cost(cell);
      return {
        cell,
        ideal: cell.point.participating! / baseline.point.participating!,
        speedup: medianSpeedup(baseline.point, cell.point),
        efficiency: scalingEfficiency(baseline.point, cell.point),
        relativeCost: positive(from) && positive(to) ? to / from : null,
      };
    }),
  };
}

/**
 * How many times the GPU count exceeds the recorded tensor-parallel × Ulysses split: 1 when
 * the record accounts for every board, 2 where a 2-GPU cell reads TP1 × Ulysses 1 because the
 * rest of its layout (a guidance pass per board, for one) is not recorded. Null when the
 * split itself was not recorded.
 */
export function unrecordedParallelism(
  p: Pick<VideoPoint, 'participating' | 'server'>,
): number | null {
  const tp = p.server?.tp,
    ulysses = p.server?.ulysses;
  return positive(p.participating) && positive(tp) && positive(ulysses)
    ? p.participating / (tp * ulysses)
    : null;
}
