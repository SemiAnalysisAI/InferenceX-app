export type AgentxCounterStatus = 'verified' | 'missing' | 'mismatch' | 'unverified';
export interface AgentxEvidence {
  status: AgentxCounterStatus;
  cacheAvailable: boolean;
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const fraction = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

/** A rejected scrape may have left an earlier corroborated pair intact.
 * Compare the stored pair itself. Client counts are never substitute counters. */
export function agentxEvidence(m: Record<string, unknown>): AgentxEvidence {
  const n = m.total_requests_completed;
  const input = m.mean_input_tokens;
  const output = m.mean_output_tokens_actual;
  const prompt = m.total_prompt_tokens;
  const generation = m.total_generation_tokens;
  if (
    !positive(n) ||
    !positive(input) ||
    !positive(output) ||
    !positive(prompt) ||
    !positive(generation) ||
    !positive(n * input) ||
    !positive(n * output)
  )
    return { status: 'missing', cacheAvailable: false };
  if (
    Math.abs(prompt - n * input) > n * input * 0.05 ||
    Math.abs(generation - n * output) > n * output * 0.05
  )
    return { status: 'mismatch', cacheAvailable: false };
  if (m.server_metrics_ingest_version !== 1) return { status: 'unverified', cacheAvailable: false };

  const local = m.server_gpu_cache_hit_rate;
  const host = m.server_cpu_cache_hit_rate;
  const external = m.server_external_cache_hit_rate ?? host ?? 0;
  const cacheAvailable =
    m.server_cache_hit_rate_source === 'trace_counters' &&
    !m.server_cache_incomplete &&
    fraction(local) &&
    fraction(external) &&
    (host === null || host === undefined || (fraction(host) && host <= external + 1e-9)) &&
    local + external <= 1 + 1e-9;
  return { status: 'verified', cacheAvailable };
}

/** Shape only the public read. Keep the observations for reprocessing. */
export function publicServerEvidence<
  T extends { benchmark_type: string; metrics: Record<string, number> },
>(row: T): T {
  if (row.benchmark_type !== 'agentic_traces') return row;
  const { status, cacheAvailable } = agentxEvidence(row.metrics);
  const metrics = { ...row.metrics };
  if (status !== 'verified') {
    delete metrics.total_prompt_tokens;
    delete metrics.total_generation_tokens;
  }
  if (!cacheAvailable) {
    delete metrics.server_gpu_cache_hit_rate;
    delete metrics.server_cpu_cache_hit_rate;
    delete metrics.server_external_cache_hit_rate;
    delete metrics.server_cache_hit_rate_source;
    delete metrics.server_cache_tiers_verified;
    metrics.server_cache_incomplete = 1;
  }
  Object.assign(metrics, { server_counter_status: status, server_cache_available: cacheAvailable });
  return { ...row, metrics };
}
