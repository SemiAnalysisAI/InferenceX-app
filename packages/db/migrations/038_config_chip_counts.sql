set local lock_timeout = '5s';

-- EP spreads experts over a worker's TP devices, so it adds no chips. Rows without a recorded
-- chip count stored TP x EP of them: 64 for one TP8/EP8 server. Evaluations never record a count,
-- and those of aggregated deployments were also stored as disaggregated: one server as a prefill
-- and a decode pool, several servers as a prefill pool beside zero decode workers.

create temporary table benchmark_fixes on commit drop as
select b.id as result_id, c.id as old_config_id,
  c.hardware, c.framework, c.model, c.precision, c.spec_method, false as disagg, c.is_multinode,
  c.prefill_tp, c.prefill_ep, c.prefill_dp_attention, c.prefill_num_workers,
  c.prefill_tp as decode_tp, c.prefill_ep as decode_ep,
  c.prefill_dp_attention as decode_dp_attention, c.prefill_num_workers as decode_num_workers,
  n.chips as num_prefill_gpu, n.chips as num_decode_gpu
from benchmark_results b
join configs c on c.id = b.config_id
cross join lateral (
  select case when c.disagg then c.num_prefill_gpu else c.prefill_tp end as chips
) n
where (c.disagg and c.prefill_num_workers > 0 and c.decode_num_workers = 0)
  or (not c.disagg and not c.is_multinode and c.prefill_tp > 1 and c.prefill_ep > 1
    and c.num_prefill_gpu = c.prefill_tp::int * c.prefill_ep
    and coalesce((b.metrics ->> 'pp')::numeric, 1) = 1
    and coalesce((b.metrics ->> 'pcp_size')::numeric, 1) = 1);

insert into configs (hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
select distinct hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu
from benchmark_fixes
on conflict do nothing;

update benchmark_results b set config_id = c.id
from benchmark_fixes f
join configs c using (hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
where b.id = f.result_id;

create function pg_temp.pool_chips(stored int, tp int, ep int, workers int, hardware text)
returns smallint language sql immutable as $$
  select case when stored = tp * ep * greatest(workers, 1)
    then ceil((case when tp > 1 then tp else ep end) * greatest(workers, 1)
      / case hardware when 'tpuv7' then 2.0 when 'trn3' then 8.0 else 1.0 end)
    else stored end
$$;

-- The benchmark of the same deployment in the same run knows the chips, including pipeline stages
-- that evaluations do not store, and the workers of an aggregated deployment.
create temporary table eval_fixes on commit drop as
select e.id as result_id, c.id as old_config_id,
  c.hardware, c.framework, c.model, c.precision, c.spec_method, layout.disagg, c.is_multinode,
  c.prefill_tp, c.prefill_ep, c.prefill_dp_attention, n.workers as prefill_num_workers,
  case when layout.disagg then c.decode_tp else c.prefill_tp end as decode_tp,
  case when layout.disagg then c.decode_ep else c.prefill_ep end as decode_ep,
  case when layout.disagg then c.decode_dp_attention else c.prefill_dp_attention end
    as decode_dp_attention,
  case when layout.disagg then c.decode_num_workers else n.workers end as decode_num_workers,
  n.prefill as num_prefill_gpu,
  case when layout.disagg then n.decode else n.prefill end as num_decode_gpu
from eval_results e
join configs c on c.id = e.config_id
cross join lateral (
  select c.disagg
    and not (c.prefill_num_workers > 0 and c.decode_num_workers = 0)
    and not (not c.is_multinode and c.prefill_num_workers = 1 and c.decode_num_workers = 1
      and (c.prefill_tp, c.prefill_ep, c.prefill_dp_attention)
        = (c.decode_tp, c.decode_ep, c.decode_dp_attention)) as disagg
) layout
left join lateral (
  select d.num_prefill_gpu, d.num_decode_gpu, d.prefill_num_workers
  from benchmark_results b
  join configs d on d.id = b.config_id
  where b.workflow_run_id = e.workflow_run_id
    and (d.hardware, d.framework, d.model, d.precision, d.is_multinode, d.prefill_tp, d.prefill_ep)
      = (c.hardware, c.framework, c.model, c.precision, c.is_multinode, c.prefill_tp, c.prefill_ep)
    and d.disagg = layout.disagg
    and (not d.disagg or (d.prefill_num_workers, d.decode_tp, d.decode_ep, d.decode_num_workers)
      = (c.prefill_num_workers, c.decode_tp, c.decode_ep, c.decode_num_workers))
  order by d.prefill_num_workers <> c.prefill_num_workers, b.conc is distinct from e.conc, b.id
  limit 1
) run on true
cross join lateral (
  select
    coalesce(run.prefill_num_workers,
      case when layout.disagg or c.is_multinode then c.prefill_num_workers else 0 end::smallint)
      as workers,
    coalesce(run.num_prefill_gpu, pg_temp.pool_chips(
      c.num_prefill_gpu, c.prefill_tp, c.prefill_ep, c.prefill_num_workers, c.hardware)) as prefill,
    coalesce(run.num_decode_gpu, pg_temp.pool_chips(
      c.num_decode_gpu, c.decode_tp, c.decode_ep, c.decode_num_workers, c.hardware)) as decode
) n;

insert into configs (hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
select distinct hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu
from eval_fixes
on conflict do nothing;

-- Some evaluations were stored in both layouts, others several times in one. The copy with
-- samples stays. Only newer imports add `score`, which repeats `em_strict`.
delete from eval_results e
using (
  select f.result_id, row_number() over (
    partition by r.workflow_run_id, c.id, r.task, r.isl, r.osl, r.conc,
      r.metrics - 'score' - 'score_se'
    order by exists (select from eval_samples s where s.eval_result_id = r.id) desc, r.id
  ) as copy
  from eval_fixes f
  join eval_results r on r.id = f.result_id
  join configs c using (hardware, framework, model, precision, spec_method, disagg, is_multinode,
    prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
    decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
) copies
where e.id = copies.result_id and copies.copy > 1;

update eval_results e set config_id = c.id
from eval_fixes f
join configs c using (hardware, framework, model, precision, spec_method, disagg, is_multinode,
  prefill_tp, prefill_ep, prefill_dp_attention, prefill_num_workers,
  decode_tp, decode_ep, decode_dp_attention, decode_num_workers, num_prefill_gpu, num_decode_gpu)
where e.id = f.result_id and e.config_id <> c.id;

delete from configs c
where c.id in (select old_config_id from benchmark_fixes union select old_config_id from eval_fixes)
  and not exists (select from benchmark_results b where b.config_id = c.id)
  and not exists (select from eval_results e where e.config_id = c.id);

drop function pg_temp.pool_chips;
