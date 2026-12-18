-- Separate from the immutable approval and reference-quality documents.
create table vgx_visual_publications (
  artifact bigint not null references vgx_artifacts(id),
  revision text not null,
  inputs text[] not null,
  primary key (artifact, revision)
);

-- One billable job can serve multiple publications with identical inputs.
-- Withdraw by changing status. Deleting rows would erase spent attempts.
create table vgx_visual_jobs (
  input_sha256 text primary key check (input_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('pending', 'paused', 'running', 'failed', 'complete', 'withdrawn', 'blocked')),
  attempts smallint not null default 0 check (attempts between 0 and 2),
  updated_at timestamptz not null default now(),
  result jsonb,
  receipts jsonb not null default '[]' check (jsonb_typeof(receipts) = 'array')
);
