import { confirm, hasNoSslFlag, hasYesFlag } from './cli-utils';
import { createAdminSql, type Sql } from './etl/db-utils';
import { logHistogram, summarizeValues } from './etl/weka-structure';
import { jsonbParam, runBackfillMain } from './lib/backfill-runner';

interface DatasetRow {
  summary: Record<string, unknown>;
  chart_data: Record<string, unknown>;
}

interface ConversationRow {
  num_subagent_groups: number | string;
  request_count: number | string;
}

interface SubagentRequestRow {
  input_tokens: number | string;
  output_tokens: number | string;
}

export async function backfillDatasetStats(
  sql: Sql,
  proceed: (count: number) => Promise<boolean>,
): Promise<void> {
  const datasets = await sql<{ id: string; slug: string }[]>`
    select id, slug
    from datasets
    order by slug
  `;
  if (datasets.length === 0) {
    console.log('No datasets found.');
    return;
  }

  if (!(await proceed(datasets.length))) return;

  for (const { id, slug } of datasets) {
    await sql.begin(async (tx) => {
      const [dataset] = await tx<DatasetRow[]>`
        select summary, chart_data from datasets where id = ${id} for update
      `;
      if (!dataset) return;
      const conversations = await tx<ConversationRow[]>`
        select
          num_subagent_groups,
          (
            num_turns + coalesce((
              select sum(jsonb_array_length(node.value->'children'))
              from jsonb_array_elements(coalesce(dc.structure->'nodes', '[]'::jsonb)) node(value)
              where node.value->>'kind' = 'subagent'
            ), 0)
          ) as request_count
        from dataset_conversations dc
        where dataset_id = ${id}
      `;
      const requests = await tx<SubagentRequestRow[]>`
        select
          (child.value->>'in')::double precision as input_tokens,
          (child.value->>'out')::double precision as output_tokens
        from dataset_conversations dc
        cross join lateral jsonb_array_elements(coalesce(dc.structure->'nodes', '[]'::jsonb)) node(value)
        cross join lateral jsonb_array_elements(coalesce(node.value->'children', '[]'::jsonb)) child(value)
        where dc.dataset_id = ${id}
          and node.value->>'kind' = 'subagent'
      `;

      const subagentsPerTrace = conversations.map((row) => Number(row.num_subagent_groups));
      const requestsPerConversation = conversations.map((row) => Number(row.request_count));
      const inputTokens = requests.map((row) => Number(row.input_tokens));
      const outputTokens = requests.map((row) => Number(row.output_tokens));
      const subagentStats = summarizeValues(subagentsPerTrace);
      const requestStats = summarizeValues(requestsPerConversation);
      const summary = {
        ...dataset.summary,
        version: 3,
        meanSubagentsPerTrace: subagentStats.mean,
        medianSubagentsPerTrace: subagentStats.median,
        meanRequestsPerConversation: requestStats.mean,
        medianRequestsPerConversation: requestStats.median,
      };
      const chartData = {
        ...dataset.chart_data,
        version: 3,
        subagentInputTokensPerRequest: {
          bins: logHistogram(inputTokens),
          stats: summarizeValues(inputTokens),
        },
        subagentOutputTokensPerRequest: {
          bins: logHistogram(outputTokens),
          stats: summarizeValues(outputTokens),
        },
      };

      await tx`
        update datasets
        set summary = ${tx.json(summary)},
            chart_data = ${jsonbParam(sql, chartData)}
        where id = ${id}
      `;
      console.log(
        `  ${slug}: ${requests.length.toLocaleString()} inner requests, median ${subagentStats.median}, mean ${subagentStats.mean.toFixed(1)} subagents/trace`,
      );
    });
  }
}

if (import.meta.main) {
  const sql = createAdminSql({ noSsl: hasNoSslFlag(), max: 1, onnotice: () => {} });
  runBackfillMain('backfill-dataset-stats', sql, () =>
    backfillDatasetStats(sql, (count) => {
      console.log(`Backfill subagent dataset stats for ${count} dataset(s).`);
      return hasYesFlag() ? Promise.resolve(true) : confirm('Continue? (y/N) ');
    }),
  );
}
