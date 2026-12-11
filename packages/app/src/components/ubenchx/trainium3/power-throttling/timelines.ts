import {
  buildTrainium3Result,
  parseTrainium3Dataset,
  trainium3Number,
  type Trainium3Derivation,
  type Trainium3Result,
} from '../dataset';
import { POWER_THROTTLING_RESULT, powerPercentages, powerRun } from './result';
import data from './timelines.json';

const CORES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7];

/** The sampler reads sysfs every 0.5 s (upstream README.md:310-311, SAMPLE_S=0.5). */
export const POWER_SAMPLE_INTERVAL_S = 0.5;
/**
 * For about 1.5 s after a start the driver's level still includes idle time; upstream sets its
 * y range from 2 s for this reason (plot_mfu.py:76).
 */
export const POWER_LEVEL_SETTLED_FROM_S = 2;

const timelineRow: Trainium3Derivation['row'] = (row, series) => {
  const run = powerRun(series.key);
  const number = (column: string) => trainium3Number(row, column)!;
  const summary = (column: string) => trainium3Number(run.row, column)!;
  // One NeuronCore: only runtime core 0 runs. Eight NeuronCores: all eight.
  const running = CORES.slice(0, summary('neuroncores'));
  const duties = running.map((core) => number(`core_${core}_duty`));
  const levels = running.map((core) => number(`core_${core}_level_255`));
  const tflops = running.reduce((sum, core) => sum + number(`core_${core}_tflops`), 0);
  const time = number('time_s');
  const windowTo = summary('window_to_s');
  const eight = run.scope === 'eight-neuroncores';
  return {
    ...powerPercentages(number('duty'), number('level_255'), summary('te_clock_ghz')),
    // The spread over the running NeuronCores of the same sweep.
    utilization_min_pct: powerPercentages(Math.min(...duties), 0, 0).utilization_pct,
    utilization_max_pct: powerPercentages(Math.max(...duties), 0, 0).utilization_pct,
    level_min_255: Math.min(...levels),
    level_max_255: Math.max(...levels),
    tflops,
    // The same throughput per running NeuronCore, so one NeuronCore and the chip share an axis.
    tflops_per_neuroncore: tflops / running.length,
    // The samples the overview bar averages: 90 s to the probe for eight NeuronCores
    // (plot_mfu.py:48, 92), 3 s to the probe inclusive for one (parse.py:167).
    in_average: time >= summary('window_from_s') && (eight ? time < windowTo : time <= windowTo),
    // From here runtime core 0 pauses for the profiler probe and its sysfs level goes stale.
    probe_active: eight ? time >= windowTo : time > windowTo,
    // The kernel started inside this sampling interval, so the sample is partly idle time.
    partial_interval: !eight && time < POWER_SAMPLE_INTERVAL_S,
    level_settling: time < POWER_LEVEL_SETTLED_FROM_S,
  };
};

const DERIVATIONS: Record<string, Trainium3Derivation> = {
  timeline: {
    metrics: [
      { key: 'utilization_pct', unit: '%' },
      { key: 'allowed_pct', unit: '%' },
      { key: 'utilization_ref_pct', unit: '%' },
      { key: 'allowed_ref_pct', unit: '%' },
      { key: 'tflops', unit: 'TFLOP/s' },
      { key: 'tflops_per_neuroncore', unit: 'TFLOP/s' },
    ],
    row: timelineRow,
  },
};

/**
 * Every sysfs sample of the sixteen runs. About 0.7 MB, so the page loads this module with
 * `import()` after its first paint; the read-only API imports it statically.
 */
export const POWER_THROTTLING_TIMELINES = buildTrainium3Result(
  parseTrainium3Dataset(data),
  DERIVATIONS,
);

/** The summary and the timelines as one result: what `test=power-throttling` returns. */
export const POWER_THROTTLING_FULL_RESULT: Trainium3Result = {
  ...POWER_THROTTLING_RESULT,
  charts: [...POWER_THROTTLING_RESULT.charts, ...POWER_THROTTLING_TIMELINES.charts],
};
