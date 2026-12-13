import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Chart,
  trainium3Number,
  trainium3Table,
  type Trainium3Derivation,
  type Trainium3Row,
} from '../dataset';
import data from './data.json';

export const POWER_PRECISIONS = ['bf16', 'fp8-double-row', 'mxfp8', 'mxfp4'] as const;
export type PowerPrecision = (typeof POWER_PRECISIONS)[number];

export const POWER_SCOPES = ['one-neuroncore', 'eight-neuroncores'] as const;
export type PowerScope = (typeof POWER_SCOPES)[number];

export const POWER_CLOCKS = ['2400mhz', '2000mhz'] as const;
export type PowerClock = (typeof POWER_CLOCKS)[number];

/** What 100% is: the TensorE peak at each run's own clock, or at the 2.4 GHz reference clock. */
export const POWER_SCALES = ['own-clock', 'reference-clock'] as const;
export type PowerScale = (typeof POWER_SCALES)[number];

/** The plotted column of each quantity on each scale. */
export const POWER_COLUMNS = {
  'own-clock': { utilization: 'utilization_pct', allowed: 'allowed_pct' },
  'reference-clock': { utilization: 'utilization_ref_pct', allowed: 'allowed_ref_pct' },
} as const satisfies Record<PowerScale, { utilization: string; allowed: string }>;

/**
 * For about 1.5 s after a start the driver's level still includes idle time; upstream sets its
 * y range from 2 s for this reason (plot_mfu.py:76).
 */
export const POWER_LEVEL_SETTLED_FROM_S = 2;

export function powerRunKey(precision: PowerPrecision, scope: PowerScope, clock: PowerClock) {
  return `${precision}_${scope}_${clock}`;
}

const dataset = parseTrainium3Dataset(data);
const referenceValue = (key: string): number => {
  const reference = dataset.charts[0].references.find((candidate) => candidate.key === key);
  if (!reference) throw new Error(`Trainium3 power throttling: no reference ${key}`);
  return reference.value;
};

/** A duty of 1 is the TensorE peak: 2 K M FLOPs in every clock cycle (upstream modes.py:11-13). */
const PEAK_DUTY = referenceValue('tensor_engine_peak');
/** The sysfs throttle level of an unthrottled, always-busy NeuronCore. */
const FULL_RATE_LEVEL = referenceValue('full_rate');
/** The TensorE clock whose peak is 100% in the published figure (plot_mfu.py --ref-clock-ghz). */
export const POWER_REFERENCE_CLOCK_GHZ = referenceValue('reference_clock');

/**
 * The percentages every chart of this view plots, from a mean duty and throttle level
 * (plot_mfu.py:50-51, 92-97). `teClockGhz` is the run's measured TensorE clock.
 */
export function powerPercentages(duty: number, level255: number, teClockGhz: number) {
  const clockShare = teClockGhz / POWER_REFERENCE_CLOCK_GHZ;
  const utilization = (duty / PEAK_DUTY) * 100;
  const allowed = (level255 / FULL_RATE_LEVEL) * 100;
  return {
    utilization_pct: utilization,
    allowed_pct: allowed,
    utilization_ref_pct: utilization * clockShare,
    allowed_ref_pct: allowed * clockShare,
  };
}

const overviewRow: Trainium3Derivation['row'] = (row) => {
  const number = (column: string) => trainium3Number(row, column)!;
  // report.py:33-36 and 52-57: the clock to 0.01 GHz, then the peak of modes.py:11-13.
  const clockGhz = Math.round(number('te_clock_ghz') * 100) / 100;
  const peakTflops = (number('neuroncores') * 2 * number('k') * number('m') * clockGhz) / 1e3;
  return {
    ...powerPercentages(number('duty'), number('level_255'), number('te_clock_ghz')),
    clock_ghz: clockGhz,
    peak_tflops: peakTflops,
    host_utilization_pct: (number('host_tflops') / peakTflops) * 100,
    // Throughput against the same number of NeuronCores each running alone (report.py:57).
    scaling_vs_one_neuroncore_pct:
      (number('host_tflops') / (number('neuroncores') * number('one_neuroncore_host_tflops'))) *
      100,
  };
};

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  overview: {
    metrics: [
      { key: 'utilization_pct', unit: '%' },
      { key: 'allowed_pct', unit: '%' },
      { key: 'utilization_ref_pct', unit: '%' },
      { key: 'allowed_ref_pct', unit: '%' },
      { key: 'host_utilization_pct', unit: '%' },
    ],
    row: overviewRow,
  },
};

