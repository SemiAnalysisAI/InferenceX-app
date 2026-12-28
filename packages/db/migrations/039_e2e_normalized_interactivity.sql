set local lock_timeout = '5s';

-- Runs before November 2026 did not report E2E normalized interactivity. Their stored trace holds
-- what it is the inverse of: end-to-end latency per output token.
update benchmark_results b
set metrics = b.metrics || jsonb_build_object(
  'p75_e2e_norm_intvty', 1 / per_token.p75,
  'p90_e2e_norm_intvty', 1 / per_token.p90)
from agentic_trace_replay t
cross join lateral (
  select (t.aggregate_stats #>> '{e2elPerOsl,p75}')::float8 as p75,
    (t.aggregate_stats #>> '{e2elPerOsl,p90}')::float8 as p90
) per_token
where t.id = b.trace_replay_id
  and b.benchmark_type = 'agentic_traces'
  and b.metrics->>'server_trace_identity_mismatch' is distinct from '1'
  and not b.metrics ? 'p90_e2e_norm_intvty'
  and per_token.p75 > 0
  and per_token.p90 > 0;
