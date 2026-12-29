import type { TimeSeriesPoint } from '@/hooks/api/use-trace-server-metrics';

import { quantile, summarizeDistribution, type DistributionSummary } from './lognormal';
import type { StagePhase } from './phase-slice';
import { runningQuantile } from './running-quantile';

/** Part of the stored copies' key: raise it when the numbers, the shape or the limits change. */
export const REQUEST_CHARTS_VERSION = 1;
const MAX_REQUESTS_IN_BROWSER = 20_000;
const LONG_RUN_SAMPLES = 1_000;
const LONG_RUN_DIGITS = 7;

const ROLLING_REQUESTS = 50;
const TRAILING_SECONDS = 30;

export type RequestMetric = 'interactivity' | 'ttft' | 'e2e';
export type RequestPercentile = 'p75' | 'p90';
type SequenceMetric = 'isl' | 'osl';

type RequestColumns<Column = Float64Array> = Record<
  'cid' | 'phase' | 'startUs' | 'endUs' | 'ttftMs' | 'tpotMs' | 'cancelled' | SequenceMetric,
  Column
>;

/** Every request of a run, one array per field. A missing value is NaN, or null in JSON. */
export interface RequestRun<Column = Float64Array> {
  startNs: number;
  durationS: number;
  phases: string[];
  columns: RequestColumns<Column>;
}
export type RequestRunWire = RequestRun<(number | null)[]>;

interface PercentileLines {
  trend: TimeSeriesPoint[];
  cumulative: TimeSeriesPoint[];
}

interface RequestLatency extends Record<RequestPercentile, PercentileLines> {
  count: number;
  raw: TimeSeriesPoint[];
}

interface InFlight {
  raw: TimeSeriesPoint[];
  average: TimeSeriesPoint[];
}

/** What the request cards draw for one phase. */
export interface RequestCharts {
  durationS: number;
  lengths: Record<SequenceMetric, DistributionSummary | null>;
  lengthInFlight: Record<SequenceMetric, InFlight>;
  latency: Record<RequestMetric, RequestLatency>;
  completed: TimeSeriesPoint[];
  uniqueTokensInFlight: InFlight & { cumulative: TimeSeriesPoint[] };
}

export interface RequestChartData {
  hasWarmup: boolean;
  /** Absolute time profiling starts, null unless the run has both phases. */
  boundaryNs: number | null;
  phases: { profiling: RequestCharts; warmup?: RequestCharts };
}

/** Computes each property when it is first read. `JSON.stringify` reads them all. */
function lazy<T extends object>(compute: { [K in keyof T]: () => T[K] }): T {
  const result = {} as T;
  for (const key of Object.keys(compute) as (keyof T)[]) {
    Object.defineProperty(result, key, {
      configurable: true,
      enumerable: true,
      get() {
        const value = compute[key]();
        Object.defineProperty(result, key, { enumerable: true, value });
        return value;
      },
    });
  }
  return result;
}

/** One phase: its requests as indices into the run's columns, and the time it starts. */
interface PhaseRequests extends RequestColumns {
  originUs: number;
  byStart: Uint32Array;
  byEnd: Uint32Array;
}

export function evenlySpaced(count: number, maxSamples: number): number[] {
  const stride = Math.max(1, Math.ceil(count / maxSamples));
  const indices = Array.from({ length: Math.ceil(count / stride) }, (_, i) => i * stride);
  if (count > 0 && indices.at(-1) !== count - 1) indices.push(count - 1);
  return indices;
}

