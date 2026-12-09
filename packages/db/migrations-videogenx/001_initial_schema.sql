-- Only an approved artifact has a row. Media stays in Vercel Blob.
-- Documents are json, not jsonb: jsonb rejects the \u0000 and lone-surrogate escapes Blob stores.
create table vgx_artifacts (
  id                    bigserial   primary key,
  source_run_id         bigint      not null,
  artifact_id           bigint      not null,
  artifact_name         text        not null,
  merge_run_id          bigint      not null,
  selection_artifact_id bigint      not null,
  manifest_sha256       text        not null check (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  sha256sums_sha256     text        not null check (sha256sums_sha256 ~ '^[a-f0-9]{64}$'),
  media_urls            json        not null,
  history               json        not null,
  history_projection    int         not null,
  published_at          timestamptz not null default now(),
  unique (source_run_id, artifact_id)
);

create index vgx_artifacts_published on vgx_artifacts (published_at desc, artifact_id desc);

create table vgx_documents (
  artifact bigint not null references vgx_artifacts(id),
  kind     text   not null check (kind in ('index', 'approval', 'quality')),
  doc      json   not null,
  primary key (artifact, kind)
);
