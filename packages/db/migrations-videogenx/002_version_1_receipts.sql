-- Version 1 approval receipts predate merge selections, so they name neither a selection artifact
-- nor a SHA256SUMS hash. The default keeps an insert that names no version a version 2 row.
alter table vgx_artifacts
  add column receipt_version smallint not null default 2,
  alter column selection_artifact_id drop not null,
  alter column sha256sums_sha256 drop not null,
  add constraint vgx_artifacts_receipt_version check (
    receipt_version = 2 and selection_artifact_id is not null and sha256sums_sha256 is not null
    or receipt_version = 1 and selection_artifact_id is null and sha256sums_sha256 is null
  );
