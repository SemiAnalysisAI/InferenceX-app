import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { WORKSTATION_GPU_MEMORY } from '@/lib/catalog/gpu-specs';
import { engineSort } from './engines';
import { hardwareLabel, hardwareSort } from './hardware';
import type { VideoPoint } from './metrics';
import { isLossy } from './optimizations';
import { memoryGbOf } from './peak-memory';
import { latestVideoCells, qualifies } from './points';
import { precisionOf } from './precision';
import { resultMetadata } from './results';

/**
 * Whether a model fits a card, as far as the published runs say. A card that ran it is `measured`,
 * or `split` when every layout it ran sharded the weights across GPUs (tensor parallel above 1).
 * A card that did not run it is a prediction from the lowest peak another card measured at the
 * same workload and precision, never a result, and `unknown` without such a peak or without the
 * card's memory.
 */
export type FitCell =
  | { state: 'measured'; point: VideoPoint; peakGb: number | null; share: number | null }
  | { state: 'split'; point: VideoPoint; peakGb: number | null; shards: number }
  | { state: 'wouldFit' | 'wouldNotFit'; needsGb: number; from: VideoPoint }
  | { state: 'unknown' };

export interface FitMatrix {
  cards: { label: string; memoryGb: number | null }[];
  /** One row per workload and precision; `point` is any of its runs, for its model and settings. */
  rows: { point: VideoPoint; cells: FitCell[] }[];
}

/** GPUs one copy of the weights is sharded across: the tensor-parallel degree, 1 when unrecorded. */
const shards = (point: VideoPoint) => point.server?.tp ?? 1;
const split = (point: VideoPoint) => shards(point) > 1;
const label = (point: VideoPoint) => hardwareLabel(point.hardwareKey ?? '');
const engine = (point: VideoPoint) => engineSort(point.results?.engine ?? null);

interface Run {
  point: VideoPoint;
  peakGb: number | null;
}
const recorded = (run: Run): run is Run & { peakGb: number } => run.peakGb !== null;
const lowest = (runs: (Run & { peakGb: number })[]) =>
  runs.toSorted((a, b) => a.peakGb - b.peakGb).at(0);

/** The newest lossless dashboard cells, grouped by workload and precision. */
function published(points: readonly VideoPoint[]): VideoPoint[][] {
  const lossless = points.filter((point) => qualifies(point) && !isLossy(point));
  return [
    ...Map.groupBy(lossless, (point) => `${precisionOf(point)}:${point.workloadKey}`).values(),
  ].map(latestVideoCells);
}

/**
 * The runs that say whether one card holds the model: those on the fewest GPUs, among the layouts
 * that keep the weights whole when the card has one. At most one per engine.
 */
function standing(cells: VideoPoint[]): VideoPoint[] {
  const whole = cells.filter((point) => !split(point));
  const pool = whole.length > 0 ? whole : cells;
  const fewest = Math.min(...pool.map((point) => point.participating ?? Infinity));
  return pool
    .filter((point) => (point.participating ?? Infinity) === fewest)
    .toSorted((a, b) => engine(a) - engine(b));
}

/** The runs whose engine-reported peak the matrix needs: one receipt read each. */
export const fitRuns = (points: readonly VideoPoint[]): VideoPoint[] =>
  published(points).flatMap((group) => [...Map.groupBy(group, label).values()].flatMap(standing));

/**
 * The matrix of every published workload and precision against every card with results, then the
 * workstation cards. `peaksMb` holds the engine-reported peak of each `fitRuns` point; a card's
 * cell shows the lowest one its standing runs recorded.
 */
export function fitMatrix(
  points: readonly VideoPoint[],
  peaksMb: ReadonlyMap<string, number | null>,
): FitMatrix {
  // The site's precision order reversed, so BF16, the page's reference, leads each model.
  const groups = published(points).toSorted(
    ([a], [b]) =>
      resultMetadata(a).model.localeCompare(resultMetadata(b).model) ||
      comparePrecisions(precisionOf(b), precisionOf(a)),
  );
  const keys = [...new Set(groups.flat().map((point) => point.hardwareKey ?? ''))];
  const cards = [
    ...new Set([
      ...keys.toSorted((a, b) => hardwareSort(a) - hardwareSort(b)).map(hardwareLabel),
      ...Object.keys(WORKSTATION_GPU_MEMORY),
    ]),
  ].map((name) => ({ label: name, memoryGb: memoryGbOf(name) }));
  const rows = groups.map((group) => {
    const ran = cards.map((card) => {
      const runs = standing(group.filter((point) => label(point) === card.label)).map(
        (point): Run => {
          const peakMb = peaksMb.get(point.id) ?? null;
          return { point, peakGb: peakMb === null ? null : peakMb / 1000 };
        },
      );
      return lowest(runs.filter(recorded)) ?? runs.at(0);
    });
    const reference = lowest(
      ran.flatMap((run) => (run && recorded(run) && !split(run.point) ? [run] : [])),
    );
    const cells = cards.map(({ memoryGb }, index): FitCell => {
      const run = ran[index];
      if (run && split(run.point)) return { state: 'split', ...run, shards: shards(run.point) };
      if (run)
        return {
          state: 'measured',
          ...run,
          share: run.peakGb !== null && memoryGb !== null ? run.peakGb / memoryGb : null,
        };
      if (!reference || memoryGb === null) return { state: 'unknown' };
      return {
        state: reference.peakGb > memoryGb ? 'wouldNotFit' : 'wouldFit',
        needsGb: reference.peakGb,
        from: reference.point,
      };
    });
    return { point: group[0], cells };
  });
  return { cards, rows };
}
