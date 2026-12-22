import { at, entries, number, rows, text, type Bundle, type Json } from './bundle';
import type { ServingCell } from './serving';

export interface PowerSample {
  /** Seconds since the measurement window opened. */
  seconds: number;
  /** Head-node Unix clock of the scrape, in seconds. */
  unixSeconds: number;
  /** Total board power of every sampled GPU. */
  watts: number;
  /** Board power per GPU UUID, as InferenceX's `srt_bundle.py` recorded it. */
  perGpuWatts: Record<string, number>;
}

export interface ResultsEvidence {
  workloadHash: string | null;
  manifestHash: string;
  verified: boolean;
  engine: string | null;
  /** Runtime optimization keys the run configuration declared; absent on older History. */
  optimizations?: string[];
  /** Weight precision from the cell's InferenceX aggregate, such as `fp8`; absent before it was recorded. */
  precision?: string;
  mode: string | null;
  attempted: number | null;
  notStarted: number | null;
  latencies: number[] | null;
  clientP50?: number | null;
  powerValid: boolean | null;
  /**
   * Valid samples in the measurement window. The trace itself stays in the artifact
   * (`powerTrace`): at 1 Hz it outweighs every other History field together. Absent on
   * older History.
   */
  powerSamples?: number;
  peakPowerW: number | null;
  gpuMemoryMiB: number | null;
  warmupSeconds: number | null;
  failures: Record<'timeout' | 'oom' | 'engine' | 'transport' | 'other', number> | null;
}

type PowerBundle = Pick<Bundle, 'documents'>;

/** InferenceX's aggregate and window sidecars, when published, must not contradict the power document. */
const agreesPowerValid = (document: Json | undefined) => {
  const valid = at(document, 'power_valid');
  return valid === null || valid === true || valid === 1;
};

/**
 * A cell's measurement power phase, or null unless the cell is verified and complete and its power
 * document, that phase and every sidecar say the power is valid for every valid clip. The document
 * verdict must be `true`, as InferenceX's `video_artifacts.py` requires.
 */
export function cellPower(bundle: PowerBundle, cell: ServingCell): Json {
  const phase = at(cell.power, 'phases', 'measurement');
  return at(cell.cell, 'verified') === true &&
    at(cell.run, 'status') === 'complete' &&
    at(cell.power, 'valid') === true &&
    at(phase, 'valid') === true &&
    number(at(phase, 'valid_clips')) === number(at(cell.run, 'summary', 'valid')) &&
    agreesPowerValid(bundle.documents.get(`gpu/${cell.id}/aggregate.json`)) &&
    agreesPowerValid(
      bundle.documents.get(`gpu/${cell.id}/benchmark_concurrency_${cell.concurrency}.json`),
    )
    ? phase
    : null;
}

function perGpuWatts(sample: Json): Record<string, number> {
  const watts: Record<string, number> = {};
  for (const [uuid, value] of entries(at(sample, 'per_gpu_watts'))) {
    const reading = number(value);
    if (reading !== null && reading >= 0) watts[uuid] = reading;
  }
  return watts;
}

/** A cell's valid GPU power samples inside its measurement window; empty when its power is invalid. */
export function powerTrace(bundle: PowerBundle, cell: ServingCell): PowerSample[] {
  const start = number(at(cell.power, 'window', 'start_unix'));
  const end = number(at(cell.power, 'window', 'end_unix'));
  if (start === null || end === null) return [];
  if (cellPower(bundle, cell) === null) return [];
  return rows(at(cell.power, 'sample_series')).flatMap((sample) => {
    const time = number(at(sample, 'unix_seconds'));
    const watts = number(at(sample, 'aggregate_watts'));
    return at(sample, 'valid') === true &&
      time !== null &&
      time >= start &&
      time <= end &&
      watts !== null &&
      watts >= 0
      ? [{ seconds: time - start, unixSeconds: time, watts, perGpuWatts: perGpuWatts(sample) }]
      : [];
  });
}

