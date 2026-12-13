/**
 * What the tensor core MMA graph draws for one Y-axis choice and one selection of MMA modes, AB
 * layouts and M sizes: one series per precision for every selected combination that was measured.
 * Pure, and every value is a column of the result module, so the page, its tests and the
 * read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

/** The one chart of the result: every measured configuration by N. */
export const MMA_CHART = 'n-sweep';

/** The Y-axis choices, in the order of the control; the first is the default. */
export const MMA_METRICS = [
  'throughput_flops_per_cycle',
  'flop_utilization_pct',
  'latency_cycles',
] as const;
export type MmaMetric = (typeof MMA_METRICS)[number];

/** The supported precisions (the `format` of a series), in the order of the figures and the legend. */
export const MMA_PRECISIONS = ['BF16', 'E4M3', 'S8', 'F4', 'MXF8', 'MXF4'] as const;
export type MmaPrecision = (typeof MMA_PRECISIONS)[number];

export const MMA_MODES = ['1SM', '2SM'] as const;
export type MmaMode = (typeof MMA_MODES)[number];

export const MMA_LAYOUTS = ['SS', 'TS'] as const;
export type MmaLayout = (typeof MMA_LAYOUTS)[number];

export const MMA_SIZES = ['64', '128', '256'] as const;
export type MmaSize = (typeof MMA_SIZES)[number];

export interface MmaSelection {
  modes: readonly MmaMode[];
  layouts: readonly MmaLayout[];
  /** The reader's M sizes; the graph draws those of them the selected modes were measured at. */
  sizes: readonly MmaSize[];
}

/** One tensor core alone, with A read from shared memory and from tensor memory. */
export const MMA_DEFAULT_SELECTION: MmaSelection = {
  modes: ['1SM'],
  layouts: ['SS', 'TS'],
  sizes: ['128'],
};

export interface MmaCombination {
  /** `<mode>-<layout>-<size>`, lower case. */
  key: string;
  mode: MmaMode;
  layout: MmaLayout;
  size: MmaSize;
}

export interface MmaPoint {
  /** The place of N among the measured N values: the figures space them evenly. */
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface MmaSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  precision: MmaPrecision;
  combination: MmaCombination;
  points: MmaPoint[];
}

const measured = (result: Trainium3Result, mode: MmaMode, layout: MmaLayout, size: MmaSize) =>
  trainium3Chart(result, MMA_CHART).series.some(
    ({ dimensions }) =>
      dimensions.mma_mode === mode && dimensions.ab_layout === layout && dimensions.m === size,
  );

/** The N values of the sweep, rising: the ticks of the x axis. */
export function mmaNValues(result: Trainium3Result): number[] {
  const values = trainium3Chart(result, MMA_CHART).series.flatMap((entry) =>
    entry.rows.map((row) => trainium3Number(row, 'n')!),
  );
  return [...new Set(values)].toSorted((a, b) => a - b);
}

/**
 * The M sizes the control offers: those at least one selected MMA mode was measured at. M = 64
 * exists for 1SM only and M = 256 for 2SM only, so one mode alone offers two of the three.
 */
export function mmaSizes(result: Trainium3Result, modes: readonly MmaMode[]): MmaSize[] {
  return MMA_SIZES.filter((size) =>
    modes.some((mode) => MMA_LAYOUTS.some((layout) => measured(result, mode, layout, size))),
  );
}

/**
 * The M sizes drawn: the reader's where the modes offer them, else the default size, which every
 * mode was measured at.
 */
export function mmaDrawnSizes(
  result: Trainium3Result,
  modes: readonly MmaMode[],
  preferred: readonly MmaSize[],
): MmaSize[] {
  const offered = mmaSizes(result, modes);
  const drawn = offered.filter((size) => preferred.includes(size));
  if (drawn.length > 0) return drawn;
  const fallback = offered.filter((size) => MMA_DEFAULT_SELECTION.sizes.includes(size));
  return fallback.length > 0 ? fallback : offered.slice(0, 1);
}

/**
 * The reader's M sizes after a change of the control. The control lists only the sizes the
 * selected modes offer, so `chosen` says nothing about the others: an earlier choice the modes do
 * not offer is kept, and is drawn again when its mode is selected.
 */
export function mmaPreferredSizes(
  result: Trainium3Result,
  modes: readonly MmaMode[],
  preferred: readonly MmaSize[],
  chosen: readonly MmaSize[],
): MmaSize[] {
  const offered = mmaSizes(result, modes);
  return MMA_SIZES.filter((size) =>
    offered.includes(size) ? chosen.includes(size) : preferred.includes(size),
  );
}