function requestLatency(
  { startUs, endUs, ttftMs, tpotMs, cancelled, originUs, byEnd }: PhaseRequests,
  metric: RequestMetric,
  maxSamples: number,
): RequestLatency {
  const t = new Float64Array(byEnd.length);
  const latencies = new Float64Array(byEnd.length);
  let count = 0;
  for (const i of byEnd) {
    const latencyMs =
      metric === 'e2e'
        ? (endUs[i]! - startUs[i]!) / 1e3
        : (metric === 'ttft' ? ttftMs : tpotMs)[i]!;
    if (cancelled[i] || !(latencyMs > 0)) continue;
    t[count] = (endUs[i]! - originUs) / 1e6;
    latencies[count] = latencyMs;
    count += 1;
  }
  const kept = evenlySpaced(count, maxSamples);
  const point = (i: number, latencyMs: number): TimeSeriesPoint => ({
    t: t[i]!,
    value: metric === 'interactivity' ? 1000 / latencyMs : latencyMs / 1000,
  });
  const lines = (q: number): PercentileLines => {
    const latencySoFar = runningQuantile(q, count);
    let next = 0;
    return {
      trend: kept.map((i) =>
        point(i, quantile(latencies.slice(Math.max(0, i + 1 - ROLLING_REQUESTS), i + 1).sort(), q)),
      ),
      cumulative: kept.map((i) => {
        while (next < i) latencySoFar(latencies[next++]!);
        return point(i, latencySoFar(latencies[next++]!));
      }),
    };
  };
  return lazy({
    count: () => count,
    raw: () => kept.map((i) => point(i, latencies[i]!)),
    p75: () => lines(0.75),
    p90: () => lines(0.9),
  });
}

function completedRequests(
  { endUs, cancelled, originUs, byEnd }: PhaseRequests,
  maxSamples: number,
): TimeSeriesPoint[] {
  const completed = byEnd.filter((i) => !cancelled[i]);
  if (completed.length === 0) return [];
  return [
    { t: 0, value: 0 },
    ...evenlySpaced(completed.length, maxSamples).map((i) => ({
      t: (endUs[completed[i]!]! - originUs) / 1e6,
      value: i + 1,
    })),
  ];
}

/** A value that holds from each time until the next one. */
class Steps {
  count = 0;
  private readonly t: Float64Array;
  private readonly value: Float64Array;

  constructor(capacity: number) {
    this.t = new Float64Array(capacity);
    this.value = new Float64Array(capacity);
  }

  push(us: number, value: number): void {
    this.t[this.count] = us / 1e6;
    this.value[this.count] = value;
    this.count += 1;
  }

  raw(maxSamples: number): TimeSeriesPoint[] {
    return evenlySpaced(this.count, maxSamples).map((i) => ({
      t: this.t[i]!,
      value: this.value[i]!,
    }));
  }

  /** The average over the seconds before each sample. */
  trailingAverage(maxSamples: number): TimeSeriesPoint[] {
    const { t, value } = this;
    const area = this.areaSince(0);
    let left = 0;
    return evenlySpaced(this.count, maxSamples).map((i) => {
      const from = Math.max(0, t[i]! - TRAILING_SECONDS);
      while (left < i && t[left + 1]! <= from) left += 1;
      const areaBefore =
        from <= t[0]! ? value[0]! * from : area[left]! + value[left]! * (from - t[left]!);
      const span = t[i]! - from;
      return { t: t[i]!, value: span > 0 ? (area[i]! - areaBefore) / span : value[i]! };
    });
  }

  /** The average since the first step. */
  runningAverage(maxSamples: number): TimeSeriesPoint[] {
    const { t, value } = this;
    const area = this.areaSince(t[0]!);
    const lastAtTime = Uint32Array.from({ length: this.count }, (_, i) => i).filter(
      (i) => i === this.count - 1 || t[i + 1] !== t[i],
    );
    return evenlySpaced(lastAtTime.length, maxSamples).map((at) => {
      const i = lastAtTime[at]!;
      const span = t[i]! - t[0]!;
      return { t: t[i]!, value: span > 0 ? area[i]! / span : value[i]! };
    });
  }

  private areaSince(origin: number): Float64Array {
    const { t, value } = this;
    const area = new Float64Array(this.count);
    if (this.count > 0) area[0] = value[0]! * (t[0]! - origin);
    for (let i = 1; i < this.count; i++) {
      area[i] = area[i - 1]! + value[i - 1]! * (t[i]! - t[i - 1]!);
    }
    return area;
  }
}

