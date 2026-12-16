import { engineCacheHit, type EngineCacheHitState } from '@/lib/benchmarks/kv-offload';
import { cacheUnavailable, type ServerEvidence } from '@/lib/benchmarks/server-evidence';

/** Where a point's cached prompt share comes from: the engine's counters, or the trace's theoretical rate. */
export type CachedShareSource = 'measured' | 'assumed';

/** Window GPU energy per active token: the uncached prompt tokens plus the output tokens. */
export interface ActiveTokenEnergy {
  joulesPerToken: number;
  /** The J per total token it was derived from, whose denominator is every prompt token plus output. */
  joulesPerTotalToken: number;
  /** Share of prompt tokens served from the prefix cache, removed from the denominator. */
  cachedShare: number;
  cachedShareSource: CachedShareSource;
}

export interface ActiveTokenEnergyInput extends EngineCacheHitState, ServerEvidence {
  benchmark_type?: string;
  /** A disaggregated deployment, whose decode workers count KV received from prefill as hits. */
  disagg?: boolean;
  /** Window GPU energy ÷ (input + output) client-record tokens. */
  joules_per_total_token?: number;
  /** The same window energy ÷ output client-record tokens. */
  joules_per_output_token?: number;
  theoretical_cache_hit_rate?: number;
  /** The engine's prompt-token counter, summed over every endpoint the harness scraped. */
  total_prompt_tokens?: number;
  total_requests_completed?: number;
  mean_input_tokens?: number;
}

/**
 * The engine hit rate sums counters over scraped endpoints, which double count on some
 * deployments, so it is used only when the engine's prompt counter matches the client's
 * prompt total and the rate is at most the theoretical one, the most the trace can reuse.
 */
const PROMPT_COUNTER_TOLERANCE = 0.01;

const isShare = (v: number | undefined): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

const isPositive = (v: number | undefined): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0;

function measuredCachedShare(input: ActiveTokenEnergyInput, theoretical: number) {
  // A disaggregated row's rate averages prefill and decode workers, so it is not the prompt
  // share prefill skipped computing.
  if (input.disagg) return undefined;
  const hit = engineCacheHit(input);
  // Each tier is a share on its own, so one out-of-range tier cannot be offset by another.
  if (!hit || !isShare(hit.chip) || (hit.cpu !== null && !isShare(hit.cpu))) return undefined;
  const share = hit.chip + (hit.cpu ?? 0);
  // An engine that exports no hit counter stores 0, which measures nothing on a trace with reuse.
  if (share === 0 && theoretical > 0) return undefined;
  const { total_prompt_tokens: engine, total_requests_completed: requests } = input;
  const clientPrompt = isPositive(requests) ? requests * (input.mean_input_tokens ?? 0) : 0;
  if (!isShare(share) || !isPositive(engine) || !isPositive(clientPrompt)) return undefined;
  if (Math.abs(engine / clientPrompt - 1) > PROMPT_COUNTER_TOLERANCE) return undefined;
  return share <= theoretical ? share : undefined;
}

/**
 * J per active token for an AgentX point, from the two J per token fields sharing window energy E:
 * 1 / J_active = (input × (1 − s) + output) / E = (1 − s) / J_total + s / J_output.
 * Fixed-sequence prompts share no prefix, so they get none.
 */
export function activeTokenEnergy(input: ActiveTokenEnergyInput): ActiveTokenEnergy | undefined {
  const { joules_per_total_token: jTotal, joules_per_output_token: jOutput } = input;
  const theoretical = input.theoretical_cache_hit_rate;
  if (input.benchmark_type !== 'agentic_traces' || !isShare(theoretical)) return undefined;
  if (!isPositive(jTotal) || !isPositive(jOutput)) return undefined;
  if (cacheUnavailable(input)) return undefined;
  // Verified profiling counters already exclude decode KV transfers. An external
  // total includes any host hits and a measured zero is a real observation.
  const measured =
    input.server_counter_status === 'verified'
      ? Math.min(
          1,
          input.server_gpu_cache_hit_rate! +
            (input.server_external_cache_hit_rate ?? input.server_cpu_cache_hit_rate ?? 0),
        )
      : measuredCachedShare(input, theoretical);
  const cachedShare = measured ?? theoretical;
  return {
    joulesPerToken: 1 / ((1 - cachedShare) / jTotal + cachedShare / jOutput),
    joulesPerTotalToken: jTotal,
    cachedShare,
    cachedShareSource: measured === undefined ? 'assumed' : 'measured',
  };
}
