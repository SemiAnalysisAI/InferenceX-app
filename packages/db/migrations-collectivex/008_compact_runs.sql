-- Each run as the dashboard downloads it: compactDataset() of packages/db/src/collectivex/compact.ts
-- as brotli-compressed JSON, written with the run. A page view then reads about 0.5 MB instead of
-- assembling every document of the run (about 30 MB of JSON).
--
-- compact_version is the COLLECTIVEX_READER_VERSION that wrote it. Rows without the current one are
-- still assembled from cx_run_docs, and backfill-collectivex-compact.ts fills them in.
alter table cx_runs
  add column compact_br bytea,
  add column compact_version int;
