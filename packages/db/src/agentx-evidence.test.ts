import { describe, expect, it } from 'bun:test';
import { agentxEvidence, isLegacyAgentxRead, publicServerEvidence } from './agentx-evidence';

const pair = {
  total_requests_completed: 10,
  mean_input_tokens: 100,
  mean_output_tokens_actual: 10,
  total_prompt_tokens: 1000,
  total_generation_tokens: 100,
  server_metrics_ingest_version: 1,
  server_counter_pair_verified: 1,
  server_gpu_cache_hit_rate: 0.6,
  server_cpu_cache_hit_rate: 0.1,
  server_external_cache_hit_rate: 0.3,
  server_cache_hit_rate_source: 'trace_counters',
};
describe('AgentX public counter evidence', () => {
  const legacy = {
    total_requests_completed: 10,
    mean_input_tokens: 100,
    mean_output_tokens_actual: 10,
    total_prompt_tokens: 1000,
    total_generation_tokens: 100,
    server_gpu_cache_hit_rate: 0,
    server_cpu_cache_hit_rate: 0.1,
  };
  it('retains pre-rollout observations without creating a verification claim', () => {
    for (const source of ['producer', 'trace_counters']) {
      // BenchmarkRow's numeric map also carries string provenance on the wire.
      const metrics = { ...legacy, server_cache_hit_rate_source: source } as unknown as Record<
        string,
        number
      >;
      expect(agentxEvidence(metrics).status).toBe('unverified');
      expect(isLegacyAgentxRead(metrics)).toBe(true);
      const result = publicServerEvidence({
        benchmark_type: 'agentic_traces',
        metrics,
      });
      expect(result.metrics).toEqual(metrics);
      expect(result.metrics).not.toHaveProperty('server_counter_status');
      expect(result.metrics).not.toHaveProperty('server_cache_available');
    }
  });
  it('does not let partially reviewed or rejected rows revert to legacy reads', () => {
    for (const flag of [
      'server_metrics_ingest_version',
      'server_counter_pair_verified',
      'server_mixed_window',
      'server_trace_identity_mismatch',
      'server_token_coverage_mismatch',
      'server_cache_incomplete',
      'server_cache_tiers_verified',
      'server_response_requests',
    ]) {
      const metrics = { ...legacy, [flag]: 1 };
      expect(isLegacyAgentxRead(metrics)).toBe(false);
      const view = publicServerEvidence({ benchmark_type: 'agentic_traces', metrics });
      expect(view.metrics).not.toHaveProperty('total_prompt_tokens');
      expect(view.metrics).not.toHaveProperty('server_gpu_cache_hit_rate');
    }
    expect(isLegacyAgentxRead({ ...legacy, mean_input_tokens: 0 })).toBe(false);
  });
  it('requires an independent decode capacity for split TRT, even without a server trace', () => {
    const raw = {
      benchmark_type: 'agentic_traces',
      framework: 'dynamo-trt',
      disagg: true,
      metrics: { kv_cache_pool_tokens: 1500 },
    };
    expect(publicServerEvidence(raw).metrics.kv_cache_pool_tokens).toBeUndefined();
    expect(
      publicServerEvidence({
        ...raw,
        metrics: { ...raw.metrics, kv_cache_pool_decode_tokens: 900 },
      }).metrics.kv_cache_pool_tokens,
    ).toBe(900);
    expect(publicServerEvidence({ ...raw, disagg: false }).metrics.kv_cache_pool_tokens).toBe(1500);
    expect(raw.metrics.kv_cache_pool_tokens).toBe(1500);
  });
  it('rejects a mixed request window even with a stale verification marker', () => {
    expect(agentxEvidence({ ...pair, server_mixed_window: 1 })).toEqual({
      status: 'mismatch',
      cacheAvailable: false,
    });
  });
  it('keeps only unmarked paired observations with absent means on the benchmark wire', () => {
    const raw = {
      total_requests_completed: 1,
      total_prompt_tokens: 51355916,
      total_generation_tokens: 266,
      server_gpu_cache_hit_rate: 0.8347280574257502,
      server_cpu_cache_hit_rate: 0,
      server_external_cache_hit_rate: 0,
    };
    const read = (extra: Record<string, number> = {}) =>
      publicServerEvidence({
        benchmark_type: 'agentic_traces',
        metrics: { ...raw, gpu_kv_cache_usage_pct: 0.01693, ...extra },
      }).metrics;
    expect(isLegacyAgentxRead(raw)).toBe(false);
    expect(agentxEvidence(raw)).toEqual({ status: 'missing', cacheAvailable: false });
    expect(read()).toEqual({
      ...raw,
      server_profile_invalid: 1,
      server_counter_status: 'missing',
      server_cache_available: false,
      server_cache_incomplete: 1,
    });
    for (const [key, value] of Object.entries({
      total_requests_completed: 0,
      total_prompt_tokens: 0,
      total_generation_tokens: -1,
      mean_input_tokens: 0,
      mean_output_tokens_actual: -1,
      server_trace_identity_mismatch: 1,
      server_counter_pair_verified: 1,
      server_metrics_ingest_version: 1,
      server_response_requests: 1,
      server_mixed_window: 1,
      server_phase_response_errors: 1,
      server_phase_request_errors: 1,
      server_cache_incomplete: 0,
    })) {
      const result = read({ [key]: value });
      expect(result).not.toHaveProperty('total_prompt_tokens');
      expect(result).not.toHaveProperty('total_generation_tokens');
      expect(result).not.toHaveProperty('server_gpu_cache_hit_rate');
      expect(result).not.toHaveProperty('server_phase_response_errors');
      expect(result).not.toHaveProperty('server_phase_request_errors');
    }
  });
  it('blocks a nominal completion without either measured token axis', () => {
    expect(
      publicServerEvidence({
        benchmark_type: 'agentic_traces',
        metrics: {
          total_requests_completed: 1,
          mean_output_tokens_expected: 266,
          gpu_kv_cache_usage_pct: 0.0141,
        },
      }).metrics,
    ).toEqual({
      total_requests_completed: 1,
      mean_output_tokens_expected: 266,
      server_counter_status: 'missing',
      server_profile_invalid: 1,
      server_cache_available: false,
      server_cache_incomplete: 1,
    });
  });
  it('does not credit retained producer totals or a mismatched trace', () => {
    expect(agentxEvidence({ ...pair, server_counter_pair_verified: undefined }).status).toBe(
      'unverified',
    );
    expect(agentxEvidence({ ...pair, server_trace_identity_mismatch: 1 })).toEqual({
      status: 'mismatch',
      cacheAvailable: false,
    });
  });
  it('checks each axis independently and retains previously corroborated pairs', () => {
    expect(
      agentxEvidence({ ...pair, server_token_coverage_mismatch: 1, total_generation_tokens: 105 }),
    ).toEqual({ status: 'verified', cacheAvailable: true });
    for (const patch of [{ total_prompt_tokens: 949 }, { total_generation_tokens: 106 }])
      expect(agentxEvidence({ ...pair, ...patch })).toEqual({
        status: 'mismatch',
        cacheAvailable: false,
      });
    expect(agentxEvidence({ ...pair, server_metrics_ingest_version: undefined }).status).toBe(
      'unverified',
    );
    expect(agentxEvidence({ ...pair, mean_input_tokens: 0 }).status).toBe('missing');
  });
  it('does not add CPU twice or turn absent hits into zero', () => {
    for (const patch of [
      { server_cpu_cache_hit_rate: 0.4 },
      { server_gpu_cache_hit_rate: 0.71 },
      { server_gpu_cache_hit_rate: undefined },
      { server_cache_incomplete: 1 },
      { server_cache_hit_rate_source: null },
    ])
      expect(agentxEvidence({ ...pair, ...patch })).toEqual({
        status: 'verified',
        cacheAvailable: false,
      });
    expect(agentxEvidence({ ...pair, server_gpu_cache_hit_rate: 0 }).cacheAvailable).toBe(true);
  });
  it('masks unsupported public scalars without touching raw rows or throughput', () => {
    const row = {
      benchmark_type: 'agentic_traces',
      metrics: { total_prompt_tokens: 100, server_gpu_cache_hit_rate: 0.8, tput_per_gpu: 900 },
    };
    expect(publicServerEvidence(row).metrics).toEqual({
      server_counter_status: 'missing',
      server_cache_available: false,
      server_cache_incomplete: 1,
      tput_per_gpu: 900,
    });
    expect(row.metrics.total_prompt_tokens).toBe(100);
    const fixed = { ...row, benchmark_type: 'fixed' };
    expect(publicServerEvidence(fixed)).toBe(fixed);
  });
});
