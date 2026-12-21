set local lock_timeout = '5s';

-- Frozen JSON.stringify(AGENTX_DRAFTER_GRAPHS) from packages/constants/src/benchmark-curve.ts.
-- The snapshot test compares this entire object against the current model registry.
create or replace function agentx_drafter_graphs()
returns jsonb language sql immutable parallel safe as $$
  select '{"kimik3.1":{"tokenspeed":{"draft_model":"sglang","mtp":"vllm"},"vllm":{"draft_model":"csplash"}}}'::jsonb
$$;

-- Graphs are keyed by engine family, as `engineFamilyOf` in packages/constants/src/models.ts
-- returns it, so a wrapped engine (llmd-vllm, dynamo-vllm) splits as its engine does.
create or replace function benchmark_curve_scope(
  p_model text, p_hardware text, p_framework text, p_precision text,
  p_benchmark_type text, p_isl integer, p_osl integer,
  p_spec_method text, p_disagg boolean, p_offload_mode text
) returns jsonb language sql immutable parallel safe as $$
  select jsonb_build_array(
    p_model, p_hardware, p_framework, p_precision, p_benchmark_type, p_isl, p_osl,
    case when p_benchmark_type = 'agentic_traces'
      then coalesce(agentx_drafter_graphs() -> p_model -> (
        case when lower(p_framework) like '%vllm%' then 'vllm'
             when lower(p_framework) like '%sglang%' then 'sglang'
             else lower(p_framework) end
      ) ->> p_spec_method, '')
      else p_spec_method end,
    case when p_benchmark_type = 'agentic_traces' then false else p_disagg end,
    case when p_benchmark_type = 'agentic_traces' then '' else coalesce(p_offload_mode, 'off') end
  )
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
