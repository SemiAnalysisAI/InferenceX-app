import { getReadDbs } from '@semianalysisai/inferencex-db/lib/payload-db';

import { getChangelogDatesInRange } from '@semianalysisai/inferencex-db/queries/workflow-info';

import type { WorkflowChangelogDate, WorkflowInfoResponse } from '@/lib/api/api';
import { cachedQuery } from '@/lib/cache/api-cache';
import { loadFixture } from '@/lib/testing/test-fixtures';

/**
 * Changelog dates in an inclusive range, shared by the page's comparison markers
 * (`/api/v1/workflow-changelogs`) and the published `/api/v1/workflow-info/changelogs`.
 */
async function loadWorkflowChangelogs(from: string, to: string, benchmarkType?: 'agentic_traces') {
  const dbs = await getReadDbs();
  const dates = benchmarkType
    ? await getChangelogDatesInRange(dbs, from, to, benchmarkType)
    : await getChangelogDatesInRange(dbs, from, to);
  return { dates };
}

export const getCachedWorkflowChangelogs = cachedQuery(
  loadWorkflowChangelogs,
  'workflow-changelogs-v1',
);

export function fixtureWorkflowChangelogDates(from: string, to: string): WorkflowChangelogDate[] {
  const info = loadFixture<WorkflowInfoResponse>('workflow-info');
  const dates = [...new Set(info.changelogs.map((c) => c.date))]
    .filter((d) => d >= from && d <= to)
    .toSorted();
  return dates.map((date) => ({
    date,
    runs: info.runs.filter((r) => r.date === date),
    changelogs: info.changelogs.filter((c) => c.date === date),
    runConfigs: info.runConfigs ?? [],
  }));
}