export function resultsEvidence(
  bundle: Pick<Bundle, 'manifestSha256' | 'documents'>,
  cell: ServingCell,
): ResultsEvidence {
  const verified = at(cell.cell, 'verified') === true;
  const measured = rows(at(cell.run, 'records')).filter((r) => at(r, 'phase') === 'measurement');
  const valid = measured.filter(
    (r) => at(r, 'status') === 'succeeded' && at(r, 'media', 'valid') === true,
  );
  const latencies = valid.map((r) => number(at(r, 'submit_to_media_seconds')));
  const completeTimes =
    verified &&
    valid.length > 0 &&
    valid.length === number(at(cell.run, 'summary', 'valid')) &&
    latencies.every((n): n is number => n !== null && n > 0);
  const power = cellPower(bundle, cell);
  const precision = text(
    at(bundle.documents.get(`gpu/${cell.id}/aggregate.json`) ?? null, 'precision'),
  ).toLowerCase();
  const warmups = rows(at(cell.run, 'records')).filter((r) => at(r, 'phase') === 'warmup');
  const warmupTimes = warmups.map((r) => number(at(r, 'submit_to_media_seconds')));
  const failureRecords = measured.filter(
    (r) => at(r, 'attempted') === true && at(r, 'status') !== 'succeeded',
  );
  const categories: ResultsEvidence['failures'] = {
    timeout: 0,
    oom: 0,
    engine: 0,
    transport: 0,
    other: 0,
  };
  for (const record of failureRecords) {
    const category = text(at(record, 'failure_classification')) || text(at(record, 'error_type'));
    const key =
      category === 'timeout'
        ? 'timeout'
        : category === 'oom'
          ? 'oom'
          : category === 'engine_error'
            ? 'engine'
            : category === 'transport_error'
              ? 'transport'
              : 'other';
    categories[key]++;
  }
  return {
    workloadHash: text(at(cell.run, 'plan_sha256')) || null,
    manifestHash: bundle.manifestSha256,
    verified,
    engine:
      text(at(cell.run, 'configuration', 'runtime')) ||
      text(at(cell.spec, 'baseline', 'engine')) ||
      null,
    optimizations: [
      ...new Set(
        rows(at(cell.run, 'configuration', 'optimizations'))
          .map(text)
          .filter(Boolean),
      ),
    ].toSorted(),
    ...(precision ? { precision } : {}),
    mode:
      text(at(cell.run, 'plan', 'generation', 'mode')) ||
      text(at(cell.run, 'plan', 'mode')) ||
      null,
    attempted:
      number(at(cell.cell, 'completion', 'attempted')) ??
      (measured.length > 0 && measured.every((r) => typeof at(r, 'attempted') === 'boolean')
        ? measured.filter((r) => at(r, 'attempted') === true).length
        : null),
    notStarted: number(at(cell.run, 'summary', 'not_started')),
    latencies: completeTimes ? latencies.toSorted((a, b) => a - b) : null,
    clientP50: verified
      ? number(at(cell.run, 'serving', 'client_ready_latency_seconds', 'p50'))
      : null,
    powerValid:
      at(cell.power, 'valid') === null && at(cell.power, 'phases', 'measurement', 'valid') === null
        ? null
        : power !== null,
    powerSamples: powerTrace(bundle, cell).length,
    peakPowerW: number(at(power, 'aggregate', 'observed_peak_power_w')),
    gpuMemoryMiB: null,
    warmupSeconds:
      verified &&
      warmups.length > 0 &&
      warmups.every((r) => at(r, 'status') === 'succeeded') &&
      warmupTimes.every((n): n is number => n !== null && n >= 0)
        ? warmupTimes.reduce((a, b) => a + b, 0)
        : null,
    failures:
      measured.length > 0 && measured.every((r) => typeof at(r, 'attempted') === 'boolean')
        ? categories
        : null,
  };
}
