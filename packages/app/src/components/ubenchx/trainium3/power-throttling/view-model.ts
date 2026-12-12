/**
 * What the power-throttling graph draws: the figure of the article. For one scope, the four
 * precisions under the default profile and under the clock-limited profile, side by side on one
 * x axis and one y axis. A run is a line, its utilization (MFU), with a band above it up to the
 * rate the chip allows, both as a percentage of the Tensor Engine peak at the reference clock
 * (2.4 GHz), so that the two profiles are on one scale. Pure, and every plotted value is a column
 * of the result the read-only API returns, so the page, its tests and the API cannot disagree.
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
  POWER_COLUMNS,
  POWER_LEVEL_SETTLED_FROM_S,
  POWER_PRECISIONS,
  powerRun,
  powerRunKey,
  type PowerClock,
  type PowerRun,
  type PowerScope,
} from './result';

/** The scopes the page offers, the article's first: 1 chip (all eight NeuronCores), then 1 NeuronCore. */
export const POWER_VIEW_SCOPES = [
  'eight-neuroncores',
  'one-neuroncore',
] as const satisfies readonly PowerScope[];

/** The plotted columns: both on the scale of the reference clock. */
export const POWER_PLOTTED = POWER_COLUMNS['reference-clock'];

/** The space between two panels, as a share of a panel's time span. */
const PANEL_GAP_SHARE = 0.07;
/**
 * The top of the y axis: room above 100% for the label of an unthrottled run. 1 NeuronCore alone
 * is never throttled, so all four of a panel's labels stack above one allowed rate of 99.2% and
 * need more of it.
 */
const Y_TOP_PCT: Record<PowerScope, number> = { 'eight-neuroncores': 104, 'one-neuroncore': 108 };

export interface PowerPanel {
  clock: PowerClock;
  /** Where the panel starts on the shared x axis: a sample is drawn at `offset + time_s`. */
  offset: number;
}

export interface PowerPoint {
  x: number;
  /** Utilization (MFU) against the peak at the reference clock. */
  y: number;
  /** The allowed rate on the same scale: the upper edge of the run's band. */
  bandTo: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface PowerSeries {
  /** The series key of the API's `timeline` chart: `<precision>_<scope>_<clock>`. */
  key: string;
  run: PowerRun;
  panel: PowerPanel;
  /**
   * The highest allowed rate over the rows flagged `in_average`, after the throttle has settled:
   * where the run's label sits, as in the published figure (plot_mfu.py:98).
   */
  labelY: number;
  /** How many rows the run's means cover. */
  samples: number;
  points: PowerPoint[];
}

export interface PowerFigure {
  scope: PowerScope;
  /** How long a panel is, in seconds: every run of the scope is drawn up to its probe. */
  span: number;
  panels: PowerPanel[];
  /** Panel by panel, and in each the four precisions. */
  series: PowerSeries[];
  xDomain: [number, number];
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

/** The figure for one scope: both profiles, the four precisions in each. */
export function powerFigure(timeline: Trainium3Chart, scope: PowerScope): PowerFigure {
  const runs = POWER_CLOCKS.flatMap((clock) =>
    POWER_PRECISIONS.map((precision) => powerRun(powerRunKey(precision, scope, clock))),
  );
  const spans = new Set(runs.map((run) => number(run.row, 'window_to_s')));
  if (spans.size !== 1)
    throw new Error(`Trainium3 power throttling: the ${scope} runs do not end at one time`);
  const [span] = spans;
  const gap = span * PANEL_GAP_SHARE;
  const panels = POWER_CLOCKS.map((clock, index) => ({ clock, offset: index * (span + gap) }));

  const series = runs.map((run) => {
    const entry = timeline.series.find((candidate) => candidate.key === run.key);
    if (!entry) throw new Error(`Trainium3 power throttling: no timeline for ${run.key}`);
    const panel = panels.find((candidate) => candidate.clock === run.clock)!;
    const rows = entry.rows.filter(powerSampleDrawn);
    const averaged = rows.filter((row) => row.in_average === true);
    return {
      key: run.key,
      run,
      panel,
      labelY: Math.max(...averaged.map((row) => number(row, POWER_PLOTTED.allowed))),
      samples: averaged.length,
      points: rows.map((row) => ({
        x: panel.offset + number(row, 'time_s'),
        y: number(row, POWER_PLOTTED.utilization),
        bandTo: number(row, POWER_PLOTTED.allowed),
        seriesKey: run.key,
        row,
      })),
    };
  });

  // The y axis starts below the lowest utilization once the throttle has settled, as upstream's
  // does (plot_mfu.py:76-77): the dip of the first two seconds runs out of the plot.
  const lowest = Math.min(
    ...series.flatMap((entry) =>
      entry.points
        .filter((point) => number(point.row, 'time_s') >= POWER_LEVEL_SETTLED_FROM_S)
        .map((point) => point.y),
    ),
  );
  const pad = span * 0.012;
  return {
    scope,
    span,
    panels,
    series,
    xDomain: [-pad, panels.at(-1)!.offset + span + pad],
    yDomain: [10 * Math.floor(lowest / 10) - 5, Y_TOP_PCT[scope]],
  };
}

/** The y ticks: every 10% from the first ten above the axis' start to 100%. */
export function powerYTicks(figure: PowerFigure): number[] {
  const ticks: number[] = [];
  for (let tick = 10 * Math.ceil(figure.yDomain[0] / 10); tick <= 100; tick += 10) ticks.push(tick);
  return ticks;
}

/** The x ticks: in every panel, one every `step` seconds from the start of its runs. */
export function powerXTicks(figure: PowerFigure, step: number): number[] {
  return figure.panels.flatMap((panel) =>
    Array.from(
      { length: Math.floor(figure.span / step) + 1 },
      (_, index) => panel.offset + index * step,
    ),
  );
}

/** The seconds into its run that an x value stands for: the label of an x tick. */
export function powerPanelTime(figure: PowerFigure, x: number): number {
  const panel = figure.panels.findLast((candidate) => x >= candidate.offset) ?? figure.panels[0];
  return x - panel.offset;
}

/** The CSV table: every sample of the sixteen runs, whatever the scope on the graph. */
export function powerCsvTable(timeline: Trainium3Chart): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  return trainium3ChartTable(timeline);
}
