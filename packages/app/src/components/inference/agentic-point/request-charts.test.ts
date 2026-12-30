import { describe, expect, it } from 'bun:test';

import type { TimeSeriesPoint } from '@/hooks/api/use-trace-server-metrics';

import { quantile } from './lognormal';
import {
  requestChartData,
  requestChartsForBrowser,
  requestRunFromWire,
  type RequestChartData,
  type RequestCharts,
  type RequestMetric,
  type RequestPercentile,
  type RequestRun,
  type RequestRunWire,
} from './request-charts';

interface TestRequest {
  cid?: number;
  phase?: 'warmup' | 'profiling';
  startUs?: number;
  endUs: number;
  ttftMs?: number | null;
  tpotMs?: number | null;
  isl?: number | null;
  osl?: number | null;
  cancelled?: boolean;
}

const S = 1e6;

function run(requests: TestRequest[], durationS = 1): RequestRun {
  const column = (value: (request: TestRequest) => number | null | undefined) =>
    Float64Array.from(requests, (request) => value(request) ?? Number.NaN);
  return {
    startNs: 1_790_000_000_000_000_000,
    durationS,
    phases: ['warmup', 'profiling'],
    columns: {
      cid: column((request) => request.cid ?? 0),
      phase: column((request) => (request.phase === 'warmup' ? 0 : 1)),
      startUs: column((request) => request.startUs ?? 0),
      endUs: column((request) => request.endUs),
      ttftMs: column((request) => request.ttftMs),
      tpotMs: column((request) => request.tpotMs),
      isl: column((request) => request.isl),
      osl: column((request) => request.osl),
      cancelled: column((request) => (request.cancelled ? 1 : 0)),
    },
  };
}

// Bun never finds two typed arrays with a NaN equal.
const plain = ({ columns, ...rest }: RequestRun) => ({
  ...rest,
  columns: Object.entries(columns).map(([field, column]) => [field, [...column]]),
});

const profiling = (requests: TestRequest[]) => requestChartData(run(requests)).phases.profiling;
const values = (points: TimeSeriesPoint[]) => points.map((point) => point.value);

// Deterministic Park-Miller PRNG so a failure reproduces. Every product stays below 2^53.
function prng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

function randomRequests(seed: number, count: number): TestRequest[] {
  const random = prng(seed);
  // Few distinct latencies and end times, so ties are common, and out-of-order ends.
  return Array.from({ length: count }, () => {
    const startUs = Math.floor(random() * count) * S;
    const latency = random() < 0.1 ? null : Math.floor(random() * 40) * (random() < 0.5 ? 25 : 1);
    return {
      startUs,
      endUs: startUs + Math.floor(random() * 90) * S,
      ttftMs: latency,
      tpotMs: latency === null ? null : latency / 10,
      isl: random() < 0.1 ? null : Math.floor(random() * 5000),
      cancelled: random() < 0.05,
    };
  });
}

function latencySamples(
  requests: TestRequest[],
  metric: RequestMetric,
): { t: number; ms: number }[] {
  return requests
    .filter((request) => !request.cancelled)
    .map((request) => ({
      t: request.endUs / S,
      ms:
        metric === 'e2e'
          ? (request.endUs - (request.startUs ?? 0)) / 1e3
          : ((metric === 'ttft' ? request.ttftMs : request.tpotMs) ?? 0),
    }))
    .filter(({ ms }) => ms > 0)
    .toSorted((a, b) => a.t - b.t);
}

function everyLine(charts: RequestCharts): TimeSeriesPoint[][] {
  return [
    ...(['interactivity', 'ttft', 'e2e'] as const).flatMap((metric) => {
      const { raw, p75, p90 } = charts.latency[metric];
      return [raw, p75.trend, p75.cumulative, p90.trend, p90.cumulative];
    }),
    ...Object.values(charts.lengthInFlight.isl),
    ...Object.values(charts.lengthInFlight.osl),
    ...Object.values(charts.uniqueTokensInFlight),
  ];
}

describe('request latency', () => {
  it('takes the percentile of the last 50 completions and of all of them so far', () => {
    const { ttft } = profiling(
      Array.from({ length: 60 }, (_, i) => ({ endUs: (60 - i) * S, ttftMs: (60 - i) * 100 })),
    ).latency;
    expect(ttft.count).toBe(60);
    expect(ttft.raw.at(-1)).toEqual({ t: 60, value: 6 });
    expect(ttft.p75.trend.at(-1)?.value).toBeCloseTo(4.775, 9);
    expect(ttft.p75.cumulative.at(-1)?.value).toBeCloseTo(4.525, 9);
  });

  it('inverts the TPOT percentile for interactivity', () => {
    const { interactivity } = profiling(
      [10, 20, 30].map((tpotMs, i) => ({ endUs: (i + 1) * S, tpotMs })),
    ).latency;
    expect(values(interactivity.raw)).toEqual([100, 50, 1000 / 30]);
    expect(values(interactivity.p90.cumulative)).toEqual([100, 1000 / 19, 1000 / 28]);
  });

  it('measures E2E latency from request start to request end', () => {
    const { e2e } = profiling([
      { startUs: 0.5 * S, endUs: 2 * S },
      { startUs: S, endUs: 4 * S },
    ]).latency;
    expect(e2e.raw).toEqual([
      { t: 2, value: 1.5 },
      { t: 4, value: 3 },
    ]);
  });

  it('leaves out cancelled, missing and zero samples', () => {
    const { ttft } = profiling([
      { endUs: S, ttftMs: 100 },
      { endUs: 2 * S, ttftMs: 300, cancelled: true },
      { endUs: 3 * S },
      { endUs: 4 * S, ttftMs: 0 },
    ]).latency;
    expect(ttft.count).toBe(1);
    expect(ttft.raw).toEqual([{ t: 1, value: 0.1 }]);
  });
});

