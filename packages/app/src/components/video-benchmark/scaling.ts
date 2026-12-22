import { group as groupBy } from 'd3';
import { gpuSecondsPerClip, medianSpeedup, over } from './comparison';
import { positive, type VideoPoint } from './metrics';
import type { ResultCell, ResultsState } from './results';
import { resultsPlotSeries, type CostBasis, type ResultsChartSeries } from './results-chart';

interface ScalingCell {
  point: Pick<VideoPoint, 'participating' | 'p50' | 'valid' | 'wallSeconds'>;
  cost: ResultCell['cost'];
}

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
 * scaling of a single request: every larger GPU count against the smallest measured one.
 * Where two layouts share a GPU count, the faster one stands for it. Null unless two GPU
 * counts were measured.
 */
export function scalingLine<T extends ScalingCell>(
  cells: readonly T[],
  basis: CostBasis,
): ScalingLine<T> | null {
  const byCount = groupBy(
    cells
      .filter(({ point }) => positive(point.participating))
      .toSorted(
        (a, b) =>
          a.point.participating! - b.point.participating! ||
          (a.point.p50 ?? Infinity) - (b.point.p50 ?? Infinity),
      ),
    ({ point }) => point.participating,
  );
  const [baseline, ...larger] = [...byCount.values()].map(([fastest]) => fastest);
  if (larger.length === 0) return null;
  const cost = (cell: T) => cell.cost[basis]?.perVideo ?? null;
  return {
    baseline,
    steps: larger.map((cell) => ({
      cell,
      ideal: cell.point.participating! / baseline.point.participating!,
      speedup: medianSpeedup(baseline.point, cell.point),
      // The cells already share one plotted line, so the ratio needs no identity check.
      efficiency: over(gpuSecondsPerClip(baseline.point), gpuSecondsPerClip(cell.point)),
      relativeCost: over(cost(cell), cost(baseline)),
    })),
  };
}

/**
 * The Scaling view, which /vgx and the API both read: every line the chart draws for a shown chip
 * that measured two GPU counts, with all of its GPU counts, which Optimal Only thins on the chart.
 * `projection` keeps hidden hardware, as /vgx projects it. Chip Config lines are runs of one
 * deployment over time, so they have no GPU counts to compare.
 */
export function scalingView(
  projection: {
    state: Pick<ResultsState, 'configs'>;
    cells: readonly ResultCell[];
    overlayCells: readonly ResultCell[];
  },
  state: ResultsState,
): { series: ResultsChartSeries; line: ScalingLine<ResultCell> }[] {
  if (projection.state.configs.length > 0) return [];
  const cells = [...projection.cells, ...projection.overlayCells];
  return resultsPlotSeries(cells, null, { ...state, optimal: false }).flatMap((series) => {
    const line = scalingLine(
      series.points.map(({ cell }) => cell),
      state.costBasis,
    );
    return line && !state.hidden.includes(series.hardwareKey) ? [{ series, line }] : [];
  });
}
