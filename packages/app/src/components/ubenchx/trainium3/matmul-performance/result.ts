import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Chart,
  trainium3Number,
  type Trainium3Chart,
  type Trainium3Derivation,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

export const MATMUL_AXES = ['n', 'm'] as const;
export type MatmulAxis = (typeof MATMUL_AXES)[number];

export const MATMUL_WORKLOADS = ['alternating', 'back-to-back'] as const;
export type MatmulWorkload = (typeof MATMUL_WORKLOADS)[number];

/** The chart of one x axis (N or M sweep) and one workload. */
export const matmulChartId = (axis: MatmulAxis, workload: MatmulWorkload) =>
  `${axis}-sweep-${workload}`;

export type MatmulModeKey =
  | 'bf16'
  | 'fp8_double_row'
  | 'mxfp8_full_array'
  | 'mxfp8_kp64_tiled'
  | 'mxfp8_kp64_untiled'
  | 'mxfp8_kp32_tiled'
  | 'mxfp8_kp32_untiled';

export interface MatmulMode {
  key: MatmulModeKey;
  format: 'bf16' | 'fp8' | 'mxfp8';
  /** Null for the row-tiling kernels, which exist only for the alternating workload. */
  kernel_back_to_back: string | null;
  kernel_alternating: string;
  /** K of one instruction. */
  k_contraction: number;
  /** PE rows one instruction occupies (Kp); 128 is the whole array. */
  partitions: number;
  /** Instructions running side by side on the array. */
  row_tiles: number;
  values_per_pe: number;
  peak_tflops: number;
}

export const MATMUL_MODES = data.extras.modes as readonly MatmulMode[];

/**
 * The modes the page draws. The untiled Kp = 64 and Kp = 32 kernels are measured too, and stay
 * in the read-only API, where a row-tiled mode can be read against the untiled kernel of the same
 * Kp; the page does not draw their lines.
 */
export const MATMUL_PAGE_MODES = [
  'bf16',
  'fp8_double_row',
  'mxfp8_full_array',
  'mxfp8_kp64_tiled',
  'mxfp8_kp32_tiled',
] as const satisfies readonly MatmulModeKey[];
export type MatmulPageModeKey = (typeof MATMUL_PAGE_MODES)[number];

/** A chart as the page draws it and exports it: the series of the drawn modes, in its order. */
export function matmulPageChart(chart: Trainium3Chart): Trainium3Chart {
  const drawn = new Set<string>(MATMUL_PAGE_MODES);
  return {
    ...chart,
    series: chart.series.filter((series) => drawn.has(String(series.dimensions.mode))),
  };
}

/** Cycles as `N + offset_cycles`: the article's systolic-array model, or a constant upstream fitted to BF16. */
export interface MatmulModel {
  key: 'ii_model' | 'ii_fit' | 'latency_model' | 'latency_fit';
  metric: 'ii_cycles' | 'latency_cycles';
  kind: 'model' | 'fit';
  offset_cycles: number;
  source: string;
}

export const MATMUL_MODELS = data.extras.models as readonly MatmulModel[];

/** Matmuls in one burst; the full-rate window of a re-throttled execution is a part of it. */
export const MATMUL_BURST_MATMULS = data.extras.burst_matmuls;

/** The Tensor Engine clock the trace reports, which converts cycles back to nanoseconds. */
const CLOCK_GHZ = data.extras.tensor_clock_ghz;

export function matmulModelCycles(model: MatmulModel, movingColumns: number): number {
  return movingColumns + model.offset_cycles;
}

/** A model line over an N range, sampled evenly in log N so it draws smoothly on a log axis. */
export function matmulModelCurve(
  model: MatmulModel,
  from: number,
  to: number,
  samples = 48,
): { x: number; y: number }[] {
  return Array.from({ length: samples + 1 }, (_, index) => {
    const x = from * (to / from) ** (index / samples);
    return { x, y: matmulModelCycles(model, x) };
  });
}

/** Each throughput peak of a chart over its lowest (one value per PE): 1, 2 and 4. */
export function matmulPeakRatios(chart: Trainium3Chart): { key: string; value: number }[] {
  const base = Math.min(...chart.references.map((reference) => reference.value));
  return chart.references.map((reference) => ({
    key: reference.key,
    value: reference.value / base,
  }));
}

const dataset = parseTrainium3Dataset(data);

const number = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const modelOffset = (key: MatmulModel['key']) =>
  MATMUL_MODELS.find((model) => model.key === key)!.offset_cycles;

/** BF16 throughput per N in each N-sweep chart: the denominator of the speed-up. */
const BF16_THROUGHPUT = new Map(
  dataset.charts
    .filter((chart) => chart.x.key === 'n_moving_columns')
    .map((chart) => {
      const n = chart.columns.indexOf('n_moving_columns');
      const throughput = chart.columns.indexOf('throughput_tflops');
      const bf16 = chart.series.find((series) => series.key === 'bf16')!;
      return [
        chart.id,
        new Map(bf16.rows.map((cells) => [cells[n] as number, cells[throughput] as number])),
      ] as const;
    }),
);

