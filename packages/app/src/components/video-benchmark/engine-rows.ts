import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { engineSort } from './engines';
import { hardwareSort } from './hardware';
import { isLossy } from './optimizations';
import { precisionOf } from './precision';
import type { VideoPoint } from './metrics';
import { medianSpeedup } from './comparison';

export interface EngineRow<T> {
  hardwareKey: string;
  precision: string;
  gpus: number;
  /** Each engine's cell at this GPU count, lowest median first; an engine without one has no entry. */
  cells: ReadonlyMap<string, T>;
  /** Engines with a result on this chip and precision at any GPU count. */
  measured: ReadonlySet<string>;
  /** How many times sooner the lowest median arrives than the next engine's; null with one engine. */
  speedup: number | null;
  /** The engine with the lowest median; null with one engine or when two share it. */
  faster: string | null;
  /** The engine the chart draws for this chip. */
  drawn: string | null;
  /** Set where the drawn engine is not this row's faster one, or has no result here. */
  behind: 'slower' | 'missing' | null;
}

/**
 * Every chip, precision and GPU count once, with each serving engine's lossless cell side by
 * side. Precisions never share a row and lossy cells never enter, as on the chart; where an
 * engine measured two layouts of one GPU count, its faster one stands for it. `drawn` names
 * the one engine the chart draws per chip.
 */
export function engineRows<
  T extends { point: Pick<VideoPoint, 'hardwareKey' | 'participating' | 'p50' | 'results'> },
>(
  cells: readonly T[],
  drawn: ReadonlyMap<string, string>,
): { engines: string[]; rows: EngineRow<T>[] } {
  const engineOf = (cell: T) => cell.point.results!.engine!;
  const compared = cells.filter(
    ({ point }) =>
      point.hardwareKey !== null &&
      point.participating !== null &&
      point.p50 !== null &&
      Boolean(point.results?.engine) &&
      !isLossy(point),
  );
  const groups = Map.groupBy(compared, ({ point }) => `${point.hardwareKey}:${precisionOf(point)}`);
  const rows = [...groups.values()].flatMap((group) => {
    const { hardwareKey } = group[0].point;
    const measured = new Set(group.map(engineOf));
    return [...Map.groupBy(group, ({ point }) => point.participating!)].map(
      ([gpus, sameCount]): EngineRow<T> => {
        const byEngine = new Map<string, T>();
        for (const cell of sameCount.toSorted(
          (a, b) =>
            a.point.p50! - b.point.p50! || engineSort(engineOf(a)) - engineSort(engineOf(b)),
        ))
          if (!byEngine.has(engineOf(cell))) byEngine.set(engineOf(cell), cell);
        const [lead, next] = [...byEngine.values()];
        const speedup = next ? medianSpeedup(next.point, lead.point) : null;
        const faster = speedup !== null && speedup > 1 ? engineOf(lead) : null;
        const onChart = drawn.get(hardwareKey!) ?? null;
        return {
          hardwareKey: hardwareKey!,
          precision: precisionOf(group[0].point),
          gpus,
          cells: byEngine,
          measured,
          speedup,
          faster,
          drawn: onChart,
          behind:
            onChart === null
              ? null
              : byEngine.has(onChart)
                ? faster !== null && faster !== onChart
                  ? 'slower'
                  : null
                : 'missing',
        };
      },
    );
  });
  return {
    engines: [...new Set(compared.map(engineOf))].toSorted((a, b) => engineSort(a) - engineSort(b)),
    rows: rows.toSorted(
      (a, b) =>
        hardwareSort(a.hardwareKey) - hardwareSort(b.hardwareKey) ||
        comparePrecisions(a.precision, b.precision) ||
        a.gpus - b.gpus,
    ),
  };
}
