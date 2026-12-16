import { readServerMetricsGz } from './lib/server-metrics-storage';
import { readTraceProfileChunks } from './lib/trace-profile-storage';

import { hasNoSslFlag } from './cli-utils.js';
import {
  AGGREGATE_SERVER_METRIC_KEYS,
  computeProfileAggregateStatsFromCompressedChunks,
  STATS_VERSION,
  withServerMetricAggregateStats,
  type AggregateStats,
} from './etl/compute-aggregate-stats.js';
import { computeChartDataFromMetricPhases, type RawMetric } from './etl/compute-chart-series.js';
import { createAdminSql } from './etl/db-utils.js';
import { collectMetricPhases } from './etl/gzip-json-stream.js';
import { mergeSequenceLengthSketchPayloads } from './etl/sequence-length-sketch-codec.js';
import {
  readBackfillMetricsContext,
  withheldCacheEvidence,
} from './lib/backfill-chart-series-row.js';
import {
  jsonbParam,
  parseLimitForceFlags,
  parseRunIdFlag,
  retainPopulatedFields,
  runBackfillMain,
  runCandidateIdBackfill,
} from './lib/backfill-runner.js';
import { sequenceLengthSketchColumns } from './queries/agentic-shared.js';

const flags = parseLimitForceFlags();
const githubRunId = parseRunIdFlag();

const sql = createAdminSql({
  noSsl: hasNoSslFlag(),
  max: 1,
  onnotice: () => {},
});

async function main(): Promise<void> {
  console.log('=== backfill-aggregate-stats ===');
  console.log(`  STATS_VERSION = ${STATS_VERSION}`);
  console.log(`  force = ${flags.force}`);
  console.log(`  limit = ${flags.limit ?? 'none'}`);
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
            where mod(id, ${flags.shardCount}) = ${flags.shardIndex} ${runFilter}
            order by id desc
            ${flags.limit ? sql`limit ${flags.limit}` : sql``}
          `
        : await sql<{ id: number }[]>`
            select id
            from agentic_trace_replay
            where (aggregate_stats is null
               or coalesce((aggregate_stats->>'version')::int, -1) < ${STATS_VERSION})
              and mod(id, ${flags.shardCount}) = ${flags.shardIndex}
              ${runFilter}
            order by id desc
            ${flags.limit ? sql`limit ${flags.limit}` : sql``}
          `;
      return candidates.map((candidate) => candidate.id);
    },
    async (id) => {
      const [row] = await sql<
        {
          aggregate_stats: AggregateStats | null;
          revision: string;
          sequence_length_sketches: Buffer | null;
        }[]
      >`
        select aggregate_stats, xmin::text as revision, sequence_length_sketches
        from agentic_trace_replay where id = ${id}
      `;
      if (!row) {
        console.warn(`  id=${id}: row vanished, skipping`);
        return 'skipped';
      }

      const warnings: string[] = [];
      const profileStats = await computeProfileAggregateStatsFromCompressedChunks(
        readTraceProfileChunks(sql, id),
        warnings,
      );

      // A stats-version upgrade may change server metric interpretation as well as
      // profile calculations. Re-read both before marking the bundle current.
      const serverBlob = await readServerMetricsGz(sql, id);
      let stats = profileStats;
      let withheldCache = false;
      if (serverBlob && warnings.length === 0) {
        const context = {
          ...(await readBackfillMetricsContext(sql, id)),
          requireAggregateRoles: true,
        };
        const { metrics } = await collectMetricPhases<RawMetric>(
          serverBlob,
          AGGREGATE_SERVER_METRIC_KEYS,
        ).catch((error: unknown) => {
          throw new Error('server metrics unreadable; existing data was not changed', {
            cause: error,
          });
        });
        // Check roles before the legacy stats extractor can bypass chart
        // selection (e.g. no client means). Reuse the profiling-only chart.
        const chart = computeChartDataFromMetricPhases(metrics, {}, context);
        if (chart.promptTokenTotals.mirrorsUnresolved) {
          console.warn(
            `  id=${id}: cannot verify aggregate endpoint roles or coverage, existing stats unchanged`,
          );
          return 'skipped';
        }
        withheldCache = withheldCacheEvidence(chart, context);
        stats = withServerMetricAggregateStats(profileStats, metrics, warnings, context, chart);
      }
      // Empty inputs are valid. A failed read must remain retryable, even
      // when the old bundle had no populated fields to protect.
      if (warnings.length > 0) {
        throw new Error(`${warnings.join('; ')}; existing data was not changed`);
      }

      retainPopulatedFields(row.aggregate_stats, stats, [
        'isl',
        'osl',
        'kvCacheUtil',
        'e2elPerOsl',
      ]);
      const { sketches, version } = sequenceLengthSketchColumns(stats);
      if (
        row.sequence_length_sketches &&
        (!stats.sequenceLengths.isl || !stats.sequenceLengths.osl)
      ) {
        const old = mergeSequenceLengthSketchPayloads([row.sequence_length_sketches]);
        retainPopulatedFields({ isl: old.isl, osl: old.osl }, stats.sequenceLengths, [
          'isl',
          'osl',
        ]);
      }
      if (withheldCache && row.aggregate_stats?.prefixCacheHitRate && !stats.prefixCacheHitRate) {
        console.warn(
          `  id=${id}: withheld prefixCacheHitRate; needs review, existing stats unchanged`,
        );
        return 'skipped';
      }
      retainPopulatedFields(row.aggregate_stats, stats, ['prefixCacheHitRate']);
      // The profile and server blobs are sliced across multiple reads. Do
      // not publish a mix of revisions if a concurrent ingest changed them.
      const updated = await sql<{ id: number }[]>`
        update agentic_trace_replay
        set aggregate_stats = ${jsonbParam(sql, stats)},
          sequence_length_sketches = ${sketches},
          sequence_length_sketches_version = ${version}
        where id = ${id}
          and xmin::text = ${row.revision}
          and coalesce((aggregate_stats->>'version')::int, -1) <= ${STATS_VERSION}
        returning id
      `;
      if (updated.length === 0) {
        console.warn(`  id=${id}: row changed or newer stats exist, skipping`);
        return 'skipped';
      }
      return 'ok';
    },
  );
}

runBackfillMain('backfill-aggregate-stats', sql, main);
