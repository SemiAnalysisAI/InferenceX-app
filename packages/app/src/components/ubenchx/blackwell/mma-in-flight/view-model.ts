/**
 * What the in-flight MMA graph draws for one selection, as the repository's figures do: one chart
 * per input precision and MMA mode, one line per N, each through the best configuration at every
 * number of in-flight MMAs. Pure, and every value is a column of the result module, so the page,
 * its tests and the read-only API cannot disagree.
 */
import {
  trainium3Chart,
  trainium3ChartTable,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const IN_FLIGHT_PRECISIONS = ['4-bit', '8-bit', '16-bit'] as const;
export type InFlightPrecision = (typeof IN_FLIGHT_PRECISIONS)[number];

/** 1SM: one SM's tensor core (`.cta_group::1`). 2SM: one MMA across the two SMs of a cluster. */
export const IN_FLIGHT_MODES = ['1sm', '2sm'] as const;
export type InFlightMode = (typeof IN_FLIGHT_MODES)[number];

/** The Y-axis choices, in the order the control lists them. */
export const IN_FLIGHT_METRICS = [
  'throughput_flops_per_cycle',
  'latency_cycles',
  'flop_utilization_pct',
] as const;
export type InFlightMetric = (typeof IN_FLIGHT_METRICS)[number];

export interface InFlightSelection {
  precision: InFlightPrecision;
  mode: InFlightMode;
  metric: InFlightMetric;
}

/** The first choice of each control. */
export const IN_FLIGHT_DEFAULT: InFlightSelection = {
  precision: IN_FLIGHT_PRECISIONS[0],
  mode: IN_FLIGHT_MODES[0],
  metric: IN_FLIGHT_METRICS[0],
};

/** The API chart of a precision and a mode: a panel of the repository's figures. */
export function inFlightChartId(precision: InFlightPrecision, mode: InFlightMode): string {
  return `${precision}-${mode}`;
}

/**
 * The columns computed from the measured ones. `cycles` is the SM clock cycles of a whole run, so
 * a burst took `cycles / bursts` on average: its latency, from issuing its MMAs until the last has
 * completed. FLOP utilization is the throughput as a percentage of the chart's peak reference.
 */
export function inFlightDerivation(bursts: number): Trainium3Derivation {
  return {
    metrics: [
      { key: 'latency_cycles', unit: 'cycles' },
      { key: 'cycles_per_mma', unit: 'cycles' },
      { key: 'flop_utilization_pct', unit: '%' },
    ],
    row: (row, _series, chart) => {
      const latency = trainium3Number(row, 'cycles')! / bursts;
      return {
        latency_cycles: latency,
        cycles_per_mma: latency / trainium3Number(row, 'in_flight_mmas')!,
        flop_utilization_pct:
          (trainium3Number(row, 'throughput_flops_per_cycle')! / chart.references[0].value) * 100,
      };
    },
  };
}

/**
 * The benchmark configuration every drawn point of a chart shares, as the result's
 * `extras.configuration` gives it: the text under the page title.
 */
export interface InFlightConfiguration {
  ab_layout: string;
  /** The CTAs of the one cluster the kernel launches: 1 for 1SM, 2 for 2SM. */
  cluster_ctas: number;
  threads_per_cta: number;
  /** The bursts a run times; `cycles` is their total. */
  bursts_per_run: number;
  /** The formats of the precision; the drawn rows are the best of them. */
  formats: readonly string[];
  /** The format and M of the drawn rows, and the K every format of the precision has. */
  format: string;
  m: number;
  k: number;
  /** The kernel source the fixed values were read from, in the source repository. */
  kernel: string;
}

export function inFlightConfiguration(
  result: Trainium3Result,
  chartId: string,
): InFlightConfiguration {
  const configuration = (
    result.extras?.configuration as Record<string, InFlightConfiguration> | undefined
  )?.[chartId];
  if (!configuration) throw new Error(`${result.test}: no configuration of ${chartId}`);
  return configuration;
}

export interface InFlightPoint {
  x: number;
  y: number;
  seriesKey: string;
  n: number;
  /** How many configurations (formats and M values) were measured at this point. */
  measured: number;
  row: Trainium3Row;
}

export interface InFlightSeries {
  /** `<API chart id>/<API series key>`. */
  key: string;
  n: number;
  points: InFlightPoint[];
}

/** Per N, the configuration with the highest throughput at each number of in-flight MMAs. */
export function inFlightSeries(
  result: Trainium3Result,
  { precision, mode, metric }: InFlightSelection,
): InFlightSeries[] {
  const chart = trainium3Chart(result, inFlightChartId(precision, mode));
  return chart.series.map((entry) => {
    const key = `${chart.id}/${entry.key}`;
    const n = Number(entry.dimensions.n);
    const measured = new Map<number, number>();
    for (const row of entry.rows) {
      const depth = trainium3Number(row, 'in_flight_mmas')!;
      measured.set(depth, (measured.get(depth) ?? 0) + 1);
    }
    return {
      key,
      n,
      points: entry.rows
        .filter((row) => row.best === true)
        .map((row) => {
          const x = trainium3Number(row, 'in_flight_mmas')!;
          return {
            x,
            y: trainium3Number(row, metric)!,
            seriesKey: key,
            n,
            measured: measured.get(x)!,
            row,
          };
        })
        .toSorted((a, b) => a.x - b.x),
    };
  });
}

/** The peak of a chart in FLOP/cycle: the tensor core with every cycle in use. */
export function inFlightPeak(result: Trainium3Result, chartId: string): number {
  return trainium3Chart(result, chartId).references[0].value;
}

/**
 * The dotted line of a selection: the peak on the throughput axis, 100% on the utilization axis.
 * None for latency, which has no limit to stand against.
 */
export function inFlightReference(
  result: Trainium3Result,
  { precision, mode, metric }: InFlightSelection,
): { key: string; value: number; peak: number } | null {
  if (metric === 'latency_cycles') return null;
  const chartId = inFlightChartId(precision, mode);
  const [reference] = trainium3Chart(result, chartId).references;
  return metric === 'flop_utilization_pct'
    ? { key: 'full_utilization', value: 100, peak: reference.value }
    : { key: reference.key, value: reference.value, peak: reference.value };
}

/** The shares of the peak the throughput axis is ticked at, so its top tick is the peak. */
const PEAK_SHARES = [0, 0.25, 0.5, 0.75, 1];
/** The figure's y range: a little above the peak, so the line at the peak is inside the plot. */
const HEADROOM = 1.05;

/**
 * The range and ticks of the y axis. The two throughput axes are the figure's 0 to 105% of the
 * peak, in FLOP/cycle or in percent; latency starts at zero and takes the chart's own ticks.
 */
export function inFlightYAxis(
  result: Trainium3Result,
  { precision, mode, metric }: InFlightSelection,
): { domain: readonly [number, number]; tickValues: readonly number[] } | undefined {
  if (metric === 'latency_cycles') return undefined;
  if (metric === 'flop_utilization_pct')
    return {
      domain: [0, 100 * HEADROOM],
      tickValues: Array.from({ length: 11 }, (_, index) => index * 10),
    };
  const peak = inFlightPeak(result, inFlightChartId(precision, mode));
  return { domain: [0, peak * HEADROOM], tickValues: PEAK_SHARES.map((share) => share * peak) };
}

/** The x ticks: one per measured number of in-flight MMAs. */
export function inFlightTicks(result: Trainium3Result, chartId: string): number[] {
  const depths = new Set(
    trainium3Chart(result, chartId).series.flatMap((entry) =>
      entry.rows.map((row) => trainium3Number(row, 'in_flight_mmas')!),
    ),
  );
  return [...depths].toSorted((a, b) => a - b);
}

/** The CSV table of a chart: every measured configuration, the drawn ones marked `best`. */
export function inFlightCsvTable(result: Trainium3Result, chartId: string) {
  return trainium3ChartTable(trainium3Chart(result, chartId));
}
