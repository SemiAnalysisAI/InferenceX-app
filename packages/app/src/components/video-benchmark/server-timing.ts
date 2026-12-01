import { at, number, text, type Json } from './bundle';

export const SERVER_STAGES = [
  ['server_ready_latency_seconds', 'server_ready_latency_seconds'],
  ['server_prequeue_seconds', 'prequeue_seconds'],
  ['queue_delay_seconds', 'queue_delay_seconds'],
  ['server_execution_seconds', 'execution_seconds'],
  ['server_postprocess_seconds', 'postprocess_seconds'],
] as const;

const nonnegative = (value: Json) => {
  const n = number(value);
  return n !== null && n >= 0 ? n : null;
};
const count = (value: Json) => {
  const n = nonnegative(value);
  return n !== null && Number.isSafeInteger(n) ? n : null;
};

export function timingDistribution(value: Json, validClips: Json) {
  const samples = count(at(value, 'sample_count'));
  const valid = count(at(value, 'valid_clip_count'));
  const missing = count(at(value, 'missing_count'));
  const values = at(value, 'values');
  if (
    samples === null ||
    valid === null ||
    missing === null ||
    valid !== validClips ||
    samples + missing !== valid ||
    !Array.isArray(values) ||
    values.length !== samples ||
    values.some((v) => nonnegative(v) === null)
  )
    return null;
  const complete = valid > 0 && missing === 0;
  return {
    samples,
    valid,
    missing,
    p50: complete ? nonnegative(at(value, 'p50')) : null,
    p90: complete && samples >= 10 ? nonnegative(at(value, 'p90')) : null,
    p95: complete && samples >= 20 ? nonnegative(at(value, 'p95')) : null,
  };
}

export function observedIntegers(value: Json, minimum: number): number[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const values = value.map(count);
  return values.every((n): n is number => n !== null && n >= minimum) ? [...new Set(values)] : null;
}

export function serverTimingSummary(run: Json, verified: boolean) {
  const serving = verified ? at(run, 'serving') : null;
  return {
    stages: SERVER_STAGES.map(([key]) =>
      timingDistribution(at(serving, key), at(run, 'summary', 'valid')),
    ),
    batchSizes: observedIntegers(at(serving, 'observed_batch_sizes'), 1),
    replicaIds: observedIntegers(at(serving, 'observed_replica_ids'), 0),
  };
}

export function requestServerTiming(record: Json, verified: boolean) {
  const timing = at(record, 'server_timings');
  if (
    !verified ||
    at(timing, 'schema_version') !== '1.0.0' ||
    at(timing, 'request_id') !== at(record, 'job_id') ||
    !['complete', 'partial'].includes(text(at(timing, 'status'))) ||
    !['request_id', 'instance_id', 'clock_id'].every((key) => text(at(timing, key))) ||
    at(timing, 'clock') !== 'time.monotonic_ns; same Linux boot and time namespace; nanoseconds'
  )
    return null;
  const stages = SERVER_STAGES.map(([, key]) => nonnegative(at(timing, key)));
  if (at(timing, 'status') === 'complete' && stages.some((value) => value === null)) return null;
  return {
    status: text(at(timing, 'status')),
    stages,
    batchSize: observedIntegers([at(timing, 'observed_batch_size')], 1)?.[0] ?? null,
    replicaId: observedIntegers([at(timing, 'replica_id')], 0)?.[0] ?? null,
    identity: ['request_id', 'instance_id', 'clock_id']
      .map((key) => text(at(timing, key)))
      .join(' / '),
  };
}
