import { REFERENCE_PRECISION } from './precision';
import type { ResultsChartPoint, ResultsChartSeries } from './results-chart';

/** Display order. */
export const QUICK_ANSWER_KINDS = ['fastest', 'cheapest', 'energy'] as const;
export type QuickAnswerKind = (typeof QUICK_ANSWER_KINDS)[number];

export interface QuickAnswer {
  /** Every question this configuration answers. */
  kinds: QuickAnswerKind[];
  series: ResultsChartSeries;
  point: ResultsChartPoint;
  /** Median seconds per clip. */
  seconds: number;
  /** Dollars per clip on the GPUs that served it, at the selected cost tier. */
  perVideo: number | null;
  /** Measured GPU-board energy per valid clip. */
  wattHours: number | null;
}

const positive = (value: number | null | undefined): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * The plotted configurations with the lowest median time, cost and energy per clip, at most one
 * entry each, and one entry for a configuration that wins more than once. Only official lossless
 * lines rank, within one precision: BF16 when it is plotted, else the first plotted line's. A
 * question no configuration has a value for has no entry. A tie keeps the configuration the
 * chart lists first.
 */
export function quickAnswers(series: readonly ResultsChartSeries[]): QuickAnswer[] {
  const ranked = series.filter((item) => !item.overlay && !item.lossy && !item.twin);
  const precision = ranked.some((item) => item.precision === REFERENCE_PRECISION)
    ? REFERENCE_PRECISION
    : ranked[0]?.precision;
  const candidates = ranked
    .filter((item) => item.precision === precision)
    .flatMap((item) =>
      item.points.flatMap((point): QuickAnswer[] => {
        const seconds = positive(point.cell.point.p50);
        const joules = positive(point.cell.joulesPerClip);
        return seconds === null
          ? []
          : [
              {
                kinds: [],
                series: item,
                point,
                seconds,
                perVideo: positive(point.cell.cost.participating?.perVideo),
                wattHours: joules === null ? null : joules / 3600,
              },
            ];
      }),
    );
  const value: Record<QuickAnswerKind, (answer: QuickAnswer) => number | null> = {
    fastest: (answer) => answer.seconds,
    cheapest: (answer) => answer.perVideo,
    energy: (answer) => answer.wattHours,
  };
  for (const kind of QUICK_ANSWER_KINDS) {
    let best: QuickAnswer | null = null;
    for (const candidate of candidates) {
      const own = value[kind](candidate);
      if (own !== null && (best === null || own < value[kind](best)!)) best = candidate;
    }
    best?.kinds.push(kind);
  }
  return candidates
    .filter((candidate) => candidate.kinds.length > 0)
    .toSorted(
      (a, b) => QUICK_ANSWER_KINDS.indexOf(a.kinds[0]) - QUICK_ANSWER_KINDS.indexOf(b.kinds[0]),
    );
}