function lengthInFlight(
  requests: PhaseRequests,
  metric: SequenceMetric,
  maxSamples: number,
): InFlight {
  const { startUs, endUs, cancelled, originUs } = requests;
  const tokens = requests[metric];
  const counted = (i: number) => !cancelled[i] && tokens[i]! >= 0 && endUs[i]! >= startUs[i]!;
  const starts = requests.byStart.filter(counted);
  const ends = requests.byEnd.filter(counted);
  const steps = new Steps(starts.length + ends.length);
  let tokensInFlight = 0;
  let nextStart = 0;
  let nextEnd = 0;
  while (nextEnd < ends.length) {
    const us = Math.min(startUs[starts[nextStart]!] ?? Infinity, endUs[ends[nextEnd]!]!);
    for (; startUs[starts[nextStart]!] === us; nextStart++) {
      tokensInFlight += tokens[starts[nextStart]!]!;
    }
    for (; endUs[ends[nextEnd]!] === us; nextEnd++) tokensInFlight -= tokens[ends[nextEnd]!]!;
    const inFlight = nextStart - nextEnd;
    steps.push(us - originUs, inFlight > 0 ? tokensInFlight / inFlight : 0);
  }
  return { raw: steps.raw(maxSamples), average: steps.trailingAverage(maxSamples) };
}

function uniqueTokensInFlight(
  { cid, startUs, endUs, isl, originUs, byStart, byEnd }: PhaseRequests,
  maxSamples: number,
): RequestCharts['uniqueTokensInFlight'] {
  const starts = byStart.filter((i) => isl[i]! > 0);
  const ends = byEnd.filter((i) => isl[i]! > 0);
  const steps = new Steps(1 + starts.length + ends.length);
  if (starts.length > 0) steps.push(0, 0);
  const active = new Float64Array(1 + cid.reduce((highest, id) => Math.max(highest, id), -1));
  let total = 0;
  let nextStart = 0;
  for (const ending of ends) {
    for (; startUs[starts[nextStart]!]! < endUs[ending]!; nextStart++) {
      const starting = starts[nextStart]!;
      const grown = Math.max(active[cid[starting]!]!, isl[starting]!);
      total += grown - active[cid[starting]!]!;
      active[cid[starting]!] = grown;
      steps.push(startUs[starting]! - originUs, total);
    }
    total -= active[cid[ending]!]!;
    active[cid[ending]!] = 0;
    steps.push(endUs[ending]! - originUs, total);
  }
  return {
    raw: steps.raw(maxSamples),
    average: steps.trailingAverage(maxSamples),
    cumulative: steps.runningAverage(maxSamples),
  };
}

function requestCharts(
  columns: RequestColumns,
  inPhase: Uint32Array,
  originUs: number,
  durationS: number,
  maxSamples: number,
): RequestCharts {
  const inOrder = (us: Float64Array) => inPhase.toSorted((a, b) => us[a]! - us[b]! || a - b);
  const requests: PhaseRequests = {
    ...columns,
    originUs,
    byStart: inOrder(columns.startUs),
    byEnd: inOrder(columns.endUs),
  };
  const lengths = (metric: SequenceMetric) =>
    summarizeDistribution(
      Float64Array.from(inPhase, (i) => columns[metric][i]!).filter(Number.isFinite),
    );
  return lazy({
    durationS: () => durationS,
    lengths: () => lazy({ isl: () => lengths('isl'), osl: () => lengths('osl') }),
    lengthInFlight: () =>
      lazy({
        isl: () => lengthInFlight(requests, 'isl', maxSamples),
        osl: () => lengthInFlight(requests, 'osl', maxSamples),
      }),
    latency: () =>
      lazy({
        interactivity: () => requestLatency(requests, 'interactivity', maxSamples),
        ttft: () => requestLatency(requests, 'ttft', maxSamples),
        e2e: () => requestLatency(requests, 'e2e', maxSamples),
      }),
    completed: () => completedRequests(requests, maxSamples),
    uniqueTokensInFlight: () => uniqueTokensInFlight(requests, maxSamples),
  });
}

