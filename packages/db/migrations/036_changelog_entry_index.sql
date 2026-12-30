set local lock_timeout = '5s';

-- A changelog file can hold several entries under one pair of git refs. Key each by its
-- position in the file so later entries no longer overwrite earlier ones.
alter table changelog_entries
  add column entry_index integer not null default 0;

alter table changelog_entries
  drop constraint changelog_entries_unique,
  add constraint changelog_entries_unique
    unique (workflow_run_id, base_ref, head_ref, entry_index);