/**
 * The combinations drawn, in the order of the controls (MMA mode, AB layout, M size): every
 * selected combination that was measured. Never empty for a selection with a mode and a layout.
 */
export function mmaCombinations(
  result: Trainium3Result,
  selection: MmaSelection,
): MmaCombination[] {
  const sizes = mmaDrawnSizes(result, selection.modes, selection.sizes);
  return MMA_MODES.filter((mode) => selection.modes.includes(mode)).flatMap((mode) =>
    MMA_LAYOUTS.filter((layout) => selection.layouts.includes(layout)).flatMap((layout) =>
      sizes
        .filter((size) => measured(result, mode, layout, size))
        .map((size) => ({
          key: `${mode}-${layout}-${size}`.toLowerCase(),
          mode,
          layout,
          size,
        })),
    ),
  );
}

/**
 * The place of each drawn combination in the order of line styles, the first being the solid
 * line: 2SM before 1SM, the larger M before the smaller and TS before SS. It is the order of the
 * article's figures, which draw TS solid and SS dashed, and the larger M solid and the smaller
 * dashed.
 */
export function mmaStyleRanks(combinations: readonly MmaCombination[]): Map<string, number> {
  const ordered = combinations.toSorted(
    (a, b) =>
      MMA_MODES.indexOf(b.mode) - MMA_MODES.indexOf(a.mode) ||
      Number(b.size) - Number(a.size) ||
      MMA_LAYOUTS.indexOf(b.layout) - MMA_LAYOUTS.indexOf(a.layout),
  );
  return new Map(ordered.map(({ key }, index) => [key, index]));
}

/**
 * The hardware peaks of the drawn series, rising, each with the series it bounds: the dotted
 * lines of the throughput axis. Formats of one bit width share a peak.
 */
export function mmaPeaks(series: readonly MmaSeries[]): { value: number; series: string[] }[] {
  const peaks = new Map<number, string[]>();
  for (const entry of series) {
    const value = trainium3Number(entry.points[0].row, 'peak_flops_per_cycle')!;
    peaks.set(value, [...(peaks.get(value) ?? []), entry.key]);
  }
  return [...peaks]
    .map(([value, keys]) => ({ value, series: keys }))
    .toSorted((a, b) => a.value - b.value);
}

/** The selected MMA modes that have no row at any drawn M size, so none of their lines is drawn. */
export function mmaModesWithoutData(result: Trainium3Result, selection: MmaSelection): MmaMode[] {
  const drawn = new Set(mmaCombinations(result, selection).map(({ mode }) => mode));
  return MMA_MODES.filter((mode) => selection.modes.includes(mode) && !drawn.has(mode));
}

/** One series per precision for each drawn combination, combination by combination. */
export function mmaSeries(
  result: Trainium3Result,
  metric: MmaMetric,
  selection: MmaSelection,
): MmaSeries[] {
  const chart = trainium3Chart(result, MMA_CHART);
  const places = new Map(mmaNValues(result).map((n, index) => [n, index]));
  return mmaCombinations(result, selection).flatMap((combination) =>
    MMA_PRECISIONS.flatMap((precision) => {
      const entry = chart.series.find(
        ({ dimensions }) =>
          dimensions.format === precision &&
          dimensions.mma_mode === combination.mode &&
          dimensions.ab_layout === combination.layout &&
          dimensions.m === combination.size,
      );
      if (!entry) return [];
      const key = `${chart.id}/${entry.key}`;
      return [
        {
          key,
          precision,
          combination,
          points: entry.rows
            .map((row) => ({
              x: places.get(trainium3Number(row, 'n')!)!,
              y: trainium3Number(row, metric)!,
              seriesKey: key,
              row,
            }))
            .toSorted((a, b) => a.x - b.x),
        },
      ];
    }),
  );
}

/** The CSV table: every row of the drawn series, with the dimensions of each. */
export function mmaCsvTable(result: Trainium3Result, selection: MmaSelection) {
  const chart = trainium3Chart(result, MMA_CHART);
  const drawn = new Set(
    mmaSeries(result, 'throughput_flops_per_cycle', selection).map((entry) => entry.key),
  );
  return trainium3ChartTable({
    ...chart,
    series: chart.series.filter((entry) => drawn.has(`${chart.id}/${entry.key}`)),
  });
}
