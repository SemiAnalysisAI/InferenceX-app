import { frameworkFamily } from '@/lib/catalog/framework-family';

export interface KvOffloadState {
  kv_offloading?: string | null;
  offload_mode?: string | null;
}

export function isKvOffloadEnabled(state: KvOffloadState): boolean {
  const descriptor = state.kv_offloading?.trim().toLowerCase();
  if (descriptor) return descriptor !== 'none';
  return state.offload_mode?.trim().toLowerCase() === 'on';
}

export interface EngineCacheHitState extends KvOffloadState {
  framework?: string;
  server_cache_tiers_verified?: number | null;
  server_gpu_cache_hit_rate?: number | null;
  server_cpu_cache_hit_rate?: number | null;
}

export function combinedCacheHit(state: EngineCacheHitState): boolean {
  return (
    isKvOffloadEnabled(state) &&
    frameworkFamily(state.framework) === 'trt' &&
    state.server_cache_tiers_verified !== 1
  );
}

/** The engine's prefix-cache hit share of prompt tokens, split by the tier that served it. */
export interface EngineCacheHit {
  chip: number;
  /** The CPU offload tier's share, or null when offload is off or `chip` already counts it. */
  cpu: number | null;
  /** True when `chip` is TRT-LLM's single rate covering the chip and CPU tiers. */
  combined: boolean;
}

const isRate = (v: number | null | undefined): v is number =>
  v !== undefined && v !== null && Number.isFinite(v) && v >= 0 && v <= 1;

/**
 * The cache hits a point's KV cache bar shows. A CPU-tier rate counts only when
 * offload is on, and TRT-LLM's chip rate already includes it.
 */
export function engineCacheHit(state: EngineCacheHitState): EngineCacheHit | undefined {
  const chip = state.server_gpu_cache_hit_rate;
  if (!isRate(chip)) return undefined;
  const offloadEnabled = isKvOffloadEnabled(state);
  const combined = combinedCacheHit(state);
  const cpu = state.server_cpu_cache_hit_rate;
  if (
    offloadEnabled &&
    !combined &&
    typeof cpu === 'number' &&
    (!isRate(cpu) || chip + cpu > 1 + 1e-9)
  )
    return undefined;
  return { chip, cpu: offloadEnabled && !combined && isRate(cpu) ? cpu : null, combined };
}
