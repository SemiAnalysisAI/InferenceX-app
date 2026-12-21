set local lock_timeout = '5s';

-- Frozen JSON.stringify(AGENTX_DRAFTER_GRAPHS) from packages/constants/src/benchmark-curve.ts.
-- The snapshot test compares this entire object against the current model registry.
create or replace function agentx_drafter_graphs()
returns jsonb language sql immutable parallel safe as $$
  select '{"kimik3.1":{"tokenspeed":{"draft_model":"sglang","mtp":"vllm"},"gpt-ada":{"mtp":"vllm"},"dynamo-gpt-ada":{"mtp":"vllm"},"vllm":{"draft_model":"csplash"}}}'::jsonb
$$;

-- Rebuild only runs with a point whose stored scope changed. Publication
-- triggers retire the old scopes and publish the new ones at commit.
select refresh_benchmark_curve_run_lines(array(
  select distinct l.workflow_run_id
  from benchmark_curve_run_lines l
  cross join lateral unnest(l.point_ids) as point(id)
  join benchmark_results br on br.id = point.id
  join configs c on c.id = br.config_id
  where l.benchmark_type = 'agentic_traces' and agentx_drafter_graphs() ? l.model
    and l.curve_scope <> benchmark_curve_scope(c.model, c.hardware, c.framework, c.precision,
      br.benchmark_type, br.isl, br.osl, c.spec_method, c.disagg, br.offload_mode)
));
