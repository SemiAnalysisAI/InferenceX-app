import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Reference,
  type Trainium3Result,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

/**
 * The VectorE and ScalarE clock. The profiler reports nanoseconds, and this one constant turns
 * them into cycles: GB/s (bytes per ns) divided by it is bytes per cycle, ns times it is cycles.
 */
const CLOCK_GHZ = data.extras.engine_clock_ghz;
/** One fp32 per partition per cycle on 128 partitions: what one engine can read at most. */
const ENGINE_CEILING = data.extras.engine_ceiling_bytes_per_cycle;
/** VectorE and ScalarE are the two engines that can read PSUM. */
const BOTH_ENGINES_CEILING = 2 * ENGINE_CEILING;

const FIT_TABLE = 'per-copy-fit';

const number = (row: Trainium3Row, column: string) => trainium3Number(row, column)!;
const bytesPerCycle = (gbps: number) => gbps / CLOCK_GHZ;
const cycles = (ns: number) => ns * CLOCK_GHZ;
/** How far the fastest profiled execution of a point is above the slowest. */
const spreadPercent = (row: Trainium3Row, column: string) =>
  (number(row, `${column}_max_gbps`) / number(row, `${column}_min_gbps`) - 1) * 100;

const ENGINE_METRICS = [
  { key: 'bytes_per_cycle', unit: 'B/cycle' },
  { key: 'copy_time_cycles', unit: 'cycles' },
  { key: 'mbu_pct', unit: '%' },
] as const;

/** One engine's rate and time per copy in cycle units, against the one-engine ceiling. */
const engineRow: Trainium3Derivation['row'] = (row) => {
  const rate = bytesPerCycle(number(row, 'bandwidth_gbps'));
  const copyTime = cycles(number(row, 'copy_time_ns'));
  return {
    bytes_per_cycle: rate,
    mbu_pct: (rate / ENGINE_CEILING) * 100,
    copy_time_cycles: copyTime,
    // What a copy takes beyond streaming its bytes at the ceiling.
    overhead_cycles: copyTime - number(row, 'copy_bytes') / ENGINE_CEILING,
    trace_spread_pct: spreadPercent(row, 'bandwidth'),
  };
};

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  'each-engine-alone': { metrics: ENGINE_METRICS, row: engineRow },
  'both-engines': {
    metrics: ENGINE_METRICS,
    row: (row, series, chart) => ({
      ...engineRow(row, series, chart),
      alone_bytes_per_cycle: bytesPerCycle(number(row, 'alone_bandwidth_gbps')),
      change_from_alone_pct:
        (number(row, 'bandwidth_gbps') / number(row, 'alone_bandwidth_gbps') - 1) * 100,
    }),
  },
  // Upstream has no script for the combined figure. It is the sum of the two engines' rates from
  // the same profiled executions, each engine over its own busy window.
  'both-engines-combined': {
    metrics: [
      { key: 'bytes_per_cycle', unit: 'B/cycle' },
      { key: 'mbu_pct', unit: '%' },
      { key: 'bandwidth_gbps', unit: 'GB/s' },
      { key: 'scalar_bytes_per_cycle', unit: 'B/cycle' },
      { key: 'vector_bytes_per_cycle', unit: 'B/cycle' },
      { key: 'window_bytes_per_cycle', unit: 'B/cycle' },
    ],
    row: (row) => {
      const scalar = bytesPerCycle(number(row, 'scalar_bandwidth_gbps'));
      const vector = bytesPerCycle(number(row, 'vector_bandwidth_gbps'));
      return {
        scalar_bytes_per_cycle: scalar,
        vector_bytes_per_cycle: vector,
        bytes_per_cycle: vector + scalar,
        mbu_pct: ((vector + scalar) / BOTH_ENGINES_CEILING) * 100,
        bandwidth_gbps: number(row, 'vector_bandwidth_gbps') + number(row, 'scalar_bandwidth_gbps'),
        // All bytes of both engines over the combined window; lower, because ScalarE ends first.
        window_bytes_per_cycle: bytesPerCycle(number(row, 'window_bandwidth_gbps')),
        window_overlap_pct: number(row, 'window_overlap_fraction') * 100,
        trace_spread_pct: spreadPercent(row, 'window_bandwidth'),
      };
    },
  },
};

/** A model ceiling in bytes per cycle, and the same ceiling in GB/s at the engine clock. */
function ceilingReferences(key: string, value: number, source: string): Trainium3Reference[] {
  return [
    { key, metric: 'bytes_per_cycle', value, source },
    {
      key: `${key}_gbps`,
      metric: 'bandwidth_gbps',
      value: value * CLOCK_GHZ,
      source: `${source} At the ${CLOCK_GHZ} GHz engine clock.`,
    },
  ];
}

const ENGINE_CEILING_SOURCE = `Model ceiling, not a measurement: one fp32 (${data.extras.bytes_per_partition_per_cycle} bytes) per partition per cycle on ${data.extras.partitions} partitions (upstream plot_bpc.py, MAX_BPC).`;

const REFERENCES: Record<string, Trainium3Reference[]> = {
  'each-engine-alone': ceilingReferences('engine_ceiling', ENGINE_CEILING, ENGINE_CEILING_SOURCE),
  'both-engines': ceilingReferences('engine_ceiling', ENGINE_CEILING, ENGINE_CEILING_SOURCE),
  'both-engines-combined': ceilingReferences(
    'both_engines_ceiling',
    BOTH_ENGINES_CEILING,
    `Model ceiling, not a measurement: two engines at ${ENGINE_CEILING} bytes per cycle each.`,
  ),
};

const built = buildTrainium3Result(parseTrainium3Dataset(data), DERIVATIONS);

/**
 * The PSUM to SBUF view and the read-only API both read this one result. The shared builder
 * derives row columns only, so the ceilings (defined in cycle units, where the data file has
 * none) and the cycle columns of the fit table are added here, with the same clock.
 */
export const PSUM_SBUF_BANDWIDTH_RESULT: Trainium3Result = {
  ...built,
  charts: built.charts.map((chart) => ({ ...chart, references: REFERENCES[chart.id] })),
  tables: (built.tables ?? []).map((table) =>
    table.id === FIT_TABLE
      ? {
          ...table,
          rows: table.rows.map((row) => ({
            ...row,
            fixed_cycles: cycles(number(row, 'fixed_ns')),
            streaming_bytes_per_cycle: bytesPerCycle(number(row, 'streaming_gbps')),
          })),
        }
      : table,
  ),
};
