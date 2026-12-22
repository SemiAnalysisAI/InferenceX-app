export type ServerCounterStatus = 'verified' | 'mismatch' | 'missing' | 'unverified';

// Benchmark metrics are typed as numeric even though their JSON also contains
// strings and booleans. Validate the wire values before exposing them to charts.
export interface ServerEvidence {
  server_counter_status?: unknown;
  server_cache_available?: unknown;
  server_cache_incomplete?: number | null;
  server_metrics_ingest_version?: number | null;
  server_token_coverage_mismatch?: number | null;
  server_gpu_cache_hit_rate?: number | null;
  server_cpu_cache_hit_rate?: number | null;
  server_external_cache_hit_rate?: number | null;
}

export function counterStatus(m: ServerEvidence): ServerCounterStatus | undefined {
  const status = m.server_counter_status;
  if (
    status === 'verified' ||
    status === 'mismatch' ||
    status === 'missing' ||
    status === 'unverified'
  )
    return status;
  if (m.server_token_coverage_mismatch === 1) return 'mismatch';
  if (
    status !== undefined ||
    m.server_cache_available !== undefined ||
    (m.server_metrics_ingest_version !== undefined && m.server_metrics_ingest_version !== null)
  )
    return 'unverified';
  return undefined;
}

export function countersUnavailable(m: ServerEvidence): boolean {
  const status = counterStatus(m);
  return status !== undefined && status !== 'verified';
}

export function cacheUnavailable(m: ServerEvidence): boolean {
  if (m.server_cache_incomplete === 1) return true;
  const status = counterStatus(m);
  if (status === undefined) return false;
  const gpu = m.server_gpu_cache_hit_rate;
  const cpu = m.server_cpu_cache_hit_rate;
  const external = m.server_external_cache_hit_rate ?? cpu ?? 0;
  return (
    status !== 'verified' ||
    m.server_cache_available !== true ||
    typeof gpu !== 'number' ||
    !Number.isFinite(gpu) ||
    gpu < 0 ||
    gpu > 1 ||
    !Number.isFinite(external) ||
    external < 0 ||
    external > 1 ||
    (cpu !== undefined &&
      cpu !== null &&
      (!Number.isFinite(cpu) || cpu < 0 || cpu > 1 || cpu > external + 1e-9)) ||
    gpu + external > 1 + 1e-9
  );
}
