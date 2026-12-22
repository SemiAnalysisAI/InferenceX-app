import {
  at,
  canonical,
  entries,
  generationDuration,
  number,
  ROLES,
  rows,
  text,
  type Bundle,
  type Json,
} from './bundle';
import { isNativeH3, servingCells } from './serving';
import { allocatedGpus } from './allocation';
import { nativeHardware } from './hardware';
import { powerLimitComparison } from './power-limit';
import { cellPower } from './results-evidence';

export type TradeoffBundle = Pick<Bundle, 'manifest' | 'result' | 'manifestSha256'> &
  Partial<Pick<Bundle, 'documents' | 'checksums' | 'ci'>>;
export type LatencyAxis = 'p90' | 'median';

const positive = (value: Json) => {
  const n = number(value);
  return n !== null && n > 0 ? n : null;
};

export function workloadInfo(plan: Json, identity: string, semantics: Json) {
  const workload = Object.fromEntries(
    entries(plan).filter(([key]) => !['plan_id', 'repetitions', 'warmup_runs'].includes(key)),
  );
  const generation = at(plan, 'generation');
  const cases = rows(at(plan, 'cases'));
  const completeWorkload =
    text(at(plan, 'model_id')) &&
    text(at(plan, 'model_revision')) &&
    ['width', 'height', 'fps', 'num_inference_steps'].every(
      (key) => positive(at(generation, key)) !== null,
    ) &&
    generationDuration(generation) !== null &&
    cases.length > 0 &&
    cases.every((item) => text(at(item, 'prompt')) && Number.isInteger(number(at(item, 'seed'))));
  const group = completeWorkload ? canonical({ plan: workload, semantics }) : `unknown:${identity}`;
  const workloadLabel = [
    `${number(at(generation, 'width')) ?? '?'} × ${number(at(generation, 'height')) ?? '?'}`,
    `${generationDuration(generation) ?? '?'} s`,
    `${number(at(generation, 'fps')) ?? '?'} fps`,
    `${number(at(generation, 'num_inference_steps')) ?? '?'} steps`,
    `${text(at(plan, 'model_id'))} @ ${text(at(plan, 'model_revision')).slice(0, 12)}`,
    `seed ${cases.map((item) => number(at(item, 'seed')) ?? '?').join(', ')}`,
    text(at(cases[0], 'prompt')).slice(0, 80),
  ].join(' · ');
  return {
    group,
    workloadLabel,
    workload,
    completeWorkload: Boolean(completeWorkload),
    model: text(at(plan, 'model_id')),
  };
}

export function measurementInfo(
  recordsInput: Json,
  completion: Json,
  measurement: Json,
  validStatus: boolean,
) {
  const records = rows(recordsInput).filter((r) => at(r, 'phase') === 'measurement');
  const valid = records.filter(
    (r) => at(r, 'status') === 'succeeded' && at(r, 'media', 'valid') === true,
  );
  const count = number(at(completion, 'valid'));
  const scheduled = number(at(completion, 'scheduled'));
  const accounted =
    count !== null && count === valid.length && scheduled !== null && scheduled >= count;
  const times = valid.map((r) => positive(at(r, 'submit_to_media_seconds')));
  const latencies =
    accounted && times.every((n): n is number => n !== null) ? times.sort((a, z) => a - z) : [];
  const durations = valid.map((r) => positive(at(r, 'media', 'video', 'duration_seconds')));
  const wall = positive(at(measurement, 'wall_seconds'));
  const secondsRate =
    accounted && validStatus && wall !== null && durations.every((n): n is number => n !== null)
      ? (durations.reduce((sum, n) => sum + n, 0) * 3600) / wall
      : null;
  return {
    latencies,
    wall,
    secondsRate,
    scheduled,
    valid: count,
    completed: number(at(completion, 'completed')),
    failed: number(at(completion, 'failed')),
  };
}

/**
 * The harness summary median stands in for the per-request population only when the
 * run recorded no client latency at all (srt-client records without timings).
 * A partially recorded population still yields nothing, never a fast subset.
 */
function summaryMedian(run: Json, complete: boolean): number | null {
  const records = rows(at(run, 'records')).filter((r) => at(r, 'phase') === 'measurement');
  if (
    !complete ||
    records.length === 0 ||
    records.some((r) => number(at(r, 'submit_to_media_seconds')) !== null)
  )
    return null;
  return positive(at(run, 'summary', 'latency_median_seconds'));
}

const energyPerClip = (document: Json) => {
  const normalization = at(document, 'energy_normalization');
  return normalization === null || normalization === 'clips';
};

