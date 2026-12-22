-- Existing rows belong to the metered judge. A scan can never reserve a call.
alter table vgx_visual_jobs
  add column billable boolean not null default true,
  add check (billable or (attempts = 0 and status in ('pending', 'failed', 'complete', 'withdrawn')));