const derive: Trainium3Derivation['row'] = (row) => {
  const n = number(row, 'n_moving_columns');
  const sustainedCycles = trainium3Number(row, 'sustained_ii_cycles');
  const source = dataset.sources[number(row, 'source_index')].path;
  return {
    flop_utilization_pct: (number(row, 'throughput_tflops') / number(row, 'peak_tflops')) * 100,
    // 2 K M N FLOPs per sustained interval, as upstream computes the full-rate value (parse.py:96).
    sustained_tflops:
      sustainedCycles === null
        ? null
        : (2 * number(row, 'k_contraction') * number(row, 'm_stationary_columns') * n) /
          (sustainedCycles / CLOCK_GHZ) /
          1e3,
    executions_dropped: number(row, 'executions_profiled') - number(row, 'executions_kept'),
    chip: Math.floor(number(row, 'neuroncore') / 8),
    source_file: source.slice(source.lastIndexOf('/') + 1),
    ii_model_cycles: n + modelOffset('ii_model'),
    ii_fit_cycles: n + modelOffset('ii_fit'),
    latency_model_cycles: n + modelOffset('latency_model'),
    latency_fit_cycles: n + modelOffset('latency_fit'),
  };
};

const SHARED_METRICS = [
  { key: 'flop_utilization_pct', unit: '%' },
  { key: 'sustained_tflops', unit: 'TFLOP/s' },
];

const nSweep: Trainium3Derivation = {
  metrics: [...SHARED_METRICS, { key: 'speedup_over_bf16', unit: 'x' }],
  row: (row, series, chart) => {
    // No BF16 measurement at this N in this workload: no speed-up, and no interpolation.
    const bf16 = BF16_THROUGHPUT.get(chart.id)!.get(number(row, 'n_moving_columns'));
    return {
      ...derive(row, series, chart),
      speedup_over_bf16: bf16 === undefined ? null : number(row, 'throughput_tflops') / bf16,
    };
  },
};

const mSweep: Trainium3Derivation = { metrics: SHARED_METRICS, row: derive };

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  'n-sweep-alternating': nSweep,
  'n-sweep-back-to-back': nSweep,
  'm-sweep-alternating': mSweep,
  'm-sweep-back-to-back': mSweep,
};

/** The matmul performance view and the read-only API both read this one result. */
export const MATMUL_PERFORMANCE_RESULT = buildTrainium3Result(dataset, DERIVATIONS);

const rowAt = (chart: Trainium3Chart, series: string, movingColumns: number): Trainium3Row =>
  chart.series
    .find((entry) => entry.key === series)!
    .rows.find((row) => row.n_moving_columns === movingColumns)!;

const range = (values: readonly number[]): [number, number] => [
  Math.min(...values),
  Math.max(...values),
];

/** The widths at which MXFP8 runs slower back-to-back than alternating. */
const MXFP8_SLOW_WIDTHS = [1024, 2048, 4096] as const;

/** Each row-tiled mode with the untiled kernel of the same Kp. */
const ROW_TILED_PAIRS = [
  { tiled: 'mxfp8_kp64_tiled', untiled: 'mxfp8_kp64_untiled' },
  { tiled: 'mxfp8_kp32_tiled', untiled: 'mxfp8_kp32_untiled' },
] as const;

/** Headline facts of the result, read from the data so that the tests can pin them. */
export const MATMUL_HIGHLIGHTS = (() => {
  const alternating = trainium3Chart(MATMUL_PERFORMANCE_RESULT, 'n-sweep-alternating');
  const backToBack = trainium3Chart(MATMUL_PERFORMANCE_RESULT, 'n-sweep-back-to-back');
  const seriesOf = (key: string) => alternating.series.find((entry) => entry.key === key)!;
  const pairs = MXFP8_SLOW_WIDTHS.map((n) => ({
    alternating: rowAt(alternating, 'mxfp8_full_array', n),
    backToBack: rowAt(backToBack, 'mxfp8_full_array', n),
  }));
  return {
    /** BF16 alternating at N = 8: plotted at full rate, with the rate it sustains once re-throttled. */
    bf16AlternatingN8: rowAt(alternating, 'bf16', 8),
    /**
     * The untiled interval over the row-tiled one at every N both were plotted. A row-tiled mode's
     * interval is counted across its tiles, so the ratio sits near the number of tiles.
     */
    tiledIntervalRatio: ROW_TILED_PAIRS.map(({ tiled, untiled }) => ({
      mode: tiled,
      rowTiles: MATMUL_MODES.find((mode) => mode.key === tiled)!.row_tiles,
      ratio: range(
        seriesOf(tiled).rows.flatMap((row) => {
          const twin = seriesOf(untiled).rows.find(
            (candidate) => candidate.n_moving_columns === row.n_moving_columns,
          );
          return twin ? [number(twin, 'ii_cycles') / number(row, 'ii_cycles')] : [];
        }),
      ),
    })),
    /** MXFP8 on the full array at N >= 1024, back-to-back against alternating at the same N. */
    mxfp8LargeN: {
      widths: MXFP8_SLOW_WIDTHS,
      backToBackTflops: range(pairs.map((pair) => number(pair.backToBack, 'throughput_tflops'))),
      alternatingTflops: range(pairs.map((pair) => number(pair.alternating, 'throughput_tflops'))),
      /** How far back-to-back throughput falls below alternating, in percent. */
      throughputDeficitPct: range(
        pairs.map(
          (pair) =>
            (1 -
              number(pair.backToBack, 'throughput_tflops') /
                number(pair.alternating, 'throughput_tflops')) *
            100,
        ),
      ),
      /** How far the back-to-back interval sits above the N + 6 fit, in percent. */
      intervalOverFitPct: range(
        pairs.map(
          (pair) =>
            (number(pair.backToBack, 'ii_cycles') / number(pair.backToBack, 'ii_fit_cycles') - 1) *
            100,
        ),
      ),
    },
  };
})();
