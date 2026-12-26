import data from './data.json';

/** One list size: the mean latency per hop and the spread of the hops, in SM clock cycles. */
export interface LatencySweepPoint {
  /** The list the SM chases, in bytes. */
  bytes: number;
  /** Mean over GPUs, repeats and both accessor SMs. The line is drawn through these. */
  mean: number;
  /** The band: the median of the per-run 25th and 75th percentile of the hops. */
  p25: number;
  p75: number;
  /** The mean of the per-run median hop, which differs from `mean` where the hops are bimodal. */
  median: number;
}

/** Where the list the SM chases is placed. */
export type LatencySweepPlacement = 'own' | 'other' | 'default';

export const LATENCY_SWEEP_PLACEMENTS: readonly LatencySweepPlacement[] = [
  'own',
  'other',
  'default',
];

export interface LatencySweepSeries {
  placement: LatencySweepPlacement;
  points: readonly LatencySweepPoint[];
}

export interface RubinLatencySweepResult {
  test: 'latency-sweep';
  /** Converts cycles to nanoseconds: the measured SM clock of the run. */
  smClockMhz: number;
  /** Already subtracted from every value; given so a reader can put it back. */
  timerOverheadCycles: number;
  date: string;
  gpus: number;
  repeats: number;
  accessorSms: number;
  /** The L1 of one SM: a cache of the part, not a value this run measured. */
  l1Bytes: number;
  /** The L2 of one die. */
  l2DieBytes: number;
  /** The L2 of both dies together. */
  l2Bytes: number;
  /** What `cudaDevAttrL2CacheSize` reports: 126 of the 128 MiB. */
  l2AttrBytes: number;
  latencySweep: {
    series: readonly LatencySweepSeries[];
    /**
     * The first read of a line that is cached only in the other die's L2, from a test of its own
     * rather than from the sweep: one value, over lists of `fromBytes` to `toBytes`.
     */
    remoteL2: { cycles: number; fromBytes: number; toBytes: number; samples: number };
  };
}

function toSeries(placement: LatencySweepPlacement): LatencySweepSeries {
  const rows = data.series[placement];
  return {
    placement,
    points: rows.map(([bytes, mean, p25, p75, median]) => ({ bytes, mean, p25, p75, median })),
  };
}

/** The Rubin Latency Sweep page and the read-only API both read this one result. */
export const LATENCY_SWEEP_RESULT: RubinLatencySweepResult = {
  test: 'latency-sweep',
  smClockMhz: data.smClockMhz,
  timerOverheadCycles: data.timerOverheadCycles,
  date: data.date,
  gpus: data.gpus,
  repeats: data.repeats,
  accessorSms: data.accessorSms,
  l1Bytes: data.l1Bytes,
  l2DieBytes: data.l2DieBytes,
  l2Bytes: data.l2Bytes,
  l2AttrBytes: data.l2AttrBytes,
  latencySweep: {
    series: LATENCY_SWEEP_PLACEMENTS.map(toSeries),
    remoteL2: data.remoteL2,
  },
};

/** The plateau a placement reaches on the largest list, which the chart labels. */
export function latencySweepPlateau(placement: LatencySweepPlacement): LatencySweepPoint {
  const { points } = LATENCY_SWEEP_RESULT.latencySweep.series.find(
    (series) => series.placement === placement,
  )!;
  return points.at(-1)!;
}

/** The value at one list size, for the L1 and L2 labels. */
export function latencySweepAt(placement: LatencySweepPlacement, bytes: number): LatencySweepPoint {
  const { points } = LATENCY_SWEEP_RESULT.latencySweep.series.find(
    (series) => series.placement === placement,
  )!;
  return points.find((point) => point.bytes === bytes)!;
}
