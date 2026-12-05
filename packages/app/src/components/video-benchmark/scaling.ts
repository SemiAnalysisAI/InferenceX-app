import { gpuSecondsPerClip, medianSpeedup } from './comparison';
import type { VideoPoint } from './metrics';
import type { ResultCell } from './results';
import type { CostBasis } from './results-chart';

const positive = (n: number | null | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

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
      const work = gpuSecondsPerClip(baseline.point),
        scaled = gpuSecondsPerClip(cell.point);
      return {
        cell,
        ideal: cell.point.participating! / baseline.point.participating!,
        speedup: medianSpeedup(baseline.point, cell.point),
        // The cells already share one plotted line, so the ratio needs no identity check.
        efficiency: work === null || scaled === null ? null : work / scaled,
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
