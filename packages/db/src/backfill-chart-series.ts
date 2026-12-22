import { hasNoSslFlag } from './cli-utils.js';
import { CHART_SERIES_VERSION } from './etl/compute-chart-series.js';
import { createAdminSql } from './etl/db-utils.js';
import { backfillChartSeriesRow } from './lib/backfill-chart-series-row.js';
import {
  parseLimitForceFlags,
  parseRunIdFlag,
  runBackfillMain,
  runCandidateIdBackfill,
} from './lib/backfill-runner.js';

const flags = parseLimitForceFlags();
const githubRunId = parseRunIdFlag();

const sql = createAdminSql({
  noSsl: hasNoSslFlag(),
  max: 1,
  onnotice: () => {},
});

async function main(): Promise<void> {
  console.log('=== backfill-chart-series ===');
  console.log(`  CHART_SERIES_VERSION = ${CHART_SERIES_VERSION}`);
  console.log(`  force = ${flags.force}`);
  console.log(`  limit = ${flags.limit ?? 'none'}`);
  console.log(`  shard = ${flags.shardIndex + 1}/${flags.shardCount}`);
  console.log(`  run_id = ${githubRunId ?? 'all'}`);

  await runCandidateIdBackfill(
    async () => {
      const runFilter = githubRunId
        ? sql`
            and exists (
              select 1
              from benchmark_results br
              join workflow_runs wr on wr.id = br.workflow_run_id
              where br.trace_replay_id = agentic_trace_replay.id
                and wr.github_run_id = ${githubRunId}
            )
          `
        : sql``;
      const candidates = flags.force
        ? await sql<{ id: number }[]>`
            select id
            from agentic_trace_replay
            where server_metrics_json_gz is not null
              and mod(id, ${flags.shardCount}) = ${flags.shardIndex}
              ${runFilter}
            -- Restore the newest, most actively viewed runs first. The backfill is
            -- idempotent, so an interrupted pass resumes with only stale rows.
            order by id desc
            ${flags.limit ? sql`limit ${flags.limit}` : sql``}
          `
        : await sql<{ id: number }[]>`
            select id
            from agentic_trace_replay
            where server_metrics_json_gz is not null
              and mod(id, ${flags.shardCount}) = ${flags.shardIndex}
              and (
                chart_series is null
                or coalesce((chart_series->>'version')::int, -1) < ${CHART_SERIES_VERSION}
              )
              ${runFilter}
            -- Restore the newest, most actively viewed runs first. The backfill is
            -- idempotent, so an interrupted pass resumes with only stale rows.
            order by id desc
            ${flags.limit ? sql`limit ${flags.limit}` : sql``}
          `;
      return candidates.map((candidate) => candidate.id);
    },
    (id) => backfillChartSeriesRow(sql, id, flags.force),
  );
}

runBackfillMain('backfill-chart-series', sql, main);
