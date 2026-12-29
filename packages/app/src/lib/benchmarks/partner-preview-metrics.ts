import type { TraceServerMetrics } from '@semianalysisai/inferencex-db/queries/trace-server-metrics';

import { withholdsLayout } from './partner-preview';

/**
 * Drops what describes the deployment of a preview point. Listing what stays keeps later fields
 * private. The series go too: total over per-chip throughput gives the chip count.
 */
export function publicServerMetrics(metrics: TraceServerMetrics) {
  const { meta } = metrics;
  if (!withholdsLayout(meta.model)) return metrics;
  return {
    scope: null,
    meta: {
      id: meta.id,
      hardware: meta.hardware,
      framework: meta.framework,
      model: meta.model,
      precision: meta.precision,
      spec_method: meta.spec_method,
      conc: meta.conc,
      isl: meta.isl,
      osl: meta.osl,
      benchmark_type: meta.benchmark_type,
      date: meta.date,
      run_url: meta.run_url,
      server_counter_status: meta.server_counter_status,
      server_trace_identity_mismatch: meta.server_trace_identity_mismatch,
      server_profile_invalid: meta.server_profile_invalid,
      server_response_prompt_tokens: meta.server_response_prompt_tokens,
      server_response_generation_tokens: meta.server_response_generation_tokens,
      server_response_requests: meta.server_response_requests,
    },
    startNs: metrics.startNs,
    endNs: metrics.endNs,
    durationS: metrics.durationS,
    timeslicesCount: metrics.timeslicesCount,
    kvCacheUsage: [],
    prefixCacheHitRate: [],
    queueDepth: [],
    promptTokensBySource: {},
    prefillTps: [],
    decodeTps: [],
    prefixCacheHitsTps: [],
    hostKvCacheUsage: [],
    kvCacheUsageByEngine: [],
    kvCachePoolTokens: null,
    metricSources: [],
  };
}
