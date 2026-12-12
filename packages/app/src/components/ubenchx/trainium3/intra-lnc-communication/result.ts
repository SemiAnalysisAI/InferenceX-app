import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Chart,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

const dataset = parseTrainium3Dataset(data);

/**
 * The DMA queue family the upstream parser times each method on: the spill-reload queues for
 * sendrecv and sendrecv_compute, Q1 for dma_copy, and the GpSimd instruction itself for
 * gpsimd_dma, which makes no DMA packets (ubenchX/trn3_lnc_comm/parse.py:5-7, 66-70).
 */
const USUAL_QUEUE_FAMILY: Readonly<Record<string, string>> = {
  sr_dma: 'qSyncSpillReload0-Q1',
  sr_gpsimd: 'gpsimd',
  sr_add: 'qSyncSpillReload0-Q1',
  src_add: 'qSyncSpillReload0-Q1',
  shm_barrier: 'Q1',
  local_copy: 'Q1',
};

interface SeriesIndex {
  dimensions: Readonly<Record<string, string>>;
  latencyByX: ReadonlyMap<number, number>;
  /** The x value of the series' highest bandwidth. */
  peakBandwidthX: number;
}

/** Latencies by chart, series and x, so a row can be compared with its twin in another series. */
const INDEX = new Map(
  dataset.charts.map((chart) => {
    const x = chart.columns.indexOf(chart.x.key);
    const latency = chart.columns.indexOf('latency_cycles');
    const bandwidth = chart.columns.indexOf('bandwidth_gbps');
    return [
      chart.id,
      new Map(
        chart.series.map((series): [string, SeriesIndex] => {
          let peak = series.rows[0];
          for (const cells of series.rows)
            if ((cells[bandwidth] as number) > (peak[bandwidth] as number)) peak = cells;
          return [
            series.key,
            {
              dimensions: series.dimensions,
              latencyByX: new Map(
                series.rows.map((cells) => [cells[x] as number, cells[latency] as number]),
              ),
              peakBandwidthX: peak[x] as number,
            },
          ];
        }),
      ),
    ];
  }),
);

const indexOf = (chart: string, series: string): SeriesIndex => {
  const entry = INDEX.get(chart)?.get(series);
  if (!entry) throw new Error(`intra-lnc-communication: no series ${chart}/${series}`);
  return entry;
};

/** The latency of a series at an x value, or null when that point was not measured. */
const latencyAt = (chart: string, series: string, x: number): number | null =>
  INDEX.get(chart)?.get(series)?.latencyByX.get(x) ?? null;

const ratio = (value: number | null, base: number | null): number | null =>
  value === null || base === null ? null : value / base;

/** How much longer (positive) or shorter (negative) `value` is than `base`, in percent. */
const change = (value: number | null, base: number | null): number | null =>
  value === null || base === null ? null : (value / base - 1) * 100;

type Derive = (
  x: number,
  dimensions: Readonly<Record<string, string>>,
  chart: string,
) => Trainium3Row;

/** Wraps a chart's comparison columns with the two columns every chart gets. */
const derive =
  (compare: Derive): Trainium3Derivation['row'] =>
  (row, series, chart) => {
    const x = trainium3Number(row, chart.x.key)!;
    const { dimensions, peakBandwidthX } = indexOf(chart.id, series.key);
    return {
      // The highest bandwidth of the series, for readers of the API; the page does not quote it.
      peak_bandwidth: x === peakBandwidthX,
      // Timed from another DMA queue family than the rest of its method; the view rings it.
      queue_family_differs: row.dma_queue_family !== USUAL_QUEUE_FAMILY[dimensions.method],
      ...compare(x, dimensions, chart.id),
    };
  };

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  sendrecv: {
    metrics: [{ key: 'main_dma_over_gpsimd_latency_ratio', unit: 'x' }],
    row: derive((x, _dimensions, chart) => ({
      // Main-DMA latency over GpSimd-DMA latency at the same message size: above 1, GpSimd is faster.
      main_dma_over_gpsimd_latency_ratio: ratio(
        latencyAt(chart, 'sr_dma_bf16', x),
        latencyAt(chart, 'sr_gpsimd_bf16', x),
      ),
    })),
  },
  'all-reduce': {
    metrics: [
      { key: 'fused_vs_unfused_latency_pct', unit: '%' },
      { key: 'fp32_vs_bf16_latency_pct', unit: '%' },
    ],
    row: derive((x, { method, dtype }, chart) => ({
      // sendrecv_compute against sendrecv + add, same size and data type.
      fused_vs_unfused_latency_pct: change(
        latencyAt(chart, `src_add_${dtype}`, x),
        latencyAt(chart, `sr_add_${dtype}`, x),
      ),
      // The same method and size in fp32 against bf16.
      fp32_vs_bf16_latency_pct: change(
        latencyAt(chart, `${method}_fp32`, x),
        latencyAt(chart, `${method}_bf16`, x),
      ),
      other_dtype_latency_cycles: latencyAt(
        chart,
        `${method}_${dtype === 'bf16' ? 'fp32' : 'bf16'}`,
        x,
      ),
    })),
  },
  'shared-hbm': {
    metrics: [{ key: 'shared_hbm_vs_local_copy_latency_pct', unit: '%' }],
    row: derive((x, _dimensions, chart) => ({
      // The all-gather through shared HBM against the same copies with no barrier and no peer.
      shared_hbm_vs_local_copy_latency_pct: change(
        latencyAt(chart, 'shm_barrier_bf16', x),
        latencyAt(chart, 'local_copy_bf16', x),
      ),
    })),
  },
  'tile-shape': {
    metrics: [
      { key: 'latency_over_32_byte_partition_ratio', unit: 'x' },
      { key: 'shared_hbm_vs_local_copy_latency_pct', unit: '%' },
    ],
    row: derive((x, { method, message_size_bytes: message }, chart) => {
      const own = `${method}_bf16_${message}`;
      return {
        // Latency against the same message at 32 bytes per partition, where the slowdown has ended.
        latency_over_32_byte_partition_ratio: ratio(
          latencyAt(chart, own, x),
          latencyAt(chart, own, 32),
        ),
        // Same message and tile shape through shared HBM against the local copy.
        shared_hbm_vs_local_copy_latency_pct: change(
          latencyAt(chart, `shm_barrier_bf16_${message}`, x),
          latencyAt(chart, `local_copy_bf16_${message}`, x),
        ),
        other_method_latency_cycles: latencyAt(
          chart,
          `${method === 'local_copy' ? 'shm_barrier' : 'local_copy'}_bf16_${message}`,
          x,
        ),
      };
    }),
  },
  'partition-bytes': { metrics: [], row: derive(() => ({})) },
};

