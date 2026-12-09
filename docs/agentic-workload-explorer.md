# Agentic Workload Explorer

## Data source

- A read-only port of [ProxyTrace-ReadOnly](https://github.com/SemiAnalysisAI/ProxyTrace-ReadOnly) over a frozen, anonymized snapshot on its own Neon read replica. Never add ingest, cron, login or admin paths.
- The replica also needs the `session_summary` and `daily_client_usage` views, the `session_hash_stats` table and pre-built `stats_cache` / `tool_analytics_cache` rows (DDL in that README). Cache writes are no-ops.
- To reload: rebuild derived tables and caches on the primary, update `AS_OF_ISO` and `SNAPSHOT_START_ISO`, and redeploy.

## Not yet enforced

- Clock-relative code uses `AS_OF_ISO`, never the wall clock; explorer links go through `explorerHref()`.
