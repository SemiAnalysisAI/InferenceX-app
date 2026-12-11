set local lock_timeout = '5s';

-- How the producer weighted requests when it split window GPU energy into the
-- active_token_joules_per_query_p50/p90 metrics. `metrics` stays a flat
-- Record<string, number>, so the label lives in its own column. NULL on rows
-- without the percentiles.
alter table benchmark_results
  add column if not exists active_token_weight_source text;

alter table benchmark_results
  drop constraint if exists benchmark_results_active_token_weight_source_check;
alter table benchmark_results
  add constraint benchmark_results_active_token_weight_source_check
  check (active_token_weight_source in ('per_request', 'uniform_share', 'total_tokens'));

-- A view expands `br.*` when it is created, so re-create latest_benchmarks to
-- keep it carrying every benchmark_results column (its definition from 028).
drop view if exists latest_benchmarks;
create view latest_benchmarks as
select br.*, p.snapshot_date, p.snapshot_workflow_run_id
from latest_benchmark_points p
join benchmark_results br on br.id = p.id;
