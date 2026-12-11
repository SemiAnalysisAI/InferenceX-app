/**
 * What the power-throttling graph draws for one Y-axis and one clock: the 1 chip and 1 NeuronCore
 * runs of the four precisions on one graph, the value each legend entry carries, the reference
 * lines and the table behind the CSV export. Pure, and every plotted value is a column of the
 * result the read-only API returns, so the page, its tests and the API cannot disagree.
 */
import {
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Cell,
  type Trainium3Chart,
  type Trainium3Row,
} from '../dataset';
import {
  POWER_PRECISIONS,
  powerRun,
  powerRunKey,
  type PowerClock,
  type PowerPrecision,
  type PowerRun,
  type PowerScope,
} from './result';

/** The Y-axis choices; each is a column of every row of the API's `timeline` chart. */
export const POWER_METRICS = ['utilization_pct', 'allowed_pct', 'tflops_per_neuroncore'] as const;
export type PowerMetric = (typeof POWER_METRICS)[number];

/** Legend order within a precision: 1 chip (all eight NeuronCores), then 1 NeuronCore alone. */
const DRAWN_SCOPES: readonly PowerScope[] = ['eight-neuroncores', 'one-neuroncore'];

export interface PowerPoint {
  x: number;
  y: number;
  seriesKey: string;
  row: Trainium3Row;
}

export interface PowerSeries {
  /** The series key of the API's `timeline` chart: `<precision>_<scope>_<clock>`. */
  key: string;
  run: PowerRun;
  /**
   * The mean of the plotted column over the rows flagged `in_average`, after the throttle has
   * settled: 90 s to the probe for 1 chip, 3 s to the probe for 1 NeuronCore.
   */
  mean: number;
  /** How many rows that mean covers. */
  samples: number;
  points: PowerPoint[];
}

export interface PowerReference {
  key: string;
  value: number;
  axis?: 'x';
  /**
   * `full`: the 100% line of a percentage axis. `peak`: a precision's model peak in TFLOP/s per
   * NeuronCore. `window`: where the 1 chip legend means start.
   */
  kind: 'full' | 'peak' | 'window';
  /** The precisions whose peak the line is; `peak` only. */
  precisions?: PowerPrecision[];
  /** The series the line belongs to; absent when it applies to every series. */
  series?: string[];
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

/** The eight runs at one clock: per precision, 1 chip and then 1 NeuronCore. */
export function powerSeries(
  timeline: Trainium3Chart,
  metric: PowerMetric,
  clock: PowerClock,
): PowerSeries[] {
  return POWER_PRECISIONS.flatMap((precision) =>
    DRAWN_SCOPES.map((scope) => {
      const key = powerRunKey(precision, scope, clock);
      const entry = timeline.series.find((candidate) => candidate.key === key);
      if (!entry) throw new Error(`Trainium3 power throttling: no timeline for ${key}`);
      const rows = entry.rows.filter(powerSampleDrawn);
      const averaged = rows.filter((row) => row.in_average === true);
      return {
        key,
        run: powerRun(key),
        mean: averaged.reduce((sum, row) => sum + number(row, metric), 0) / averaged.length,
        samples: averaged.length,
        points: rows.map((row) => ({
          x: number(row, 'time_s'),
          y: number(row, metric),
          seriesKey: key,
          row,
        })),
      };
    }),
  );
}

/** A NeuronCore's model peak at the run's clock: 2 K M FLOPs in every Tensor Engine cycle. */
export function powerPeakPerNeuronCore(run: PowerRun): number {
  return number(run.row, 'peak_tflops') / number(run.row, 'neuroncores');
}

/**
 * The dotted lines. A percentage axis has its 100%. The throughput axis has each precision's
 * model peak, one line for the precisions that share it, shown while one of their series is. The
 * vertical line marks where the 1 chip legend means start.
 */
export function powerReferences(
  series: readonly PowerSeries[],
  metric: PowerMetric,
): PowerReference[] {
  const lines: PowerReference[] = [];
  if (metric === 'tflops_per_neuroncore') {
    const peaks = new Map<number, PowerReference & { precisions: PowerPrecision[] }>();
    for (const entry of series) {
      const value = powerPeakPerNeuronCore(entry.run);
      const line = peaks.get(value) ?? {
        key: `peak-${entry.run.precision}`,
        value,
        kind: 'peak' as const,
        precisions: [],
        series: [],
      };
      if (!line.precisions.includes(entry.run.precision)) line.precisions.push(entry.run.precision);
      line.series!.push(entry.key);
      peaks.set(value, line);
    }
    lines.push(...peaks.values());
  } else {
    lines.push({ key: 'full', value: 100, kind: 'full' });
  }
  const chip = series.filter((entry) => entry.run.scope === 'eight-neuroncores');
  const starts = new Set(chip.map((entry) => number(entry.run.row, 'window_from_s')));
  if (starts.size !== 1)
    throw new Error('Trainium3 power throttling: the 1 chip runs do not share one window');
  lines.push({
    key: 'window',
    value: [...starts][0],
    axis: 'x',
    kind: 'window',
    series: chip.map((entry) => entry.key),
  });
  return lines;
}

/** The CSV table: every sample of the sixteen runs, whatever the Y-axis and the clock. */
export function powerCsvTable(timeline: Trainium3Chart): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  return trainium3ChartTable(timeline);
}
