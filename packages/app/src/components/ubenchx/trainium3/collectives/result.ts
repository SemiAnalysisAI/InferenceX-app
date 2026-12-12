import { buildTrainium3Result, parseTrainium3Dataset, type Trainium3Derivation } from '../dataset';
import data from './data.json';

/** The four collectives; each is a chart of the result, in the order of the page's selector. */
export const COLLECTIVES = ['all-gather', 'all-reduce', 'reduce-scatter', 'all-to-all'] as const;
export type Collective = (typeof COLLECTIVES)[number];

/**
 * The size of the job, smallest first: 2, 4, 64, 128 and 256 ranks. `lnc` is the two physical
 * NeuronCores of one logical NeuronCore and exists for all-gather only.
 */
export const COLLECTIVE_SCALES = ['lnc', 'chip', 'node', 'rack', 'server'] as const;
export type CollectiveScale = (typeof COLLECTIVE_SCALES)[number];

export const COLLECTIVE_GENERATIONS = ['trainium3', 'trainium3n'] as const;
export type CollectiveGeneration = (typeof COLLECTIVE_GENERATIONS)[number];

/**
 * Upstream's name of a job, after `lnc` for the intra-LNC exchange. `2n_cable` and `2n_efa` are
 * the cross-rack connections of the two-node job.
 */
export type CollectiveConfiguration =
  | 'lnc'
  | 'chip'
  | '1n'
  | '2n_rack'
  | '2n_cable'
  | '2n_efa'
  | '4n';
export type CollectiveBuffer = 'hbm' | 'sbuf';
export type CollectiveReplicaGroups = 'one_group' | 'one_rank_per_node';
/** What measured a sweep: the nccom-test tool, or the NKI sendrecv kernel under the profiler. */
export type CollectiveBenchmark = 'nccom-test' | 'nki-sendrecv';

/** One nccom-test sweep: a row of the `runs` table. */
export interface CollectiveRun {
  collective: Collective;
  /** The key of the run's series in its collective's chart; no such series when nothing passed. */
  series: string;
  generation: CollectiveGeneration;
  scale: CollectiveScale;
  configuration: CollectiveConfiguration;
  buffer: CollectiveBuffer;
  replica_groups: CollectiveReplicaGroups;
  nodes: number;
  ranks: number;
  group_ranks: number;
  /** Replica groups running at once: 1, or 64 with one rank per node. */
  groups: number;
  /**
   * `partial`: some requested sizes have no result. `failed`: none has. `not_run`: no such run
   * exists in the public files.
   */
  status: 'ok' | 'partial' | 'failed' | 'not_run';
  sizes_passed: number;
  sizes_without_result: number;
  first_message_bytes: number | null;
  last_message_bytes: number | null;
  efa_tx_gb: number | null;
  timed_iterations: number | null;
  warmup_iterations: number | null;
  run_date: string | null;
  source_index: number | null;
  benchmark: CollectiveBenchmark;
  /** Drawn by the page's world-size comparison. */
  world_size_comparison: boolean;
  /** Drawn by the page's two-node-connection comparison. */
  two_node_comparison: boolean;
}

export interface CollectiveSoftware {
  instance_type: string;
  driver: string;
  runtime_lib: string;
  collectives: string;
  tools: string;
}

export interface CollectiveScaleSize {
  scale: CollectiveScale;
  ranks: number;
  nodes: number;
}

/** What the intra-LNC series was measured with. */
export interface CollectiveIntraLnc {
  kernel: string;
  software: string;
  observations: number;
  operations: number;
  operations_discarded: number;
}

const dataset = parseTrainium3Dataset(data);

/** File name and run date of each source file, by its position in `sources`. */
const sourceFiles = new Map(
  dataset
    .tables!.find((table) => table.id === 'source-files')!
    .rows.map(([index, file, , runDate]) => [index as number, { file, runDate }]),
);

