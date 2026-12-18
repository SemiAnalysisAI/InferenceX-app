set local lock_timeout = '5s';

-- Mirror the method-specific drafterVariants in the model registry. The IDs
-- identify graphs, not the serving framework. Unassigned methods stay together.
create or replace function benchmark_curve_scope(
  p_model text, p_hardware text, p_framework text, p_precision text,
  p_benchmark_type text, p_isl integer, p_osl integer,
  p_spec_method text, p_disagg boolean, p_offload_mode text
) returns jsonb language sql immutable parallel safe as $$
  select jsonb_build_array(
    p_model, p_hardware, p_framework, p_precision, p_benchmark_type, p_isl, p_osl,
    case
      when p_benchmark_type is distinct from 'agentic_traces' then p_spec_method
      when p_model = 'kimik3.1' and lower(p_framework) = 'tokenspeed' then
        case p_spec_method
          when 'draft_model' then 'drafter:sglang'
          when 'mtp' then 'drafter:vllm'
          else ''
        end
      else ''
    end,
    case when p_benchmark_type = 'agentic_traces' then false else p_disagg end,
    case when p_benchmark_type = 'agentic_traces' then '' else coalesce(p_offload_mode, 'off') end
  )
$$;

-- Rebuild existing runs too. The publication triggers retire the previous
-- scopes and publish the recomputed snapshots at commit.
select refresh_benchmark_curve_run_lines(array(
  select distinct br.workflow_run_id
  from benchmark_results br
  join configs c on c.id = br.config_id
  where br.benchmark_type = 'agentic_traces' and br.error is null
    and c.model = 'kimik3.1' and lower(c.framework) = 'tokenspeed'
));
