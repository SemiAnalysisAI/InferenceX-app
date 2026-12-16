import { agrees, deriveAgentxCounters } from './agentx-counters';
import { correctAgentxResponseUsage, readAgentxResponseUsage } from './agentx-response-usage';
import { deriveAgentxKvCapacity } from './agentx-server-metrics';
import { parseScrapeCsv, sumStat } from './agentx-server-metrics/scrape';
import type { BenchmarkParams } from './benchmark-mapper';

const matches = (n: number | null | undefined, expected: number | undefined) =>
  expected !== undefined && typeof n === 'number' && agrees(n, expected);
const mismatch = (n: number | null | undefined, expected: number | undefined) =>
  expected !== undefined && typeof n === 'number' && !agrees(n, expected);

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

/** Independent coverage checks, never replacements for missing server counters. */
export function clientCoverage(raw: Record<string, unknown>, metrics: Record<string, number>) {
  const tokens = object(object(raw.request_metrics).tokens);
  function count(key: string, mean: string) {
    const exact = object(tokens[key]).total;
    const n =
      typeof exact === 'number'
        ? exact
        : (metrics[mean] ?? 0) * (metrics.total_requests_completed ?? 0);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  return {
    clientPromptTokens: count('input', 'mean_input_tokens'),
    clientGenerationTokens: count('output_actual', 'mean_output_tokens_actual'),
    endpointRoles: endpointRoles(raw),
  };
}

/**
 * Derive before the benchmark upsert, not only while linking a new trace. Replaying
 * an old run must repair the headline even when its multi-GB trace is already linked.
 */
export function applyAgentxScrape(
  point: Pick<BenchmarkParams, 'config' | 'benchmarkType' | 'metrics'>,
  raw: Record<string, unknown>,
  csv: Buffer,
) {
  if (point.benchmarkType !== 'agentic_traces') return;
  const { metrics, config } = point;
  const coverage = clientCoverage(raw, metrics);
  const values = deriveAgentxCounters({
    csv,
    framework: config.framework,
    disagg: config.disagg,
    ...coverage,
  });
  // A CSV can be the only capacity source (e.g. TRT-LLM without worker logs).
  const pools = deriveAgentxKvCapacity(config, [], {
    scrapeCsv: csv,
    endpointRoles: coverage.endpointRoles,
  });
  if (Object.keys(pools).length > 0) Object.assign(metrics, pools, { server_kv_ingest_version: 1 });
  if (Object.keys(values).length === 0) return;
  // A profiling-window difference is evidence to investigate, not a scale
  // factor. Do not replace an independently corroborated pair with a partial
  // capture, or splice two unrelated observations into one apparent repair.
  const { clientPromptTokens: input, clientGenerationTokens: output } = coverage;
  const oldPair =
    matches(metrics.total_prompt_tokens, input) && matches(metrics.total_generation_tokens, output);
  const nextIn =
    values.total_prompt_tokens === undefined
      ? metrics.total_prompt_tokens
      : values.total_prompt_tokens;
  const nextOut =
    values.total_generation_tokens === undefined
      ? metrics.total_generation_tokens
      : values.total_generation_tokens;
  // Unidentified P/D workers intentionally emit no totals. Their explicit
  // rejection still permits independent, exact frontend histogram recovery.
  const rejected =
    values.server_token_coverage_mismatch === 1 ||
    mismatch(nextIn, input) ||
    mismatch(nextOut, output);
  // Keep the measured pair before applying the legacy preservation guard.
  // A response-usage investigation must never validate a producer fallback.
  const candidate =
    rejected &&
    !oldPair &&
    input &&
    output &&
    typeof values.total_prompt_tokens === 'number' &&
    values.total_prompt_tokens > input &&
    typeof values.total_generation_tokens === 'number' &&
    values.total_generation_tokens > output
      ? {
          csvPromptTokens: values.total_prompt_tokens,
          csvGenerationTokens: values.total_generation_tokens,
          clientPromptTokens: input,
          clientGenerationTokens: output,
          completed: metrics.total_requests_completed,
        }
      : undefined;
  if (rejected) {
    // Never stamp cache data from a rejected window as a fresh measurement.
    metrics.server_token_coverage_mismatch = 1;
    delete values.server_cache_tiers_verified;
    values.server_gpu_cache_hit_rate = null;
    values.server_cpu_cache_hit_rate = null;
    values.server_external_cache_hit_rate = null;
  }
  if (oldPair && (!matches(nextIn, input) || !matches(nextOut, output))) {
    delete values.total_prompt_tokens;
    delete values.total_generation_tokens;
  } else if (
    rejected &&
    metrics.total_prompt_tokens !== undefined &&
    metrics.total_generation_tokens !== undefined
  ) {
    // Preserve the legacy observation for unresolved windows. Never invent
    // server totals on a raw-only result from the client denominator.
    delete values.total_prompt_tokens;
    delete values.total_generation_tokens;
  }
  // Missing keys preserve legacy-only metrics. Explicit null means the scrape
  // disproves the old value (for example, only half the prefill ranks reported).
  for (const [key, value] of Object.entries(values)) {
    if (value === null) delete metrics[key];
    else if (value !== undefined) metrics[key] = value;
  }
  metrics.server_metrics_ingest_version = 1;
  if (
    'server_gpu_cache_hit_rate' in values ||
    'server_external_cache_hit_rate' in values ||
    'server_cpu_cache_hit_rate' in values
  ) {
    if (!('server_gpu_cache_hit_rate' in values)) delete metrics.server_gpu_cache_hit_rate;
    if (!('server_cpu_cache_hit_rate' in values)) delete metrics.server_cpu_cache_hit_rate;
    if (!('server_external_cache_hit_rate' in values))
      delete metrics.server_external_cache_hit_rate;
    if (values.server_gpu_cache_hit_rate === null) {
      delete metrics.server_cache_hit_rate_source;
      metrics.server_cache_incomplete = 1;
    } else {
      Object.assign(metrics, { server_cache_hit_rate_source: 'trace_counters' });
    }
  }
  if (rejected && !oldPair && input && output && metrics.total_requests_completed) {
    // Only request-level histograms with complete event counts and both
    // exact token sums qualify. Never mix two families or infer a cache rate.
    const scrape = parseScrapeCsv(csv.toString('utf8'));
    const completed = metrics.total_requests_completed;
    const pairs = [
      ['dynamo_frontend_input_sequence_tokens', 'dynamo_frontend_output_sequence_tokens'],
    ];
    if (!config.disagg)
      pairs.push(['vllm:request_prompt_tokens', 'vllm:request_generation_tokens']);
    for (const pair of pairs) {
      const [prompt, generation] = pair.map((name) => {
        const rows = scrape.get(name);
        if (
          !rows?.length ||
          !rows.every((r) => r.stats.count !== undefined && r.stats.sum !== undefined) ||
          sumStat(scrape, name, undefined, ['count']) !== completed
        )
          return null;
        return sumStat(scrape, name, undefined, ['sum']);
      });
      if (prompt === Math.round(input) && generation === Math.round(output)) {
        Object.assign(metrics, {
          total_prompt_tokens: prompt,
          total_generation_tokens: generation,
          server_request_histogram_verified: 1,
        });
        delete metrics.server_token_coverage_mismatch;
        return;
      }
    }
  }
  return candidate;
}

/** The response usage is server-reported, not the client tokenizer estimate.
 * Never subtract a guessed warmup amount or reuse mixed-window cache rates. */
export async function recoverAgentxProfile(
  metrics: Record<string, number>,
  candidate: NonNullable<ReturnType<typeof applyAgentxScrape>>,
  lines: AsyncIterable<string> | Iterable<string>,
) {
  const usage = await readAgentxResponseUsage(lines);
  const pair = correctAgentxResponseUsage(usage, candidate);
  if (!pair || !usage) return;
  Object.assign(metrics, pair, { server_warmup_requests_excluded: usage.warmup.count });
  delete metrics.server_token_coverage_mismatch;
}
