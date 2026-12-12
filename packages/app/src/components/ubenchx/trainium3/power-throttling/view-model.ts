/**
 * What the power-throttling graph draws. For one scope, one profile and one y axis: the four
 * precisions, each as the line it achieved with a band above it up to what the chip allowed.
 * Pure, and every plotted value is a column of the result the read-only API returns, so the page,
 * its tests and the API cannot disagree.
 */
import {
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Cell,
  type Trainium3Chart,
  type Trainium3Row,
} from '../dataset';
import {
  POWER_CLOCKS,
  POWER_LEVEL_SETTLED_FROM_S,
  POWER_PRECISIONS,
  powerRun,
  powerRunKey,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';

/** The scopes the page offers, the article's first: 1 chip (all eight NeuronCores), then 1 NeuronCore. */
export const POWER_VIEW_SCOPES = [
  'eight-neuroncores',
  'one-neuroncore',
] as const satisfies readonly PowerScope[];

/** The profiles the page offers: the default one (2.4 GHz), then the clock-limited one (2.0 GHz). */
export const POWER_VIEW_PROFILES = POWER_CLOCKS;

/**
 * The y axes the page offers. `flop-utilization` is against the Tensor Engine peak at the
 * reference clock (2.4 GHz) under both profiles; `normalized-flop-utilization` is against the peak
 * at the clock the profile runs at.
 */
export const POWER_METRICS = [
  'throughput',
  'flop-utilization',
  'normalized-flop-utilization',
] as const;
export type PowerMetric = (typeof POWER_METRICS)[number];

/**
 * The two quantities of a precision: what it reached, which is its line, and what the chip's
 * throttle let it reach, which is the upper edge of the band above the line.
 */
export const POWER_LINES = ['achieved', 'allowed'] as const;
export type PowerLine = (typeof POWER_LINES)[number];

/** The columns of the API's `timeline` rows that each y axis plots. */
export const POWER_METRIC_COLUMNS = {
  throughput: { achieved: 'tflops', allowed: 'allowed_tflops' },
  'flop-utilization': { achieved: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
  'normalized-flop-utilization': { achieved: 'utilization_pct', allowed: 'allowed_pct' },
} as const satisfies Record<PowerMetric, Record<PowerLine, string>>;

/** Whether a y axis is a percentage of a peak; the other one is TFLOP/s. */
export const powerMetricIsPercent = (metric: PowerMetric) => metric !== 'throughput';

/** The top of a percentage axis: a little room above 100%. */
const PERCENT_TOP = 102;
/** The room above the highest allowed throughput, as a share of it. */
const THROUGHPUT_HEADROOM = 0.05;

export interface PowerPoint {
  x: number;
  /** What the run achieved. */
  y: number;
  /** What the chip allowed: the upper edge of the run's band. */
  bandTo: number;
  seriesKey: string;
  row: Trainium3Row;
}

/**
 * The key of a precision's series on the graph. It is the same under both profiles, so a precision
 * keeps its legend entry, its colour and its hidden state when the profile changes, and the chart
 * can move its line from one profile's values to the other's.
 */
export const powerSeriesKey = (precision: PowerPrecision, scope: PowerScope) =>
  `${precision}_${scope}`;

export interface PowerSeries {
  /** `powerSeriesKey` of the precision and the scope. */
  key: string;
  /** The run drawn; `run.key` is its series key in the API's `timeline` chart. */
  run: PowerRun;
  /** The plotted columns of the run's rows: the line and the band's upper edge. */
  columns: Record<PowerLine, string>;
  /** The means of the two plotted columns over the rows flagged `in_average`. */
  mean: Record<PowerLine, number>;
  /** How many rows those means cover. */
  samples: number;
  points: PowerPoint[];
}

export interface PowerFigure {
  scope: PowerScope;
  clock: PowerClock;
  metric: PowerMetric;
  /** How long the runs are drawn, in seconds: every run of the scope is drawn up to its probe. */
  span: number;
  /** The four precisions. */
  series: PowerSeries[];
  xDomain: [number, number];
  /** The same under both profiles, so that switching the profile does not move the axis. */
  yDomain: [number, number];
}

const number = (row: Trainium3Row, column: string): number => {
  const value = trainium3Number(row, column);
  if (value === null) throw new Error(`Trainium3 power throttling: a row has no ${column}`);
  return value;
};

/**
 * Whether a sample is on the graph. A run is drawn up to its profiler probe, as the published
 * figure does: from the probe on, the probed NeuronCore pauses and its throttle level goes stale.
 * The first sample of a one-NeuronCore run is left out as well: the kernel started inside that
 * sampling interval, so it is partly idle time. Upstream leaves out the first sweep of a 1 chip
 * run for the same reason. Both kinds of sample stay in the API and the CSV, with their flags.
 */
export function powerSampleDrawn(row: Trainium3Row): boolean {
  return row.probe_active !== true && row.partial_interval !== true;
}

const timelineRows = (timeline: Trainium3Chart, run: PowerRun): Trainium3Row[] => {
  const entry = timeline.series.find((candidate) => candidate.key === run.key);
  if (!entry) throw new Error(`Trainium3 power throttling: no timeline for ${run.key}`);
  return entry.rows.filter(powerSampleDrawn);
};

/** The y range of one scope and y axis, over the runs of both profiles. */
function powerYDomain(
  timeline: Trainium3Chart,
  scope: PowerScope,
  metric: PowerMetric,
): [number, number] {
  const columns = POWER_METRIC_COLUMNS[metric];
  const rows = POWER_CLOCKS.flatMap((clock) =>
    POWER_PRECISIONS.flatMap((precision) =>
      timelineRows(timeline, powerRun(powerRunKey(precision, scope, clock))),
    ),
  );
  if (!powerMetricIsPercent(metric)) {
    const highest = Math.max(...rows.map((row) => number(row, columns.allowed)));
    return [0, highest * (1 + THROUGHPUT_HEADROOM)];
  }
  // A percentage axis starts below the lowest utilization once the throttle has settled, as
  // upstream's does (plot_mfu.py:76-77): the dip of the first two seconds runs out of the plot.
  const lowest = Math.min(
    ...rows
      .filter((row) => number(row, 'time_s') >= POWER_LEVEL_SETTLED_FROM_S)
      .map((row) => number(row, columns.achieved)),
  );
  return [10 * Math.floor(lowest / 10) - 5, PERCENT_TOP];
}

/** The figure for one scope, profile and y axis: the four precisions, each a line with its band. */
export function powerFigure(
  timeline: Trainium3Chart,
  scope: PowerScope,
  clock: PowerClock,
  metric: PowerMetric,
): PowerFigure {
  const runs = POWER_PRECISIONS.map((precision) => powerRun(powerRunKey(precision, scope, clock)));
  const spans = new Set(runs.map((run) => number(run.row, 'window_to_s')));
  if (spans.size !== 1)
    throw new Error(`Trainium3 power throttling: the ${scope} runs do not end at one time`);
  const [span] = spans;
  const columns = POWER_METRIC_COLUMNS[metric];

  const series = runs.map((run) => {
    const rows = timelineRows(timeline, run);
    const averaged = rows.filter((row) => row.in_average === true);
    const mean = (column: string) =>
      averaged.reduce((sum, row) => sum + number(row, column), 0) / averaged.length;
    const key = powerSeriesKey(run.precision, run.scope);
    return {
      key,
      run,
      columns,
      mean: { achieved: mean(columns.achieved), allowed: mean(columns.allowed) },
      samples: averaged.length,
      points: rows.map((row) => ({
        x: number(row, 'time_s'),
        y: number(row, columns.achieved),
        bandTo: number(row, columns.allowed),
        seriesKey: key,
        row,
      })),
    };
  });

  const pad = span * 0.012;
  return {
    scope,
    clock,
    metric,
    span,
    series,
    xDomain: [-pad, span + pad],
    yDomain: powerYDomain(timeline, scope, metric),
  };
}

/**
 * The y ticks of a percentage axis: every 10% up to 100%, or every 5% where the axis covers 20%
 * or less. A throughput axis leaves its ticks to the chart.
 */
export function powerYTicks(figure: PowerFigure): number[] | undefined {
  if (!powerMetricIsPercent(figure.metric)) return undefined;
  const step = 100 - figure.yDomain[0] <= 20 ? 5 : 10;
  const ticks: number[] = [];
  for (let tick = step * Math.ceil(figure.yDomain[0] / step); tick <= 100; tick += step)
    ticks.push(tick);
  return ticks;
}

/** The x ticks: one every `step` seconds from the start of the runs. */
export function powerXTicks(figure: PowerFigure, step: number): number[] {
  return Array.from({ length: Math.floor(figure.span / step) + 1 }, (_, index) => index * step);
}

/** The CSV table: every sample of the sixteen runs, whatever is on the graph. */
export function powerCsvTable(timeline: Trainium3Chart): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  return trainium3ChartTable(timeline);
}
