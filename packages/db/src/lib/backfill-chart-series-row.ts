import { clientCoverage } from '../etl/agentx-ingest.js';
import {
  CHART_SERIES_SUMMARY_VERSION,
  encodeChartSeriesSummary,
} from '../etl/chart-series-summary.js';
import {
  CHART_SERIES_VERSION,
  computeChartData,
  type ChartData,
  type ChartSeries,
} from '../etl/compute-chart-series.js';
import type { Sql } from '../etl/db-utils.js';
import type { ServerMetricsContext } from '../etl/server-metrics-adapters.js';
import {
  cacheHitRatesFromPromptTokenTotals,
  writeCacheHitMetrics,
  type PreparedTraceReplay,
} from '../etl/trace-replay-ingest.js';
import { jsonbParam, requireBackfillPayload, retainPopulatedFields } from './backfill-runner.js';
import { readServerMetricsGz } from './server-metrics-storage.js';

/** Use the same linked point for chart and aggregate coverage checks. */
export async function readBackfillMetricsContext(
  sql: Sql,
  id: number,
): Promise<ServerMetricsContext> {
  const [row] = await sql<
    {
      framework: string | null;
      disagg: boolean | null;
      metrics: Record<string, number>;
    }[]
  >`
    select c.framework, c.disagg, br.metrics
    from benchmark_results br
    join configs c on c.id = br.config_id
    where br.trace_replay_id = ${id}
    order by br.id
    limit 1
  `;
  if (!row) return {};
  // Historical points usually retain only flattened token means and completed count.
  return {
    framework: row.framework,
    disagg: row.disagg ?? false,
    ...clientCoverage(row.metrics, row.metrics),
  };
}

export function withheldCacheEvidence(
  { series, promptTokenTotals }: ChartData,
  context: ServerMetricsContext,
): boolean {
  if (promptTokenTotals.mirrorsUnresolved || promptTokenTotals.mirrorCacheHeld) return true;
  return (
    context.disagg === true &&
    promptTokenTotals.cacheEvidenceMissing === true &&
    (series.metricSources.some((w) => w.promptTps.length > 0 || w.prefixCacheHitsTps.length > 0) ||
      series.serviceSource === 'frontend')
  );
}

export async function backfillChartSeriesRow(
  sql: Sql,
  id: number,
  force: boolean,
): Promise<'ok' | 'skipped'> {
  for (let attempt = 1; ; attempt++) {
    const result = await backfillChartSeriesRowOnce(sql, id, force);
    if (result !== 'changed') return result;
    if (attempt === 3) throw new Error(`id=${id}: row kept changing during the backfill`);
  }
}

async function backfillChartSeriesRowOnce(
  sql: Sql,
  id: number,
  force: boolean,
): Promise<'ok' | 'skipped' | 'changed'> {
  const [row] = await sql<{ chart_series: ChartSeries | null; revision: string }[]>`
    select chart_series, xmin::text as revision from agentic_trace_replay where id = ${id}
  `;
  if (!row) {
    console.warn(`  id=${id}: row vanished, skipping`);
    return 'skipped';
  }

  const context = await readBackfillMetricsContext(sql, id);
  const data = requireBackfillPayload(
    await computeChartData(await readServerMetricsGz(sql, id), {
      ...context,
      requireAggregateRoles: true,
    }),
    'chart_series',
  );
  const { series, promptTokenTotals } = data;
  const previous = row.chart_series;
  retainPopulatedFields(previous, series, ['kvCacheUsage', 'queueDepth', 'hostKvCacheUsage']);
  if (promptTokenTotals.mirrorsUnresolved) {
    console.warn(
      `  id=${id}: cannot verify aggregate endpoint roles or coverage, existing chart unchanged`,
    );
    return 'skipped';
  }

  // A scoped chart can deliberately withhold service values while retaining
  // raw diagnostics. Never splice old values back in or overwrite the previous
  // chart in that case. Unexplained losses must still fail the whole row.
  const workers = series.metricSources;
  const withheldCache = withheldCacheEvidence(data, context);
  const withheld = {
    prefixCacheHitsTps: withheldCache,
    prefixCacheHitRate: withheldCache,
    prefillTps: workers.some(
      (w) =>
        w.promptTps.length > 0 &&
        (context.clientPromptTokens !== undefined || w.source.role === 'decode'),
    ),
    decodeTps: workers.some(
      (w) =>
        w.generationTps.length > 0 &&
        (context.clientGenerationTokens !== undefined || w.source.role === 'prefill'),
    ),
  };
  // Roles supplied only in server_metrics_metadata are lost after mapping.
  // Pooled workers can count prompts twice. Keep their diagnostics and any
  // independently verified frontend pair, but withhold pooled service data.
  const withholdPooled = data.pooled && !series.serviceSource;
  const review: string[] = [];
  if (withholdPooled) {
    series.promptTokensBySource = {};
    if (Object.keys(previous?.promptTokensBySource ?? {}).length > 0)
      review.push('promptTokensBySource');
  }
  for (const field of Object.keys(withheld) as (keyof typeof withheld)[]) {
    if (withholdPooled && series[field].length > 0) {
      series[field] = [];
      withheld[field] = true;
    }
    if (withheld[field] && (previous?.[field]?.length ?? 0) > 0 && series[field].length === 0) {
      review.push(field);
    } else {
      retainPopulatedFields(previous, series, [field]);
    }
  }
  if (review.length > 0) {
    console.warn(
      `  id=${id}: withheld ${review.join(', ')}; needs review, existing chart unchanged`,
    );
    return 'skipped';
  }

  // A forced derived-data rebuild must preserve the benchmark row fingerprint.
  // Stale-only repairs continue to refresh linked cache rates atomically.
  const rates = force ? null : cacheHitRatesFromPromptTokenTotals(promptTokenTotals);
  if (await writeChartSeriesBackfill(sql, id, series, rates, row.revision)) return 'ok';
  const [current] = await sql<{ revision: string }[]>`
    select xmin::text as revision from agentic_trace_replay where id = ${id}
  `;
  return current && current.revision !== row.revision ? 'changed' : 'skipped';
}

export function writeChartSeriesBackfill(
  sql: Sql,
  id: number,
  series: ChartSeries,
  rates: PreparedTraceReplay['cacheHitRates'],
  revision?: string,
): Promise<boolean> {
  const json = JSON.stringify(series);
  return sql.begin(async (tx) => {
    const updated = await tx<{ id: number }[]>`
      update agentic_trace_replay
      set chart_series = ${jsonbParam(sql, series)},
          chart_series_summary_gz = ${encodeChartSeriesSummary(json)},
          chart_series_summary_version = ${CHART_SERIES_SUMMARY_VERSION}
      where id = ${id}
        and coalesce((chart_series->>'version')::int, -1) <= ${CHART_SERIES_VERSION}
        and (${revision ?? null}::text is null or xmin::text = ${revision ?? null})
      returning id
    `;
    if (updated.length === 0) return false;
    if (rates) {
      const linked = await tx<{ id: number }[]>`
        select id from benchmark_results where trace_replay_id = ${id}
      `;
      await writeCacheHitMetrics(
        tx,
        linked.map((row) => row.id),
        rates,
        { newlyLinked: false },
      );
    }
    return true;
  });
}