describe('requests in flight', () => {
  it('averages input length over the requests in progress and over the last 30 seconds', () => {
    const { isl } = profiling([
      { endUs: 60 * S, isl: 100 },
      { startUs: 30 * S, endUs: 50 * S, isl: 300 },
      { endUs: 40 * S, isl: 9000, cancelled: true },
      { endUs: 40 * S },
    ]).lengthInFlight;
    expect(isl.raw).toEqual([
      { t: 0, value: 100 },
      { t: 30, value: 200 },
      { t: 50, value: 100 },
      { t: 60, value: 0 },
    ]);
    expect(isl.average).toEqual([
      { t: 0, value: 100 },
      { t: 30, value: 100 },
      { t: 50, value: 5000 / 30 },
      { t: 60, value: 5000 / 30 },
    ]);
  });

  it('counts one input length per conversation and frees it before the next request', () => {
    const { uniqueTokensInFlight } = profiling([
      { cid: 0, endUs: 2 * S, isl: 100 },
      { cid: 0, startUs: 2 * S, endUs: 4 * S, isl: 150 },
      { cid: 1, startUs: S, endUs: 3 * S, isl: 200 },
      { cid: 1, startUs: S, endUs: 3 * S, isl: 50 },
      { cid: 2, startUs: S, endUs: 9 * S, isl: 0 },
    ]);
    expect(uniqueTokensInFlight.raw).toEqual([
      { t: 0, value: 0 },
      { t: 0, value: 100 },
      { t: 1, value: 300 },
      { t: 1, value: 300 },
      { t: 2, value: 200 },
      { t: 2, value: 350 },
      { t: 3, value: 150 },
      { t: 3, value: 150 },
      { t: 4, value: 0 },
    ]);
    expect(uniqueTokensInFlight.cumulative).toEqual([
      { t: 0, value: 100 },
      { t: 1, value: 100 },
      { t: 2, value: 200 },
      { t: 3, value: 250 },
      { t: 4, value: 225 },
    ]);
  });

  it('counts completions from zero without cancelled requests', () => {
    expect(
      profiling([{ endUs: 4 * S }, { endUs: 2 * S }, { endUs: 3 * S, cancelled: true }]).completed,
    ).toEqual([
      { t: 0, value: 0 },
      { t: 2, value: 1 },
      { t: 4, value: 2 },
    ]);
    expect(profiling([{ endUs: S, cancelled: true }]).completed).toEqual([]);
  });
});

it('matches a plain recount of every window on random requests', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const requests = randomRequests(seed, 40 * seed);
    const charts = profiling(requests);
    for (const metric of ['interactivity', 'ttft', 'e2e'] as RequestMetric[]) {
      const samples = latencySamples(requests, metric);
      const over = (percentile: RequestPercentile, length: number) =>
        samples.map(({ t }, i) => {
          const window = samples.slice(Math.max(0, i + 1 - length), i + 1).map(({ ms }) => ms);
          const sorted = window.toSorted((a, b) => a - b);
          const ms = quantile(sorted, percentile === 'p75' ? 0.75 : 0.9);
          return { t, value: metric === 'interactivity' ? 1000 / ms : ms / 1000 };
        });
      for (const percentile of ['p75', 'p90'] as RequestPercentile[]) {
        const lines = charts.latency[metric][percentile];
        expect(lines.trend).toEqual(over(percentile, 50));
        expect(lines.cumulative).toEqual(over(percentile, samples.length));
      }
    }
    const inFlightAt = (t: number) => {
      const active = requests.filter(
        ({ startUs = 0, endUs, isl, cancelled }) =>
          !cancelled && typeof isl === 'number' && startUs <= t * S && endUs > t * S,
      );
      return active.length > 0 ? active.reduce((sum, { isl }) => sum + isl!, 0) / active.length : 0;
    };
    for (const { t, value } of charts.lengthInFlight.isl.raw) {
      expect(value).toBeCloseTo(inFlightAt(t), 9);
    }
    // The time before the first request counts as if that request were already running.
    const firstT = charts.lengthInFlight.isl.raw[0]!.t;
    for (const { t, value } of charts.lengthInFlight.isl.average) {
      const from = Math.max(0, t - 30);
      let sum = 0;
      for (let at = from; at < t; at++) sum += inFlightAt(Math.max(at, firstT));
      if (t > from) expect(value).toBeCloseTo(sum / (t - from), 6);
    }
  }
});

