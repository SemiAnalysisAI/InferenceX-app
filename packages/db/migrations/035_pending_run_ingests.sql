set local lock_timeout = '5s';

-- A run attempt listed here is still being ingested for the first time. The published state
-- treats it as absent, so its earlier attempt or the previous run stays published.
create table if not exists pending_run_ingests (
  github_run_id bigint   not null,
  run_attempt   smallint not null,
  primary key (github_run_id, run_attempt)
);

create or replace view published_workflow_runs as
select distinct on (wr.github_run_id) wr.*
from workflow_runs wr
where not exists (
  select 1 from pending_run_ingests p
  where p.github_run_id = wr.github_run_id and p.run_attempt = wr.run_attempt
)
order by wr.github_run_id, wr.run_attempt desc;

create or replace function refresh_latest_benchmark_points(p_scopes jsonb[])
returns void language plpgsql as $$
begin
  if coalesce(cardinality(p_scopes), 0) = 0 then
    return;
  end if;

  delete from latest_benchmark_points p
  using (select distinct unnest(p_scopes) as curve_scope) s
  where p.curve_scope = s.curve_scope;

  insert into latest_benchmark_points (id, model, curve_scope, snapshot_date, snapshot_workflow_run_id)
  with recursive ranked_runs as (
    select l.model, l.curve_scope, l.workflow_run_id, l.date, l.line_images, l.point_ids,
      wr.append_only,
      row_number() over (
        partition by l.curve_scope
        order by l.date desc, wr.run_started_at desc nulls last, l.workflow_run_id desc
      ) as run_rank
    from benchmark_curve_run_lines l
    join (select distinct unnest(p_scopes) as curve_scope) s on s.curve_scope = l.curve_scope
    join published_workflow_runs wr on wr.id = l.workflow_run_id
  ), curve_runs as (
    select ranked_runs.*, line_images as chain_images,
      date as snapshot_date, workflow_run_id as snapshot_workflow_run_id
    from ranked_runs where run_rank = 1

    union all

    select older.*, current.chain_images || older.line_images,
      current.snapshot_date, current.snapshot_workflow_run_id
    from curve_runs current
    join ranked_runs older
      on older.curve_scope = current.curve_scope
      and older.run_rank = current.run_rank + 1
    where current.append_only
      and current.chain_images is not null
      and older.line_images is not null
      and not exists (
        select 1 from jsonb_each_text(older.line_images) older_line
        where current.chain_images ->> older_line.key <> older_line.value
      )
  )
  select distinct on (
    br.config_id, br.benchmark_type, br.isl, br.osl, br.offload_mode, br.recipe_fingerprint, br.conc
  )
    br.id, cr.model, cr.curve_scope, cr.snapshot_date, cr.snapshot_workflow_run_id
  from curve_runs cr
  cross join lateral unnest(cr.point_ids) as point(id)
  join benchmark_results br on br.id = point.id
  order by br.config_id, br.benchmark_type, br.isl, br.osl, br.offload_mode,
    br.recipe_fingerprint, br.conc, cr.run_rank;
end;
$$;