/** The sixteen-run summary: the power-throttling view and the read-only API both read this. */
export const POWER_THROTTLING_RESULT = buildTrainium3Result(dataset, DERIVATIONS);

export interface PowerProbeSource {
  source: string;
  kMin: number;
  kMax: number;
  n: number;
  sharePct: number;
  events: number;
}

/** The one profiled execution on runtime core 0 near the end of a run. */
export interface PowerProbe {
  /** Seconds into the run at which the probe started. */
  startS: number;
  durationS: number;
  /** Time-weighted throttle level over the probe, as a share of full rate. */
  levelMeanPct: number;
  /** The sources the profiler named, by their share of the probe. */
  sources: readonly PowerProbeSource[];
}

export interface PowerRun {
  key: string;
  precision: PowerPrecision;
  scope: PowerScope;
  clock: PowerClock;
  /** The run's overview row: measured means and the derived percentages. */
  row: Trainium3Row;
  probe: PowerProbe;
}

const probes = new Map(
  trainium3Table(POWER_THROTTLING_RESULT, 'probes').rows.map((row) => [String(row.run), row]),
);
const probeSources = trainium3Table(POWER_THROTTLING_RESULT, 'probe_sources').rows;

/** The sixteen runs in bar order: precision, then clock, then scope. */
export const POWER_RUNS: readonly PowerRun[] = POWER_PRECISIONS.flatMap((precision) =>
  POWER_CLOCKS.flatMap((clock) =>
    POWER_SCOPES.map((scope) => {
      const key = powerRunKey(precision, scope, clock);
      const row = trainium3Chart(POWER_THROTTLING_RESULT, 'overview')
        .series.find((series) => series.key === `${scope}_${clock}`)
        ?.rows.find((candidate) => candidate.run === key);
      const probe = probes.get(key);
      if (!row || !probe) throw new Error(`Trainium3 power throttling: no run ${key}`);
      return {
        key,
        precision,
        scope,
        clock,
        row,
        probe: {
          startS: trainium3Number(probe, 'start_s')!,
          durationS: trainium3Number(probe, 'duration_ms')! / 1000,
          levelMeanPct: trainium3Number(probe, 'level_mean')! * 100,
          sources: probeSources
            .filter((source) => source.run === key)
            .map((source) => ({
              source: String(source.source),
              kMin: trainium3Number(source, 'k_min')!,
              kMax: trainium3Number(source, 'k_max')!,
              n: trainium3Number(source, 'n')!,
              sharePct: trainium3Number(source, 'share_pct')!,
              events: trainium3Number(source, 'events')!,
            })),
        },
      };
    }),
  ),
);

const runsByKey = new Map(POWER_RUNS.map((run) => [run.key, run]));

/** A run by key; throws for an unknown key so a typo cannot select nothing. */
export function powerRun(key: string): PowerRun {
  const run = runsByKey.get(key);
  if (!run) throw new Error(`Trainium3 power throttling: no run ${key}`);
  return run;
}

/** Each profile's TensorE clock to 0.01 GHz, as the counters measured it (report.py:33-36). */
export const POWER_CLOCK_GHZ = Object.fromEntries(
  POWER_CLOCKS.map((clock) => [
    clock,
    trainium3Number(powerRun(powerRunKey('bf16', 'one-neuroncore', clock)).row, 'clock_ghz')!,
  ]),
) as Record<PowerClock, number>;

/**
 * The ceiling of the 2.0 GHz profile on the 2.4 GHz scale: a NeuronCore that streams a matmul
 * column in every cycle of a 2.0 GHz clock reaches this share of the 2.4 GHz peak.
 */
export const POWER_CLOCK_CEILING_REF_PCT =
  (POWER_CLOCK_GHZ['2000mhz'] / POWER_REFERENCE_CLOCK_GHZ) * 100;
