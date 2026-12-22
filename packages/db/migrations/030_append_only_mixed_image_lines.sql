set local lock_timeout = '5s';

-- A line (AGG/disagg x offload) that mixes images within one run no longer nulls the
-- run's whole `line_images`; it is left out, so it pins no image and an append-only run
-- can still inherit that run's points. Lines with one image must still match. A row
-- without an image still nulls `line_images` and ends the chain.
create or replace function refresh_benchmark_curve_run_lines(p_run_ids bigint[])
returns void language plpgsql as $$
begin
  if coalesce(cardinality(p_run_ids), 0) = 0 then
    return;
  end if;
  perform 1 from workflow_runs where id = any(p_run_ids) order by id for no key update;

  delete from benchmark_curve_run_lines where workflow_run_id = any(p_run_ids);

  insert into benchmark_curve_run_lines (
    workflow_run_id, date, curve_scope, model, benchmark_type, isl, osl,
    image, image_count, images_complete, line_images, point_ids
  )
  with points as (
    select br.id, br.workflow_run_id, br.date, br.image, c.model,
      br.benchmark_type, br.isl, br.osl,
      benchmark_curve_scope(c.model, c.hardware, c.framework, c.precision,
        br.benchmark_type, br.isl, br.osl, c.spec_method, c.disagg, br.offload_mode) as curve_scope,
      jsonb_build_array(c.disagg, coalesce(br.offload_mode, 'off'))::text as line
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.error is null and br.workflow_run_id = any(p_run_ids)
  ), scope_points as (
    select workflow_run_id, curve_scope, array_agg(id order by id) as point_ids
    from points
    group by workflow_run_id, curve_scope
  ), single_image_lines as (
    select workflow_run_id, date, curve_scope, jsonb_object_agg(line, image) as line_images
    from (
      select workflow_run_id, date, curve_scope, line, min(image) as image
      from points
      group by workflow_run_id, date, curve_scope, line
      having count(distinct image) = 1
    ) lines
    group by workflow_run_id, date, curve_scope
  )
  select p.workflow_run_id, p.date, p.curve_scope, p.model, p.benchmark_type, p.isl, p.osl,
    min(p.image),
    count(distinct p.image),
    bool_and(p.image is not null),
    case
      when bool_and(p.image is not null) then coalesce(min(l.line_images::text)::jsonb, '{}'::jsonb)
    end,
    s.point_ids
  from points p
  join scope_points s using (workflow_run_id, curve_scope)
  left join single_image_lines l using (workflow_run_id, date, curve_scope)
  group by p.workflow_run_id, p.date, p.curve_scope, p.model, p.benchmark_type,
    p.isl, p.osl, s.point_ids;
end;
$$;

-- Recompute the runs the old rule nulled; the publication triggers then refresh their curves.
select refresh_benchmark_curve_run_lines(array(
  select distinct workflow_run_id from benchmark_curve_run_lines
  where line_images is null and images_complete
));
