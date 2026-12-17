import { publicServerEvidence, responseKeys } from '../agentx-evidence';

export const totalFields = ['total_prompt_tokens', 'total_generation_tokens'] as const;
export const rateFields = [
  'server_gpu_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_external_cache_hit_rate',
] as const;
const protectedFields = [...totalFields, ...rateFields, ...responseKeys, 'gpu_kv_cache_usage_pct'];

export function publicFields(
  metrics: Record<string, number>,
  config: { framework: string; disagg: boolean },
) {
  return publicServerEvidence({
    benchmark_type: 'agentic_traces',
    metrics,
    framework: config.framework,
    disagg: config.disagg,
  }).metrics;
}

export function lostFields(
  before: Record<string, number>,
  after: Record<string, number>,
  fields: readonly string[] = protectedFields,
) {
  return fields.filter((key) => Number.isFinite(before[key]) && !Number.isFinite(after[key]));
}

// Guard the whole row. Copying only the missing old cache tier into a new
// pair could claim verification for a measurement from another window.
export function visibilityLoss(
  prior: Record<string, number>,
  proposed: Record<string, number>,
  config: { framework: string; disagg: boolean },
) {
  return lostFields(publicFields(prior, config), publicFields(proposed, config));
}