create or replace function refresh_published_availability()
returns void language plpgsql as $$
begin
  if not exists (select 1 from published_availability_dirty_keys) then
    return;
  end if;

  delete from published_availability p
  using (
    select distinct model, isl, osl, benchmark_type, date from published_availability_dirty_keys
  ) k
  where p.model = k.model
    and (p.isl is null) = (k.isl is null) and coalesce(p.isl, 0) = coalesce(k.isl, 0)
    and (p.osl is null) = (k.osl is null) and coalesce(p.osl, 0) = coalesce(k.osl, 0)
    and p.benchmark_type = k.benchmark_type
    and p.date = k.date;

  insert into published_availability (
    model, isl, osl, precision, hardware, framework, spec_method, disagg, benchmark_type, date
  )
  with keys as (
    select distinct model, isl, osl, benchmark_type, date from published_availability_dirty_keys
  ), live as (
    select distinct c.model, c.hardware, c.framework, c.precision,
      br.isl, br.osl, br.benchmark_type, br.date
    from keys k
    join benchmark_results br
      on br.date = k.date
      and br.benchmark_type = k.benchmark_type
      and coalesce(br.isl, 0) = coalesce(k.isl, 0)
      and coalesce(br.osl, 0) = coalesce(k.osl, 0)
      and (br.isl is null) = (k.isl is null)
      and (br.osl is null) = (k.osl is null)
    join configs c on c.id = br.config_id and c.model = k.model
    join published_workflow_runs wr on wr.id = br.workflow_run_id
    where br.error is null
      and wr.conclusion is not null
  )
  select a.model, a.isl, a.osl, a.precision, a.hardware, a.framework, a.spec_method,
    a.disagg, a.benchmark_type, a.date
  from availability a
  join live l
    on l.model = a.model
    and l.hardware = a.hardware
    and l.framework = a.framework
    and l.precision = a.precision
    and (l.isl is null) = (a.isl is null) and coalesce(l.isl, 0) = coalesce(a.isl, 0)
    and (l.osl is null) = (a.osl is null) and coalesce(l.osl, 0) = coalesce(a.osl, 0)
    and l.benchmark_type = a.benchmark_type
    and l.date = a.date;

  delete from published_availability_dates d
  using (select distinct date from published_availability_dirty_keys) k
  where d.date = k.date;

  insert into published_availability_dates (date, rows)
  select a.date, string_agg(row_to_json(o)::text, ',' order by a.model, a.hardware, a.framework,
    a.precision, a.benchmark_type, a.isl, a.osl, a.spec_method, a.disagg)
  from published_availability a
  cross join lateral (
    select a.model, a.isl, a.osl, a.precision, a.hardware, a.framework, a.spec_method,
      a.disagg, a.benchmark_type, a.date::text as date
  ) o
  where a.date in (select date from published_availability_dirty_keys)
  group by a.date;

  delete from published_availability_dirty_keys;
end;
$$;

-- Adding or removing a pending attempt changes which attempt of the GitHub run publishes.
create or replace function pending_run_ingests_publication_trigger()
returns trigger language plpgsql as $$
declare
  v_github_run_ids bigint[];
begin
  if tg_op = 'INSERT' then
    v_github_run_ids := array(select distinct github_run_id from new_rows);
  else
    v_github_run_ids := array(select distinct github_run_id from old_rows);
  end if;

  insert into latest_benchmark_dirty_scopes (curve_scope)
  select distinct l.curve_scope
  from workflow_runs wr
  join benchmark_curve_run_lines l on l.workflow_run_id = wr.id
  where wr.github_run_id = any(v_github_run_ids);
  insert into published_availability_dirty_keys (model, isl, osl, benchmark_type, date)
  select distinct l.model, l.isl, l.osl, l.benchmark_type, l.date
  from workflow_runs wr
  join benchmark_curve_run_lines l on l.workflow_run_id = wr.id
  where wr.github_run_id = any(v_github_run_ids);
  if found then
    insert into published_benchmark_pending default values on conflict do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists pending_run_ingests_publication_insert on pending_run_ingests;
create trigger pending_run_ingests_publication_insert
  after insert on pending_run_ingests
  referencing new table as new_rows
  for each statement execute function pending_run_ingests_publication_trigger();

drop trigger if exists pending_run_ingests_publication_delete on pending_run_ingests;
create trigger pending_run_ingests_publication_delete
  after delete on pending_run_ingests
  referencing old table as old_rows
  for each statement execute function pending_run_ingests_publication_trigger();

-- A released run can add scopes and dates that are not published yet, so queue every line.
create or replace function pending_run_ingests_truncate_trigger()
returns trigger language plpgsql as $$
begin
  insert into latest_benchmark_dirty_scopes (curve_scope)
  select distinct curve_scope from benchmark_curve_run_lines;
  insert into published_availability_dirty_keys (model, isl, osl, benchmark_type, date)
  select distinct model, isl, osl, benchmark_type, date from benchmark_curve_run_lines;
  insert into published_benchmark_pending default values on conflict do nothing;
  return null;
end;
$$;

drop trigger if exists pending_run_ingests_publication_truncate on pending_run_ingests;
create trigger pending_run_ingests_publication_truncate
  after truncate on pending_run_ingests
  for each statement execute function pending_run_ingests_truncate_trigger();
