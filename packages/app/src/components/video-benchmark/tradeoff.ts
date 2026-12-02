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
import { perGpuHour } from './metrics';
import { cellPower } from './results-evidence';
import { serverTimingSummary } from './server-timing';

export interface TradeoffRun {
  bundle: Pick<Bundle, 'manifest' | 'result' | 'manifestSha256'> &
    Partial<Pick<Bundle, 'documents' | 'checksums' | 'ci'>>;
  exportRun: string;
  artifact: string;
}
export type LatencyAxis = 'p90' | 'median';
export type EfficiencyAxis =
  | 'dollar'
  | 'clipsGpu'
  | 'secondsGpu'
  | 'clipsAllocatedGpu'
  | 'secondsAllocatedGpu'
  | 'energy';
export interface DeploymentCost {
  hourly: string;
  source: string;
  date: string;
}

const positive = (value: Json) => {
  const n = number(value);
  return n !== null && n > 0 ? n : null;
};

function workloadInfo(plan: Json, identity: string, semantics: Json) {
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
    modelRevision: text(at(plan, 'model_revision')),
  };
}

/** A run's measurement requests that delivered a valid clip. */
const validClips = (records: Json) =>
  rows(records).filter(
    (r) =>
      at(r, 'phase') === 'measurement' &&
      at(r, 'status') === 'succeeded' &&
      at(r, 'media', 'valid') === true,
  );

/** Decoded seconds of a run's valid measurement clips; null when one lacks its duration. */
export function validVideoSeconds(records: Json): number | null {
  const durations = validClips(records).map((r) =>
    positive(at(r, 'media', 'video', 'duration_seconds')),
  );
  return durations.every((n): n is number => n !== null)
    ? durations.reduce((sum, n) => sum + n, 0)
    : null;
}

/**
 * Valid clips, and their decoded seconds when every clip recorded one, over the seconds that
 * produced them. The hourly rates and every per-GPU rate divide these same counts.
 */
interface Throughput {
  clips: number;
  videoSeconds: number | null;
  seconds: number;
}

/** `throughput` per hour: valid clips (`rate`) and decoded video seconds (`secondsRate`). */
const perHour = (throughput: Throughput | null) => ({
  rate: throughput === null ? null : (throughput.clips * 3600) / throughput.seconds,
  secondsRate:
    throughput === null || throughput.videoSeconds === null
      ? null
      : (throughput.videoSeconds * 3600) / throughput.seconds,
});

function measurementInfo(
  recordsInput: Json,
  completion: Json,
  measurement: Json,
  validStatus: boolean,
) {
  const valid = validClips(recordsInput);
  const count = number(at(completion, 'valid'));
  const scheduled = number(at(completion, 'scheduled'));
  const accounted =
    count !== null && count === valid.length && scheduled !== null && scheduled >= count;
  const times = valid.map((r) => positive(at(r, 'submit_to_media_seconds')));
  const latencies =
    accounted && times.every((n): n is number => n !== null) ? times.sort((a, z) => a - z) : [];
  const wall = positive(at(measurement, 'wall_seconds'));
  const throughput: Throughput | null =
    accounted && wall !== null && validStatus
      ? { clips: count!, videoSeconds: validVideoSeconds(recordsInput), seconds: wall }
      : null;
  return {
    latencies,
    wall,
    throughput,
    ...perHour(throughput),
    scheduled,
    valid: count,
    completed: number(at(completion, 'completed')),
    failed: number(at(completion, 'failed')),
  };
}

/**
 * The harness summary stands in for the per-request population only when the
 * run recorded no client latency at all (srt-client records without timings).
 * A partially recorded population still yields nothing, never a fast subset.
 */
function summaryMetrics(run: Json, complete: boolean) {
  const records = rows(at(run, 'records')).filter((r) => at(r, 'phase') === 'measurement');
  if (
    !complete ||
    records.length === 0 ||
    records.some((r) => number(at(r, 'submit_to_media_seconds')) !== null)
  )
    return null;
  const perSecond = positive(at(run, 'summary', 'valid_clips_per_second'));
  // The summary records a rate, not counts: its clips per second are clips over one second.
  const throughput: Throughput | null =
    perSecond === null ? null : { clips: perSecond, videoSeconds: null, seconds: 1 };
  return { median: positive(at(run, 'summary', 'latency_median_seconds')), throughput };
}

const energyPerClip = (document: Json) => {
  const normalization = at(document, 'energy_normalization');
  return normalization === null || normalization === 'clips';
};

