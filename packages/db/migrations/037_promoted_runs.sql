set local lock_timeout = '5s';

-- A run attempt that promote-to-public copied to the public database and then deleted here, in
-- the same transaction as the delete. A rerun of that promotion is done only for these runs.
create table if not exists promoted_runs (
  github_run_id bigint      not null,
  run_attempt   smallint    not null,
  promoted_at   timestamptz not null default now(),
  primary key (github_run_id, run_attempt)
);