describe('phases', () => {
  const boundaryUs = 323_544_655;
  const lastUs = 3_930_392_094;

  it('keeps the first and final profiling completions at epoch scale (#440016)', () => {
    const wire = run(
      [
        { phase: 'warmup', startUs: boundaryUs - 1, endUs: boundaryUs, isl: 3 },
        { startUs: boundaryUs, endUs: boundaryUs + 1, isl: 7 },
        { startUs: lastUs - 1, endUs: lastUs, isl: 7 },
      ],
      (lastUs * 1e3 - 304) / 1e9,
    );
    const data = requestChartData(wire);
    expect(data.hasWarmup).toBe(true);
    expect(data.boundaryNs).toBe(wire.startNs + boundaryUs * 1e3);
    expect(data.phases.profiling.durationS).toBe((lastUs - boundaryUs) / S);
    expect(data.phases.profiling.completed).toEqual([
      { t: 0, value: 0 },
      { t: 1 / S, value: 1 },
      { t: (lastUs - boundaryUs) / S, value: 2 },
    ]);
    expect(data.phases.warmup?.durationS).toBe(boundaryUs / S);
    expect(data.phases.warmup?.lengths.isl).toMatchObject({ count: 1, percentiles: { p50: 3 } });
  });

  it('leaves a run without warmup whole and ignores a completion past its end', () => {
    const data = requestChartData(run([{ startUs: 5, endUs: S + 1 }]));
    expect(data).toMatchObject({ hasWarmup: false, boundaryNs: null });
    expect(data.phases.warmup).toBeUndefined();
    expect(data.phases.profiling.durationS).toBe(1);
  });
});

describe('requestChartsForBrowser', () => {
  const warmup: TestRequest[] = Array.from({ length: 1_500 }, (_, i) => ({
    phase: 'warmup',
    startUs: i * 10,
    endUs: i * 10 + 5_000,
    isl: 90_000,
  }));
  const measured = Array.from({ length: 23_457 }, (_, i) => ({
    cid: i % 3,
    startUs: S + i * 1_000,
    endUs: S + i * 1_000 + ((i * 7_919) % 90_001) + 1,
    ttftMs: ((i * 104_729) % 7_001) + 0.125,
    tpotMs: ((i * 1_299_709) % 97) + 1,
    isl: (i * 15_485_863) % 100_003,
    osl: i % 4 === 0 ? 0 : (i % 900) + 1,
    cancelled: i % 101 === 0,
  }));
  const longRun = run([...warmup, ...measured], 26);

  it('sends every request of a run of up to 20,000, missing values included', () => {
    const shortRun = run(randomRequests(1, 20_000), 26);
    const body = JSON.stringify(requestChartsForBrowser(shortRun));
    const wire = JSON.parse(body) as RequestRunWire;
    expect(wire.columns.ttftMs).toContain(null);
    expect(plain(requestRunFromWire(wire))).toEqual(plain(shortRun));
  });

  it('sends a longer run as at most 1,001 points per line that lie on the full lines', () => {
    const lines = requestChartsForBrowser(longRun) as RequestChartData;
    const full = requestChartData(longRun);
    expect(lines).not.toHaveProperty('columns');
    expect(lines).toMatchObject({ hasWarmup: true, boundaryNs: full.boundaryNs });
    for (const phase of ['warmup', 'profiling'] as const) {
      const [cut, whole] = [lines.phases[phase]!, full.phases[phase]!];
      expect(cut.durationS).toBe(whole.durationS);
      expect(cut.lengths).toEqual({ ...whole.lengths });
      const wholeLines = everyLine(whole);
      for (const [index, points] of everyLine(cut).entries()) {
        const all = wholeLines[index]!;
        expect(points.length).toBeLessThanOrEqual(1_001);
        expect(points.length).toBeGreaterThanOrEqual(Math.min(all.length, 500));
        if (all.length === 0) continue;
        const stride = Math.ceil(all.length / 1_000);
        const onLine = points.map((_point, i) => all[Math.min(i * stride, all.length - 1)]!);
        for (const [i, { t, value }] of onLine.entries()) {
          expect(points[i]!.t).toBeLessThanOrEqual(t);
          expect(points[i]!.t).toBeGreaterThan(t - 0.0011);
          expect(Math.abs(points[i]!.value - value)).toBeLessThanOrEqual(Math.abs(value) * 1e-6);
        }
        expect(onLine.at(-1)).toBe(all.at(-1)!);
      }
    }
    const completed = measured.filter(({ cancelled }) => !cancelled);
    const { profiling: charts } = lines.phases;
    expect(charts.completed.at(-1)?.value).toBe(completed.length);
    expect(charts.latency.ttft.count).toBe(completed.length);
    expect(charts.lengths.osl?.excluded).toBeGreaterThan(5_000);
  });
});