export function requestChartData(run: RequestRun, maxSamples = Infinity): RequestChartData {
  const { phase, startUs, endUs } = run.columns;
  const profilingPhase = run.phases.indexOf('profiling');
  // Offsets are rounded to microseconds, but durationS is not. Include a rounded final completion
  // without admitting later data.
  const endNs = run.durationS * 1e9;
  let lastNs = endNs;
  let hasWarmup = false;
  let boundaryUs = Infinity;
  for (let i = 0; i < phase.length; i++) {
    if (phase[i] !== profilingPhase) hasWarmup = true;
    else if (startUs[i]! < boundaryUs) boundaryUs = startUs[i]!;
    const requestEndNs = endUs[i]! * 1e3;
    if (requestEndNs > lastNs && requestEndNs <= endNs + 500) lastNs = requestEndNs;
  }
  const split = hasWarmup && boundaryUs !== Infinity;

  const charts = (stage: StagePhase): RequestCharts => {
    const all = Uint32Array.from(startUs, (_, i) => i);
    if (!split) return requestCharts(run.columns, all, 0, lastNs / 1e9, maxSamples);
    if (stage === 'warmup') {
      const before = all.filter((i) => startUs[i]! < boundaryUs);
      return requestCharts(run.columns, before, 0, boundaryUs / 1e6, maxSamples);
    }
    const after = all.filter((i) => startUs[i]! >= boundaryUs);
    const durationS = Math.max(1, (lastNs - boundaryUs * 1e3) / 1e9);
    return requestCharts(run.columns, after, boundaryUs, durationS, maxSamples);
  };
  return {
    hasWarmup,
    // Offsets stay relative until here. Adding epoch nanoseconds and subtracting them again can
    // round the boundary past the first profiling request.
    boundaryNs: split ? run.startNs + boundaryUs * 1e3 : null,
    phases: lazy({
      profiling: () => charts('profiling'),
      ...(hasWarmup && { warmup: () => charts('warmup') }),
    }),
  };
}

const mapColumns = <From, To>(
  columns: RequestColumns<From>,
  convert: (column: From) => To,
): RequestColumns<To> =>
  Object.fromEntries(
    Object.entries(columns).map(([field, column]) => [field, convert(column)]),
  ) as RequestColumns<To>;

export const requestRunFromWire = (wire: RequestRunWire): RequestRun => ({
  ...wire,
  columns: mapColumns(wire.columns, (column) =>
    Float64Array.from(column, (value) => value ?? Number.NaN),
  ),
});

/**
 * What the point page downloads: every request of a short run, or the lines of a long run's charts.
 * All 2.5 million requests of one run are 57 MB compressed and took a browser 2.8 GB of memory.
 */
export function requestChartsForBrowser({
  startNs,
  durationS,
  phases,
  columns,
}: RequestRun): RequestRunWire | RequestChartData {
  if (columns.cid.length <= MAX_REQUESTS_IN_BROWSER) {
    return { startNs, durationS, phases, columns: mapColumns(columns, (column) => [...column]) };
  }
  const charts = requestChartData({ startNs, durationS, phases, columns }, LONG_RUN_SAMPLES);
  const lines = JSON.stringify(charts, (key, value: unknown) => {
    if (typeof value !== 'number') return value;
    // Rounded up, the last completion would lie past the end of the chart, out of reach of hover.
    if (key === 't') return Math.floor(value * 1e3) / 1e3;
    return key === 'value' ? Number(value.toPrecision(LONG_RUN_DIGITS)) : value;
  });
  return JSON.parse(lines) as RequestChartData;
}