interface SeriesIndex {
  generation: string;
  /** Bus bandwidth and time by message size. */
  measured: Map<number, { bandwidth: number; time: number }>;
  peakBytes: number;
  lowestTimeBytes: number;
  /** The same configuration, buffer, replica grouping and collective on the other generation. */
  counterpart?: SeriesIndex;
}

const index = new Map<string, SeriesIndex>();
for (const chart of dataset.charts) {
  const column = (name: string) => chart.columns.indexOf(name);
  const [bytes, bandwidth, time] = [
    column('message_bytes'),
    column('bus_bandwidth_gbps'),
    column('time_us'),
  ];
  const byIdentity = new Map<string, SeriesIndex>();
  for (const series of chart.series) {
    const measured = new Map<number, { bandwidth: number; time: number }>();
    let peak = series.rows[0];
    let lowest = series.rows[0];
    for (const row of series.rows) {
      measured.set(row[bytes] as number, {
        bandwidth: row[bandwidth] as number,
        time: row[time] as number,
      });
      // The first maximum, as pandas idxmax in upstream's plot scripts; the first minimum likewise.
      if ((row[bandwidth] as number) > (peak[bandwidth] as number)) peak = row;
      if ((row[time] as number) < (lowest[time] as number)) lowest = row;
    }
    const entry: SeriesIndex = {
      generation: series.dimensions.generation,
      measured,
      peakBytes: peak[bytes] as number,
      lowestTimeBytes: lowest[bytes] as number,
    };
    index.set(`${chart.id}/${series.key}`, entry);
    const { configuration, buffer, replica_groups: groups } = series.dimensions;
    const identity = `${configuration}/${buffer}/${groups}`;
    const other = byIdentity.get(identity);
    if (other) {
      entry.counterpart = other;
      other.counterpart = entry;
    } else {
      byIdentity.set(identity, entry);
    }
  }
}

const derivation: Trainium3Derivation = {
  metrics: [
    { key: 'trainium3n_vs_trainium3_bus_bandwidth_ratio', unit: '×' },
    { key: 'trainium3n_vs_trainium3_time_ratio', unit: '×' },
  ],
  row: (row, series, chart) => {
    const own = index.get(`${chart.id}/${series.key}`)!;
    const bytes = row.message_bytes as number;
    const here = own.measured.get(bytes)!;
    const there = own.counterpart?.measured.get(bytes);
    const [trainium3n, trainium3] = own.generation === 'trainium3n' ? [here, there] : [there, here];
    const source = sourceFiles.get(row.source_index as number)!;
    return {
      // The result file a point was read from and the day it ran, by name.
      source_file: source.file,
      run_date: source.runDate,
      peak_bus_bandwidth: bytes === own.peakBytes,
      lowest_time: bytes === own.lowestTimeBytes,
      // Trainium3n over Trainium3 at the same configuration and size; null without a counterpart.
      trainium3n_vs_trainium3_bus_bandwidth_ratio:
        trainium3n && trainium3 ? trainium3n.bandwidth / trainium3.bandwidth : null,
      trainium3n_vs_trainium3_time_ratio:
        trainium3n && trainium3 ? trainium3n.time / trainium3.time : null,
    };
  },
};

/** The collectives view and the read-only API both read this one result. */
export const COLLECTIVES_RESULT = buildTrainium3Result(
  dataset,
  Object.fromEntries(COLLECTIVES.map((collective) => [collective, derivation])),
);

const extras = COLLECTIVES_RESULT.extras as {
  scales: readonly CollectiveScaleSize[];
  software: Record<CollectiveGeneration, CollectiveSoftware>;
  intra_lnc: CollectiveIntraLnc;
};

/** Ranks and nodes of each world size. */
export const COLLECTIVES_SCALE_SIZES = extras.scales;

/** Package versions of the two stacks, for the chart qualifier. */
export const COLLECTIVES_SOFTWARE = extras.software;

/** Kernel, software and sample counts of the intra-LNC series, for its qualifier and tooltip. */
export const COLLECTIVES_INTRA_LNC = extras.intra_lnc;
