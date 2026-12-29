import type { PointMeta, TraceServerMetrics } from '@/hooks/api/use-trace-server-metrics';
import { combinedCacheHit, engineCacheHit, isKvOffloadEnabled } from '@/lib/benchmarks/kv-offload';
import { frameworkFamily } from '@/lib/catalog/framework-family';

import { offloadTypeLabel } from '@/components/inference/utils/runtime-metadata-labels';

import { counterAvailability, traceBlockReason } from './counter-availability';

const tokenCount = (value: number | undefined): value is number =>
  value !== undefined && Number.isSafeInteger(value) && value >= 0;

export type PromptSources = TraceServerMetrics['promptTokensBySource'];

// A verified run summary does not upgrade older worker charts. Use the selected
// chart's own tier evidence, including explicitly measured zero-valued buckets.
export function combinedChartCache(meta: PointMeta, sources?: PromptSources) {
  return (
    isKvOffloadEnabled(meta) &&
    frameworkFamily(meta.framework) === 'trt' &&
    !['gpu', 'CPU offload', 'remote', 'connector'].some(
      (tier) => sources?.[`cache hit (${tier})`]?.length,
    )
  );
}

// The same denominator as the cumulative source chart, not a claim about all requests.
// A missing bucket can mean the counter was never exported; do not manufacture a zero.
function sourceShares(sources: PromptSources | undefined, atom: boolean) {
  if (!sources) return {};
  const totals = Object.fromEntries(
    Object.entries(sources)
      .filter(([, points]) => points.length > 0)
      .map(([name, points]) => [name, points.reduce((sum, point) => sum + point.value, 0)]),
  );
  const total = Object.values(totals).reduce((sum, value) => sum + value, 0);
  if (!(total > 0)) return {};
  const share = (count: number | undefined) => (count === undefined ? undefined : count / total);
  // Older ATOM charts stored LMCache counters under the CPU bucket. They
  // establish external reuse, not the memory tier that served it.
  const host = totals['cache hit (CPU offload)'];
  return {
    chip: share(totals.local_cache_hit ?? totals['cache hit (HBM)'] ?? totals['cache hit (gpu)']),
    external: share(
      totals.external_kv_transfer ?? totals['cache hit (LMCache)'] ?? (atom ? host : undefined),
    ),
    cpu: atom ? undefined : share(host),
  };
}

// Versioned counters and sampled source shares have different denominators.
// Never fill a missing profiling rate with a full-trace share.
function profilingRates(meta: PointMeta) {
  const family = frameworkFamily(meta.framework);
  const host =
    family === 'sglang' ||
    family === 'tokenspeed' ||
    ((family === 'trt' || family === 'vllm') && meta.server_cache_tiers_verified === 1);
  const local = meta.server_gpu_cache_hit_rate ?? null;
  const cpu = host ? (meta.server_cpu_cache_hit_rate ?? null) : null;
  const external = meta.server_external_cache_hit_rate ?? null;
  if (
    local === null ||
    [local, external, cpu].some((n) => n !== null && (!Number.isFinite(n) || n < 0 || n > 1)) ||
    local + (external ?? cpu ?? 0) > 1 + 1e-9 ||
    (external !== null && cpu !== null && cpu > external + 1e-9)
  )
    return null;
  return { local, cpu, external };
}

/** The cache hit rates the point header shows, and what they are measured over. */
export function pointCacheRates(meta: PointMeta, prefillSources?: PromptSources) {
  const atom = frameworkFamily(meta.framework) === 'atom';
  const showCpu = isKvOffloadEnabled(meta) && !atom;
  const versioned = typeof meta.server_metrics_ingest_version === 'number';
  const profile =
    meta.server_metrics_ingest_version === 1 &&
    meta.server_cache_hit_rate_source === 'trace_counters'
      ? profilingRates(meta)
      : null;
  const unavailable = counterAvailability(meta, 'en').cache;
  const incomplete =
    Boolean(unavailable) || meta.server_cache_incomplete === 1 || (versioned && !profile);
  const sampled = !incomplete && !versioned && meta.disagg;
  return {
    incomplete,
    profile,
    sampled,
    combined: sampled ? combinedChartCache(meta, prefillSources) : combinedCacheHit(meta),
    showCpu,
    recorded: engineCacheHit(meta),
    shares: sourceShares(sampled ? prefillSources : undefined, atom),
  };
}

/** Tokens and requests of the successful profiling responses, or null when not all are known. */
export function completedResponseUsage(meta: PointMeta) {
  const input = meta.server_response_prompt_tokens;
  const output = meta.server_response_generation_tokens;
  const requests = meta.server_response_requests;
  if (
    traceBlockReason(meta) ||
    !tokenCount(input) ||
    !tokenCount(output) ||
    !tokenCount(requests) ||
    requests === 0
  )
    return null;
  return { input, output, requests };
}

export function offloadDisplay(
  meta: PointMeta,
  t: { none: string; enabledLegacy: string; disabledLegacy: string },
): string {
  const type = meta.kv_offloading?.trim();
  if (type) return type.toLowerCase() === 'none' ? t.none : offloadTypeLabel(type);
  if (!meta.offload_mode) return t.none;
  return meta.offload_mode.toLowerCase() === 'on' ? t.enabledLegacy : t.disabledLegacy;
}
