import { rowToScenario } from '@semianalysisai/inferencex-constants';

const CALCULATOR_METRIC_KEYS = new Set([
  'tput_per_gpu',
  'input_tput_per_gpu',
  'output_tput_per_gpu',
  'prefill_pp',
  'decode_pp',
  // Prefix Cache Reuse names a recipe by its layout and decoding method.
  'dcp_size',
  'prefill_dcp_size',
  'decode_dcp_size',
  'pcp_size',
  'prefill_pcp_size',
  'decode_pcp_size',
  'prefill_dwdp_size',
  'spec_algorithm',
  'server_gpu_cache_hit_rate',
  'server_cache_incomplete',
  'server_counter_status',
  'server_profile_invalid',
  'server_cache_available',
  'server_token_coverage_mismatch',
  'server_cache_tiers_verified',
  'server_metrics_ingest_version',
  'kv_offloading',
  // Pool chip keys of a mixed-hardware row; without them it is priced as one chip.
  'prefill_hw',
  'decode_hw',
  'server_external_cache_hit_rate',
  'server_cpu_cache_hit_rate',
  'theoretical_cache_hit_rate',
  ...['median', 'p75', 'p90'].flatMap((percentile) =>
    ['intvty', 'itl', 'full_response_itl', 'e2el', 'ttlt', 'ttft'].map(
      (metric) => `${percentile}_${metric}`,
    ),
  ),
]);

interface BenchmarkViewRow {
  benchmark_type: string;
  isl: number | null;
  osl: number | null;
  metrics: Record<string, unknown>;
  workers?: unknown;
  power_invalid_reasons?: unknown;
  power_audit?: unknown;
  active_token_weight_source?: unknown;
}

export function toCalculatorBenchmarkRows<T extends BenchmarkViewRow>(
  rows: readonly T[],
  sequence: string,
): T[] {
  return rows
    .filter((row) => rowToScenario(row) === sequence)
    .map((row) => {
      const {
        workers: _workers,
        power_invalid_reasons: _powerInvalidReasons,
        power_audit: _powerAudit,
        active_token_weight_source: _activeTokenWeightSource,
        ...rest
      } = row;
      return {
        ...rest,
        metrics: Object.fromEntries(
          Object.entries(row.metrics).filter(
            ([key]) =>
              CALCULATOR_METRIC_KEYS.has(key) ||
              (row.benchmark_type === 'agentic_traces' &&
                (key === 'total_prompt_tokens' || key === 'total_generation_tokens')),
          ),
        ),
      } as T;
    });
}
