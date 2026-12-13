/**
 * The words the Blackwell views of loads from HBM into shared memory share: the Y-axis choices,
 * the axis and reference labels, and the lines of a tooltip. Each view adds its own titles and
 * series names.
 */
import { trainium3Number, type Trainium3Result, type Trainium3Row } from '../trainium3/dataset';
import type { Trn3ReferenceLine } from '../trainium3/Trn3LineChart';
import { blackwellLoadReference, BLACKWELL_LOAD_METRICS, type BlackwellLoadMetric } from './load';
import { blackwellCount, blackwellTbps } from './units';

const EN = {
  metricTooltip:
    'Throughput is the HBM read rate of the whole GPU in TB/s. Latency is the round trip of one load, from issuing it to its data being in shared memory.',
  metrics: {
    throughput_tbps: 'Throughput',
    latency_ns: 'Latency',
  },
  yLabels: {
    throughput_tbps: 'Throughput (TB/s)',
    latency_ns: 'Latency (ns)',
  },
  hbmReference: 'Theoretical max (8 TB/s)',
  inFlight: (size: string) => `${size} in flight per SM`,
  throughput: 'Throughput',
  latency: 'Latency (median)',
  latencyValue: (ns: string, cycles: string) => `${ns} ns (${cycles} cycles)`,
  spreadValue: (min: string, max: string) => `${min} to ${max} cycles`,
  measured: 'Configurations measured here',
} as const;

// zh pending: the Chinese copy is written in one pass once the English is settled.
export const BLACKWELL_LOAD_STRINGS = { en: EN, zh: EN } as const;

export type BlackwellLoadStrings = (typeof BLACKWELL_LOAD_STRINGS)['en'];

export function blackwellLoadMetricOptions(t: BlackwellLoadStrings) {
  return BLACKWELL_LOAD_METRICS.map((value) => ({ value, label: t.metrics[value] }));
}

/** The dotted HBM line of a throughput choice, labelled in the unit of the Y-axis. */
export function blackwellLoadReferenceLines(
  result: Trainium3Result,
  chartId: string,
  metric: BlackwellLoadMetric,
  t: BlackwellLoadStrings,
): Trn3ReferenceLine[] {
  const reference = blackwellLoadReference(result, chartId, metric);
  if (!reference) return [];
  // The series reach the line at the right, so its label sits at the left.
  return [{ ...reference, label: t.hbmReference, labelAnchor: 'start' }];
}

/** The throughput line of a tooltip, in TB/s. */
export function blackwellThroughputLines(row: Trainium3Row, t: BlackwellLoadStrings) {
  return [
    {
      label: t.throughput,
      value: `${blackwellTbps(trainium3Number(row, 'throughput_tbps')!)} TB/s`,
    },
  ];
}

/** The latency line of a tooltip: the median in nanoseconds and in SM cycles. */
export function blackwellLatencyLine(row: Trainium3Row, t: BlackwellLoadStrings) {
  return {
    label: t.latency,
    value: t.latencyValue(
      trainium3Number(row, 'latency_ns')!.toFixed(0),
      blackwellCount(trainium3Number(row, 'latency_cycles')!),
    ),
  };
}

/** The fastest and slowest round trip of a point, under the label the view gives. */
export function blackwellSpreadLine(row: Trainium3Row, label: string, t: BlackwellLoadStrings) {
  return {
    label,
    value: t.spreadValue(
      blackwellCount(trainium3Number(row, 'latency_min_cycles')!),
      blackwellCount(trainium3Number(row, 'latency_max_cycles')!),
    ),
  };
}
