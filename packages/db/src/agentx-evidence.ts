export type AgentxCounterStatus = 'verified' | 'missing' | 'mismatch' | 'unverified';
export interface AgentxEvidence {
  status: AgentxCounterStatus;
  cacheAvailable: boolean;
}

const positive = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const fraction = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

export const responseKeys = [
  'server_response_prompt_tokens',
  'server_response_generation_tokens',
  'server_response_requests',
] as const;

// Legacy gauge-only rows can lack all three fields. A stated request
// population with neither measured token axis cannot support a profile.
export function invalidPopulation(m: Record<string, unknown>) {
  if (
    positive(m.total_requests_completed) &&
    (m.mean_input_tokens ?? null) === null &&
    (m.mean_output_tokens_actual ?? null) === null
  )
    return true;
  return [m.total_requests_completed, m.mean_input_tokens, m.mean_output_tokens_actual].some(
    (n) => typeof n === 'number' && !positive(n),
  );
}

/** Distinct from the service counters. Never return a partial triplet. */
export function responseUsage(m: Record<string, unknown>) {
  if (m.server_trace_identity_mismatch === 1 || invalidPopulation(m)) return;
  const [prompt, generation, count] = responseKeys.map((key) => m[key]);
  if (
    !positive(count) ||
    count !== m.total_requests_completed ||
    typeof prompt !== 'number' ||
    prompt < 0 ||
    typeof generation !== 'number' ||
    generation < 0 ||
    ![count, prompt, generation].every(Number.isSafeInteger)
  )
    return;
  return {
    server_response_prompt_tokens: prompt,
    server_response_generation_tokens: generation,
    server_response_requests: count,
  };
}

// Old producers also wrote server_cache_hit_rate_source (including
// "trace_counters"). It is not proof that the evidence rollout reached a row.
const evidenceMarkers = [
  'server_metrics_ingest_version',
  'server_counter_pair_verified',
  'server_counter_status',
  'server_cache_available',
  'server_cache_tiers_verified',
  'server_cache_incomplete',
  'server_token_coverage_mismatch',
  'server_mixed_window',
  'server_trace_identity_mismatch',
  'server_profile_invalid',
  'server_request_histogram_verified',
  'server_warmup_requests_excluded',
  ...responseKeys,
];

/** Read compatibility only. Never use an unmarked observation to verify a scrape.
 * A partial rollout or an explicit rejection must stay on the evidence path. */
export function isLegacyAgentxRead(m: Record<string, unknown>): boolean {
  return (
    !invalidPopulation(m) &&
    ((positive(m.total_requests_completed) &&
      positive(m.mean_input_tokens) &&
      positive(m.mean_output_tokens_actual)) ||
      (positive(m.total_prompt_tokens) && positive(m.total_generation_tokens))) &&
    !evidenceMarkers.some((key) => key in m)
  );
}

/** A rejected scrape may have left an earlier corroborated pair intact.
 * Compare the stored pair itself. Client counts are never substitute counters. */
export function agentxEvidence(m: Record<string, unknown>): AgentxEvidence {
  if (m.server_trace_identity_mismatch === 1 || m.server_mixed_window === 1)
    return { status: 'mismatch', cacheAvailable: false };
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
  if (m.server_metrics_ingest_version !== 1 || m.server_counter_pair_verified !== 1)
    return { status: 'unverified', cacheAvailable: false };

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

// Older TRT split runs used the sum of prefill and decode as the headline.
// Only the decode pool can retain the working set after handoff.
export function publicKvPool(
  framework: string | undefined,
  disagg: boolean | undefined,
  metrics: Record<string, unknown>,
) {
  const pool =
    disagg && /^(?:dynamo-)?trt(?:llm)?$/iu.test(framework ?? '')
      ? metrics.kv_cache_pool_decode_tokens
      : metrics.kv_cache_pool_tokens;
  return positive(pool) ? pool : null;
}

/** Shape only the public read. Keep the observations for reprocessing. */
export function publicServerEvidence<
  T extends {
    benchmark_type: string;
    metrics: Record<string, number>;
    framework?: string;
    disagg?: boolean;
  },
>(row: T): T {
  if (row.benchmark_type !== 'agentic_traces') return row;
  const metrics = { ...row.metrics };
  delete metrics.server_phase_fingerprint;
  delete metrics.server_phase_response_errors;
  delete metrics.server_phase_request_errors;
  delete metrics.server_phase_cancellations;
  const pool = publicKvPool(row.framework, row.disagg, metrics);
  if (pool === null) delete metrics.kv_cache_pool_tokens;
  else metrics.kv_cache_pool_tokens = pool;
  // An absent status selects the pre-rollout reader in the app. Do not stamp
  // retained producer totals or cache rates as a verified counter pair.
  if (isLegacyAgentxRead(metrics)) return { ...row, metrics };
  // An old producer could report both server totals but no client means.
  // Preserve that observation only on the benchmark wire. Never extend
  // isLegacyAgentxRead: traces, percentiles and pricing must remain blocked.
  if (
    positive(metrics.total_requests_completed) &&
    Number.isSafeInteger(metrics.total_requests_completed) &&
    (metrics.mean_input_tokens ?? null) === null &&
    (metrics.mean_output_tokens_actual ?? null) === null &&
    positive(metrics.total_prompt_tokens) &&
    positive(metrics.total_generation_tokens) &&
    !evidenceMarkers.some((key) => key in metrics) &&
    !('server_phase_fingerprint' in row.metrics) &&
    !('server_phase_cancellations' in row.metrics) &&
    !('server_phase_response_errors' in row.metrics) &&
    !('server_phase_request_errors' in row.metrics)
  ) {
    delete metrics.gpu_kv_cache_usage_pct;
    Object.assign(metrics, {
      server_profile_invalid: 1,
      server_counter_status: 'missing',
      server_cache_available: false,
      server_cache_incomplete: 1,
    });
    return { ...row, metrics };
  }
  const { status, cacheAvailable } = agentxEvidence(metrics);
  if (invalidPopulation(metrics)) metrics.server_profile_invalid = 1;
  if (metrics.server_trace_identity_mismatch === 1 || metrics.server_profile_invalid === 1) {
    delete metrics.gpu_kv_cache_usage_pct;
    delete metrics.server_counter_pair_verified;
  }
  if (!responseUsage(metrics)) for (const key of responseKeys) delete metrics[key];
  if (status !== 'verified') {
    delete metrics.server_counter_pair_verified;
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