const charts = buildTrainium3Result(dataset, DERIVATIONS);

/** The lowest and highest value of one column of one series between two x values. */
export interface IntraLncSpan {
  chart: string;
  series: string;
  column: string;
  from: number;
  to: number;
  min: number;
  max: number;
}

function span(chart: string, series: string, column: string, from: number, to = from) {
  const { x, series: entries } = trainium3Chart(charts, chart);
  const values = entries
    .find((entry) => entry.key === series)!
    .rows.filter((row) => {
      const position = trainium3Number(row, x.key)!;
      return position >= from && position <= to;
    })
    .map((row) => trainium3Number(row, column));
  if (values.length === 0 || values.includes(null))
    throw new Error(`intra-lnc-communication: no ${column} for ${chart}/${series}`);
  const numbers = values as number[];
  return {
    chart,
    series,
    column,
    from,
    to,
    min: Math.min(...numbers),
    max: Math.max(...numbers),
  } satisfies IntraLncSpan;
}

const KIB = 1024;
const MIB = 1024 * 1024;
const BARRIER = ['shared-hbm', 'shm_barrier_bf16', 'shared_hbm_vs_local_copy_latency_pct'] as const;
const FUSED = ['all-reduce', 'src_add_bf16', 'fused_vs_unfused_latency_pct'] as const;
const GPSIMD = ['sendrecv', 'sr_gpsimd_bf16', 'main_dma_over_gpsimd_latency_ratio'] as const;
const FP32 = 'fp32_vs_bf16_latency_pct';
const DROP = 'latency_over_32_byte_partition_ratio';

/**
 * The figures the page's notes quote, computed here from the derived columns so the page and
 * the read-only API state the same numbers. `from` and `to` are x values of the span's chart.
 */
export const INTRA_LNC_COMMUNICATION_SUMMARY = {
  gpsimd_speedup_at_512_bytes: span(...GPSIMD, 512),
  gpsimd_speedup_at_32_kib: span(...GPSIMD, 32 * KIB),
  // How little of the main-DMA sendrecv latency is the transfer itself, up to 32 KiB.
  main_dma_transfer_up_to_32_kib: span('sendrecv', 'sr_dma_bf16', 'transfer_cycles', 512, 32 * KIB),
  main_dma_latency_up_to_32_kib: span('sendrecv', 'sr_dma_bf16', 'latency_cycles', 512, 32 * KIB),
  fused_up_to_32_kib: span(...FUSED, 512, 32 * KIB),
  fused_from_512_kib: span(...FUSED, 512 * KIB, 8 * MIB),
  // The fp32 runs the view does not draw, against their bf16 twins (512 B to 4 MiB).
  fp32_vs_bf16_unfused: span('all-reduce', 'sr_add_bf16', FP32, 512, 4 * MIB),
  fp32_vs_bf16_fused: span('all-reduce', 'src_add_bf16', FP32, 512, 4 * MIB),
  // The article gives the cost of the core barrier as 10 to 20%.
  barrier_8_kib_to_128_kib: span(...BARRIER, 8 * KIB, 128 * KIB),
  barrier_at_512_bytes: span(...BARRIER, 512),
  barrier_at_2_kib: span(...BARRIER, 2 * KIB),
  barrier_at_512_kib: span(...BARRIER, 512 * KIB),
  barrier_from_2_mib: span(...BARRIER, 2 * MIB, 14 * MIB),
  tile_shape_drop_512_bytes: span('tile-shape', 'local_copy_bf16_512', DROP, 16),
  tile_shape_drop_2_kib: span('tile-shape', 'local_copy_bf16_2048', DROP, 16),
  aligned_partition_latency: span(
    'partition-bytes',
    'local_copy_bf16_p128_multiple_of_32_bytes',
    'latency_cycles',
    32,
    256,
  ),
  other_partition_latency: span(
    'partition-bytes',
    'local_copy_bf16_p128_other',
    'latency_cycles',
    4,
    80,
  ),
} as const satisfies Record<string, IntraLncSpan>;

/** The intra-LNC communication view and the read-only API both read this one result. */
export const INTRA_LNC_COMMUNICATION_RESULT: Trainium3Result = {
  ...charts,
  extras: { ...charts.extras, summary: INTRA_LNC_COMMUNICATION_SUMMARY },
};
