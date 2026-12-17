import {
  agentxEvidence,
  invalidPopulation,
  isLegacyAgentxRead,
  publicServerEvidence,
  responseKeys,
} from '../agentx-evidence';

export const totalFields = ['total_prompt_tokens', 'total_generation_tokens'] as const;
export const rateFields = [
  'server_gpu_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'server_external_cache_hit_rate',
] as const;
const protectedFields = [...totalFields, ...rateFields, ...responseKeys, 'gpu_kv_cache_usage_pct'];
type Metrics = Record<string, number>;
const stages = ['production', 'reader', 'proposed', 'guarded'];
const fields = [...totalFields, ...rateFields];
const pools = [
  'kv_cache_pool_tokens',
  'kv_cache_pool_prefill_tokens',
  'kv_cache_pool_decode_tokens',
];
export const visibilityColumns = [
  'proposed_status',
  'loss_cause',
  'reader_loss',
  'proposed_loss',
  'guarded_loss',
  'apply_loss',
  ...stages.flatMap((stage) => fields.map((key) => `${stage}_${key}`)),
  ...stages.flatMap((stage) => pools.map((key) => `${stage}_${key}`)),
  'proposed_response_errors',
];

function cause(metrics: Metrics, missingCsv: boolean) {
  if (metrics.server_trace_identity_mismatch) return 'trace_identity';
  if (invalidPopulation(metrics) || metrics.server_profile_invalid) return 'invalid_population';
  if (metrics.server_mixed_window) return 'mixed_window';
  if (missingCsv) return 'missing_csv';
  const status = agentxEvidence(metrics).status;
  if (status === 'missing') return 'missing_axis';
  if (status === 'mismatch') return 'outside_coverage';
  if (status === 'unverified') return 'no_verified_pair';
  if (metrics.server_cache_incomplete) return 'incomplete_cache';
  if (!agentxEvidence(metrics).cacheAvailable) return 'invalid_cache_evidence';
  return 'missing_tier';
}

export function visibleStatus(metrics: Metrics) {
  return isLegacyAgentxRead(metrics) ? 'legacy' : agentxEvidence(metrics).status;
}

export function hasRate(metrics: Metrics) {
  return Number(rateFields.some((key) => Number.isFinite(metrics[key])));
}

export function visibilityAudit(
  prior: Metrics,
  proposed: Metrics,
  config: { framework: string; disagg: boolean },
  blocked: boolean,
  missingCsv: boolean,
) {
  // The deployed benchmarks endpoint returns raw fields; the new reader
  // separately rejects malformed populations even without a backfill.
  const reader = publicFields(prior, config);
  const next = publicFields(proposed, config);
  const guarded = blocked ? reader : next;
  const losses = lostFields(prior, next, fields);
  return [
    visibleStatus(proposed),
    losses.length > 0 ? cause(proposed, missingCsv) : '',
    lostFields(prior, reader, fields).join('|'),
    losses.join('|'),
    lostFields(prior, guarded, fields).join('|'),
    lostFields(reader, guarded, fields).join('|'),
    ...[prior, reader, next, guarded].flatMap((m) =>
      fields.map((key) => Number(Number.isFinite(m[key]))),
    ),
    ...[prior, reader, next, guarded].flatMap((m) =>
      pools.map((key) => Number(Number.isFinite(m[key]))),
    ),
    proposed.server_phase_response_errors ?? '',
  ];
}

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
  keys: readonly string[] = protectedFields,
) {
  return keys.filter((key) => Number.isFinite(before[key]) && !Number.isFinite(after[key]));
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