function pairedTradeoffPoints(run: TradeoffRun) {
  const b = run.bundle,
    result = b.result;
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
      role,
      cellId: undefined,
      run,
      ...workloadInfo(at(result, 'workload', 'plan'), b.manifestSha256, {
        boundary: at(metrics, 'measurement', 'boundary'),
        mode: 'paired_serial',
      }),
      ...measurement,
      medianSeconds: null,
      samples: measurement.latencies.length,
      sourceId: text(at(b.manifest, 'run_id')),
      hardware: [...new Set(devices.map((d) => text(at(d, 'name'))).filter(Boolean))].join(', '),
      revision: text(at(result, 'execution', 'runtime', role, 'revision')),
      concurrency: number(at(metrics, 'measurement', 'concurrency')),
      boundary: text(at(metrics, 'measurement', 'boundary')),
      allocated: positive(at(result, 'hardware', 'reserved_gpu_count')),
      participating: positive(at(result, 'hardware', 'selected_gpu_count')),
      replicas: positive(at(result, 'execution', 'deployment', 'replica_count')),
      energy,
      powerLimit,
      timing: serverTimingSummary(null, false),
      power: at(phase, 'valid') === true ? number(at(phase, 'aggregate', 'avg_power_w')) : null,
      powerWindow: at(phase, 'valid') === true ? number(at(phase, 'duration_seconds')) : null,
      server: at(result, 'workload', 'server'),
      fidelity: at(result, 'paired_fidelity'),
      policy: at(result, 'policy'),
    };
  });
}
function servingTradeoffPoints(run: TradeoffRun) {
  const b = run.bundle;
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
    const summary = native ? summaryMetrics(item.run, complete) : null;
    const throughput = metrics.throughput ?? summary?.throughput ?? null;
    const latencies = complete ? metrics.latencies : [];
    const median = summary?.median ?? null;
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
      role: 'serving' as const,
      run,
      ...info,
      ...metrics,
      latencies,
      medianSeconds: median,
      throughput,
      ...perHour(throughput),
      // The summary median describes every valid clip, so that count is its sample size.
      samples: latencies.length > 0 ? latencies.length : median === null ? 0 : (metrics.valid ?? 0),
      completeWorkload:
        info.completeWorkload &&
        complete &&
        mode === 'closed_loop' &&
        boundary === 'submit_to_downloaded_media',
      sourceId: text(at(b.manifest, 'run_id')),
      hardware:
        [...new Set(devices.map((d) => text(at(d, 'name'))).filter(Boolean))].join(', ') ||
        recordedHardware,
      // The receipt's spec seals the served runtime; the client record names it only on the legacy path.
      revision:
        (native ? text(at(item.spec, 'baseline', 'revision')) : '') ||
        text(at(item.run, 'configuration', 'runtime_revision')),
      concurrency: item.concurrency,
      boundary: text(boundary),
      allocated,
      participating: uuids.length > 0 && new Set(uuids).size === uuids.length ? uuids.length : null,
      replicas: positive(at(b.result, 'execution', 'deployment', 'replica_count')),
      energy:
        energyPerClip(aggregate) && energyPerClip(window)
          ? positive(at(phase, 'aggregate', 'joules_per_valid_clip'))
          : null,
      power: number(at(phase, 'aggregate', 'avg_power_w')),
      powerWindow: number(at(phase, 'duration_seconds')),
      powerLimit: powerLimitComparison(
        phase,
        at(item.job, 'roles', 'baseline', 'power_configuration_before'),
        at(item.job, 'roles', 'baseline', 'power_configuration_after'),
        at(item.spec, 'gpu_uuids'),
        at(item.power, 'semantics', 'power_unit'),
      ),
      server,
      timing: serverTimingSummary(item.run, complete),
      fidelity: null,
      policy: at(item.spec, 'policy'),
    };
  });
}

export type TradeoffPoint =
  | ReturnType<typeof pairedTradeoffPoints>[number]
  | ReturnType<typeof servingTradeoffPoints>[number];

export function tradeoffPoints(run: TradeoffRun): TradeoffPoint[] {
  const serving = servingTradeoffPoints(run);
  return serving.length > 0 ? serving : pairedTradeoffPoints(run);
}

export function tradeoffCurves<T extends TradeoffPoint & { x: number; y: number }>(
  points: T[],
): Record<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const p of points) {
    if (!p.hardware || !p.revision) continue;
    const key = canonical({
      workload: p.group,
      hardware: p.hardware,
      revision: p.revision,
      role: p.role,
      allocated: p.allocated,
      participating: p.participating,
      server: p.server,
      enforcedPowerLimitWatts: p.powerLimit?.watts ?? null,
    });
    const group = groups.get(key);
    if (group) group.push(p);
    else groups.set(key, [p]);
  }
  return Object.fromEntries(
    [...groups.values()].flatMap((group, index) => {
      const curve = group.toSorted((a, b) => a.x - b.x);
      return curve.length > 1 ? [[`curve-${index}`, curve]] : [];
    }),
  );
}

export function latencyValue(point: TradeoffPoint, axis: LatencyAxis): number | null {
  const a = point.latencies;
  if (axis === 'p90') return a.length >= 10 ? a[Math.ceil(a.length * 0.9) - 1] : null;
  if (a.length === 0) return point.medianSeconds;
  const middle = Math.floor(a.length / 2);
  return a.length % 2 ? a[middle] : (a[middle - 1] + a[middle]) / 2;
}
export function costValue(cost?: DeploymentCost): number | null {
  if (!cost || !cost.source.trim() || !/^\d{4}-\d{2}-\d{2}$/u.test(cost.date)) return null;
  const date = new Date(`${cost.date}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== cost.date)
    return null;
  const n = Number(cost.hourly);
  return Number.isFinite(n) && n > 0 ? n : null;
}
export function efficiencyValue(
  point: TradeoffPoint,
  axis: EfficiencyAxis,
  cost?: DeploymentCost,
): number | null {
  let value: number | null = null;
  if (axis === 'dollar') {
    const hourly = costValue(cost);
    if (point.rate !== null && hourly !== null) value = point.rate / hourly;
  }
  const gpuCount =
    axis === 'clipsAllocatedGpu' || axis === 'secondsAllocatedGpu'
      ? point.allocated
      : point.participating;
  const { throughput } = point;
  if (axis === 'clipsGpu' || axis === 'clipsAllocatedGpu')
    value = perGpuHour(throughput?.clips, throughput?.seconds, gpuCount);
  if (axis === 'secondsGpu' || axis === 'secondsAllocatedGpu')
    value = perGpuHour(throughput?.videoSeconds, throughput?.seconds, gpuCount);
  if (axis === 'energy' && point.energy !== null) value = 3600000 / point.energy;
  return value !== null && Number.isFinite(value) ? value : null;
}
