import { deriveAgentxCounters } from './agentx-counters';
import { deriveAgentxKvCapacity } from './agentx-server-metrics';
import type { BenchmarkParams } from './benchmark-mapper';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function endpointRoles(row: Record<string, unknown>): Record<string, string> {
  const endpoints = new Map<string, string>();
  const metadata = object(row.server_metrics_metadata);
  if (metadata.version === 1) {
    for (const [key, role] of Object.entries(object(metadata.endpoint_roles))) {
      if (typeof role === 'string') endpoints.set(key, role);
    }
  } else {
    // Older vLLM exports encode the role and URL in each engine's source id.
    const sources = object(row.server_metrics).sources;
    if (Array.isArray(sources)) {
      for (const source of sources) {
        const { id, role } = object(source);
        if (typeof id !== 'string' || (role !== 'prefill' && role !== 'decode')) continue;
        const host = id
          .split('|')[1]
          ?.replace(/^https?:\/\//iu, '')
          .split('/')[0];
        if (!host) continue;
        const previous = endpoints.get(host);
        endpoints.set(host, previous && previous !== role ? 'unknown' : role);
      }
    }
  }
  return Object.fromEntries([...endpoints].filter(([key]) => !key.includes('***')));
}

/**
 * Derive before the benchmark upsert, not only while linking a new trace. Replaying
 * an old run must repair the headline even when its multi-GB trace is already linked.
 */
export function applyAgentxScrape(
  point: Pick<BenchmarkParams, 'config' | 'benchmarkType' | 'metrics'>,
  raw: Record<string, unknown>,
  csv: Buffer,
): void {
  if (point.benchmarkType !== 'agentic_traces') return;
  const { metrics, config } = point;
  const exact = object(object(object(raw.request_metrics).tokens).input).total;
  const client =
    typeof exact === 'number'
      ? exact
      : (metrics.mean_input_tokens ?? 0) * (metrics.total_requests_completed ?? 0);
  const roles = endpointRoles(raw);
  const values = deriveAgentxCounters({
    csv,
    framework: config.framework,
    disagg: config.disagg,
    clientPromptTokens: client > 0 ? client : undefined,
    endpointRoles: roles,
  });
  // A CSV can be the only capacity source (e.g. TRT-LLM without worker logs).
  const pools = deriveAgentxKvCapacity(config, [], { scrapeCsv: csv, endpointRoles: roles });
  if (Object.keys(pools).length > 0) Object.assign(metrics, pools, { server_kv_ingest_version: 1 });
  if (Object.keys(values).length === 0) return;
  // Missing keys preserve legacy-only metrics. Explicit null means the scrape
  // disproves the old value (for example, only half the prefill ranks reported).
  for (const [key, value] of Object.entries(values)) {
    if (value === null) delete metrics[key];
    else if (value !== undefined) metrics[key] = value;
  }
  metrics.server_metrics_ingest_version = 1;
  if ('server_gpu_cache_hit_rate' in values) {
    if (!('server_cpu_cache_hit_rate' in values)) delete metrics.server_cpu_cache_hit_rate;
    if (!('server_external_cache_hit_rate' in values))
      delete metrics.server_external_cache_hit_rate;
    if (values.server_gpu_cache_hit_rate === null) {
      metrics.server_cache_incomplete = 1;
    } else {
      Object.assign(metrics, { server_cache_hit_rate_source: 'trace_counters' });
    }
  }
}
