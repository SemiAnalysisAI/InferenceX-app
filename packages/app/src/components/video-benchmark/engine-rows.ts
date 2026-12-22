import { group as groupBy } from 'd3';
import { comparePrecisions } from '@/lib/benchmarks/default-precisions';
import { engineSort } from './engines';
import { hardwareSort } from './hardware';
import { isLossy } from './optimizations';
import { precisionOf } from './precision';
import type { VideoPoint } from './metrics';
import { medianSpeedup, over } from './comparison';
import { resultProjection, type ResultCell, type ResultsState } from './results';
import { channelKey, resultsPlotSeries } from './results-chart';

export interface EngineRow<T> {
  hardwareKey: string;
  /** A named run's row, kept apart from the official cells of its chip as on the chart. */
  overlay: boolean;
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
  /** The engine the chart draws for this chip, or for the named run on it. */
  drawn: string | null;
  /** Set where the drawn engine is not this row's faster one, or has no result here. */
  behind: 'slower' | 'missing' | null;
}

/**
 * Every chip, precision and GPU count once, with each serving engine's lossless cell side by
 * side. Precisions never share a row and lossy cells never enter, as on the chart; where an
 * engine measured two layouts of one GPU count, its faster one stands for it. A named run's
 * cells form rows of their own. `drawn` names the one engine the chart draws per chip, keyed
 * by `channelKey`.
 */
export function engineRows<
  T extends {
    overlay?: boolean;
    point: Pick<VideoPoint, 'hardwareKey' | 'participating' | 'p50' | 'results'>;
  },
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
  const channel = (cell: T) => channelKey(cell.point.hardwareKey, Boolean(cell.overlay));
  const groups = groupBy(compared, (cell) => `${channel(cell)}:${precisionOf(cell.point)}`);
  const rows = [...groups.values()].flatMap((group) => {
    const { hardwareKey } = group[0].point;
    const overlay = Boolean(group[0].overlay);
    const measured = new Set(group.map(engineOf));
    return [...groupBy(group, ({ point }) => point.participating!)].map(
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
        const onChart = drawn.get(channel(group[0])) ?? null;
        return {
          hardwareKey: hardwareKey!,
          overlay,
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
        Number(a.overlay) - Number(b.overlay) ||
        comparePrecisions(a.precision, b.precision) ||
        a.gpus - b.gpus,
    ),
  };
}

export interface EngineTableRow extends EngineRow<ResultCell> {
  /** The faster engine's cost per clip over the next one's; null with one engine or a cost unmodelled. */
  relativeCost: number | null;
}

/**
 * The Engines view, which /vgx and the API both read; null while no shown chip has two engines
 * at one GPU count. It sets every engine side by side whichever one the Engine control narrows
 * the chart to, and names the engine Best draws per chip. A named run that measured two engines
 * gets rows of its own. `projection` keeps hidden hardware, as /vgx projects it from `points`.
 */
export function enginesView(
  projection: ReturnType<typeof resultProjection>,
  state: ResultsState,
  points: VideoPoint[],
  namedPoints: VideoPoint[],
): { engines: string[]; rows: EngineTableRow[] } | null {
  if (projection.state.configs.length > 0) return null;
  const unfiltered =
    state.engine === null
      ? projection
      : resultProjection(points, { ...state, hidden: [], engine: null }, namedPoints);
  const cells = [...unfiltered.cells, ...unfiltered.overlayCells];
  const best = resultsPlotSeries(cells, null, { ...state, lossy: false });
  const table = engineRows(
    cells,
    new Map(
      best.flatMap(({ hardwareKey, overlay, engine }) =>
        engine ? [[channelKey(hardwareKey, overlay), engine]] : [],
      ),
    ),
  );
  const cost = (cell: ResultCell | undefined) => cell?.cost[state.costBasis]?.perVideo;
  const rows = table.rows
    .filter((row) => !state.hidden.includes(row.hardwareKey))
    .map((row) => {
      const [lead, next] = [...row.cells.values()];
      return {
        ...row,
        relativeCost: row.speedup === null ? null : over(cost(lead), cost(next)),
      };
    });
  // An engine only a hidden chip measured gets no column.
  const engines = table.engines.filter((engine) => rows.some((row) => row.measured.has(engine)));
  return rows.some((row) => row.speedup !== null) ? { engines, rows } : null;
}