function pairedTradeoffPoints(b: TradeoffBundle) {
  const result = b.result;
  if (
    at(result, 'schema_version') !== '1.0.0' ||
    at(result, 'bundle_type') !== 'h3_benchmark_result'
  )
    return [];
  return ROLES.map((role) => {
    const metrics = at(result, 'roles', role, 'metrics');
    const phase = at(result, 'roles', role, 'power', 'phases', 'measurement');
    const measurement = measurementInfo(
      at(result, 'roles', role, 'records'),
      at(metrics, 'completion'),
      at(metrics, 'measurement'),
      at(metrics, 'status') === 'valid',
    );
    const energy =
      at(phase, 'valid') === true
        ? positive(at(phase, 'aggregate', 'joules_per_valid_clip'))
        : null;
    const devices = rows(at(result, 'hardware', 'devices'));
    const limits = at(result, 'hardware', 'configured_power_limits', 'by_role', role);
    const powerLimit = powerLimitComparison(
      phase,
      at(limits, 'before'),
      at(limits, 'after'),
      at(result, 'hardware', 'gpu_uuids'),
      at(result, 'definitions', 'gpu_power', 'unit'),
    );
    return {
      id: `${b.manifestSha256}:${role}`,
      cellId: undefined,
      ...workloadInfo(at(result, 'workload', 'plan'), b.manifestSha256, {
        boundary: at(metrics, 'measurement', 'boundary'),
        mode: 'paired_serial',
      }),
      ...measurement,
      medianSeconds: null,
      samples: measurement.latencies.length,
      hardware: [...new Set(devices.map((d) => text(at(d, 'name'))).filter(Boolean))].join(', '),
      revision: text(at(result, 'execution', 'runtime', role, 'revision')),
      concurrency: number(at(metrics, 'measurement', 'concurrency')),
      allocated: positive(at(result, 'hardware', 'reserved_gpu_count')),
      participating: positive(at(result, 'hardware', 'selected_gpu_count')),
      replicas: positive(at(result, 'execution', 'deployment', 'replica_count')),
      energy,
      powerLimit,
      power: at(phase, 'valid') === true ? number(at(phase, 'aggregate', 'avg_power_w')) : null,
      server: at(result, 'workload', 'server'),
    };
  });
}
function servingTradeoffPoints(b: TradeoffBundle) {
  if (!b.documents || !b.checksums) return [];
  const documents = b.documents;
  const cells = servingCells({
    documents,
    checksums: b.checksums,
    manifest: b.manifest,
    ci: b.ci ?? null,
  });
  const native = isNativeH3(b.manifest);
  const allocated = allocatedGpus(b);
  return cells.map((item) => {
    const measurement = at(item.run, 'measurement');
    const server = at(item.spec, 'server');
    const mode = at(item.run, 'serving', 'mode');
    const boundary = at(measurement, 'boundary');
    const complete =
      at(item.cell, 'verified') === true &&
      at(item.job, 'measurement_verified') === true &&
      at(item.run, 'status') === 'complete';
    const metrics = measurementInfo(
      at(item.run, 'records'),
      at(item.run, 'summary'),
      measurement,
      complete,
    );
    const latencies = complete ? metrics.latencies : [];
    const median = native ? summaryMedian(item.run, complete) : null;
    const phase = cellPower({ documents }, item);
    const aggregate = native ? (documents.get(`gpu/${item.id}/aggregate.json`) ?? null) : null;
    const recordedHardware = native
      ? nativeHardware(b.ci ?? null, text(at(aggregate, 'cluster')))
      : '';
    const window = native
      ? (documents.get(`gpu/${item.id}/benchmark_concurrency_${item.concurrency}.json`) ?? null)
      : null;
    const uuids = rows(at(item.spec, 'gpu_uuids')).map(text).filter(Boolean);
    const devices = rows(at(item.job, 'roles', 'baseline', 'gpu_before', 'gpus')).filter((d) =>
      uuids.includes(text(at(d, 'uuid'))),
    );
    const info = workloadInfo(at(item.run, 'plan'), `${b.manifestSha256}:${item.id}`, {
      boundary,
      mode,
      server: Object.fromEntries(
        entries(server).filter(
          ([key]) =>
            ![
              'tp_size',
              'ulysses_degree',
              'encoder_parallel',
              'dit_cpu_offload',
              'attention_backend',
            ].includes(key),
        ),
      ),
    });
    return {
      id: `${b.manifestSha256}:${item.id}`,
      cellId: item.id,
      ...info,
      ...metrics,
      latencies,
      medianSeconds: median,
      // The summary median describes every valid clip, so that count is its sample size.
      samples: latencies.length > 0 ? latencies.length : median === null ? 0 : (metrics.valid ?? 0),
      completeWorkload:
        info.completeWorkload &&
        complete &&
        mode === 'closed_loop' &&
        boundary === 'submit_to_downloaded_media',
      hardware:
        [...new Set(devices.map((d) => text(at(d, 'name'))).filter(Boolean))].join(', ') ||
        recordedHardware,
      // The receipt's spec seals the served runtime; the client record names it only on the legacy path.
      revision:
        (native ? text(at(item.spec, 'baseline', 'revision')) : '') ||
        text(at(item.run, 'configuration', 'runtime_revision')),
      concurrency: item.concurrency,
      allocated,
      participating: uuids.length > 0 && new Set(uuids).size === uuids.length ? uuids.length : null,
      replicas: positive(at(b.result, 'execution', 'deployment', 'replica_count')),
      energy:
        energyPerClip(aggregate) && energyPerClip(window)
          ? positive(at(phase, 'aggregate', 'joules_per_valid_clip'))
          : null,
      power: number(at(phase, 'aggregate', 'avg_power_w')),
      powerLimit: powerLimitComparison(
        phase,
        at(item.job, 'roles', 'baseline', 'power_configuration_before'),
        at(item.job, 'roles', 'baseline', 'power_configuration_after'),
        at(item.spec, 'gpu_uuids'),
        at(item.power, 'semantics', 'power_unit'),
      ),
      server,
    };
  });
}

export type TradeoffPoint =
  | ReturnType<typeof pairedTradeoffPoints>[number]
  | ReturnType<typeof servingTradeoffPoints>[number];

export function tradeoffPoints(bundle: TradeoffBundle): TradeoffPoint[] {
  const serving = servingTradeoffPoints(bundle);
  return serving.length > 0 ? serving : pairedTradeoffPoints(bundle);
}

export function latencyValue(
  point: Pick<TradeoffPoint, 'latencies' | 'medianSeconds'>,
  axis: LatencyAxis,
): number | null {
  const a = point.latencies;
  if (axis === 'p90') return a.length >= 10 ? a[Math.ceil(a.length * 0.9) - 1] : null;
  if (a.length === 0) return point.medianSeconds;
  const middle = Math.floor(a.length / 2);
  return a.length % 2 ? a[middle] : (a[middle - 1] + a[middle]) / 2;
}
