/**
 * What the Blackwell views of loads from HBM into shared memory share: the two Y-axis choices
 * (throughput and latency), the latency columns computed in nanoseconds, and the HBM reference of
 * a throughput chart. Pure, so the pages, their tests and the read-only API read the same values.
 */
import {
  trainium3Chart,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Result,
} from '../trainium3/dataset';
import { blackwellCyclesToNs } from './units';

export const BLACKWELL_LOAD_METRICS = ['throughput_tbps', 'latency_ns'] as const;
export type BlackwellLoadMetric = (typeof BLACKWELL_LOAD_METRICS)[number];

const LATENCY_COLUMNS = ['latency', 'latency_min', 'latency_max'] as const;

/**
 * Each latency column a chart has (the median, and the fastest and slowest where recorded) in
 * nanoseconds, at the fixed SM clock.
 */
export const BLACKWELL_LATENCY_DERIVATION: Trainium3Derivation = {
  metrics: [{ key: 'latency_ns', unit: 'ns' }],
  row: (row) =>
    Object.fromEntries(
      LATENCY_COLUMNS.flatMap((column) => {
        const cycles = trainium3Number(row, `${column}_cycles`);
        return cycles === null ? [] : [[`${column}_ns`, blackwellCyclesToNs(cycles)]];
      }),
    ),
};

/** The HBM reference of a throughput chart: the theoretical 8 TB/s. None for latency. */
export function blackwellLoadReference(
  result: Trainium3Result,
  chartId: string,
  metric: BlackwellLoadMetric,
): { key: string; value: number } | null {
  if (metric === 'latency_ns') return null;
  const [reference] = trainium3Chart(result, chartId).references;
  return { key: reference.key, value: reference.value };
}
