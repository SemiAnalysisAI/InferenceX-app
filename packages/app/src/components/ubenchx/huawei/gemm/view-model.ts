/**
 * What the GEMM graph draws for one Metric choice: a bar per accelerator with its median and its
 * best value, in the order the article's figure of that metric draws them, and the CSV table.
 * Pure, and every value is a column of the result module, so the page, its tests and the
 * read-only API cannot disagree.
 */
import {
  trainium3Number,
  trainium3Table,
  type Trainium3Cell,
  type Trainium3Result,
  type Trainium3Row,
} from '../../trainium3/dataset';

export const GEMM_TABLE = 'accelerators';

export const GEMM_METRICS = ['flop_utilization_pct', 'tflops'] as const;
export type GemmMetric = (typeof GEMM_METRICS)[number];

/** The rank column that gives the bar order of each metric: the order of its figure. */
const RANK: Record<GemmMetric, string> = {
  flop_utilization_pct: 'utilization_rank',
  tflops: 'throughput_rank',
};

export const GEMM_VENDORS = ['huawei', 'nvidia', 'amd'] as const;
export type GemmVendor = (typeof GEMM_VENDORS)[number];

export interface GemmBar {
  /** The accelerator's key, which is also its key in the dashboard's hardware registry. */
  accelerator: string;
  label: string;
  vendor: GemmVendor;
  median: number;
  best: number;
  row: Trainium3Row;
}

/** The bars of a metric, top to bottom as its figure draws them. */
export function gemmBars(result: Trainium3Result, metric: GemmMetric): GemmBar[] {
  return trainium3Table(result, GEMM_TABLE)
    .rows.toSorted((a, b) => trainium3Number(a, RANK[metric])! - trainium3Number(b, RANK[metric])!)
    .map((row) => ({
      accelerator: String(row.accelerator),
      label: String(row.label),
      vendor: row.vendor as GemmVendor,
      median: trainium3Number(row, `median_${metric}`)!,
      best: trainium3Number(row, `best_${metric}`)!,
      row,
    }));
}

/** The CSV table: every accelerator with all four printed values and its two ranks. */
export function gemmCsvTable(result: Trainium3Result): {
  headers: string[];
  rows: Trainium3Cell[][];
} {
  const { rows } = trainium3Table(result, GEMM_TABLE);
  const headers = Object.keys(rows[0]);
  return { headers, rows: rows.map((row) => headers.map((header) => row[header])) };
}
